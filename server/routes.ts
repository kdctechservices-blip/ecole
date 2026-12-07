import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { sqlite, hashPassword, verifyPassword, uid } from './db.ts';
import { hasAnyRole, hasPermission, type AppPermission } from '../src/shared/rbac.ts';
import { computeClassRanking, computeFeeBalance, hasTimeOverlap } from '../src/shared/calculations.ts';
import type { RoleCode } from '../src/types/database.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  userId: string;
  email: string;
  exp: number;
}

function signToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface AuthedUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  roles: RoleCode[];
  isActive: boolean;
  mustChangePassword: boolean;
  staffId: string | null;
  guardianId: string | null;
  studentId: string | null;
}

export interface AuthedRequest extends Request {
  user?: AuthedUser;
}

function loadUserById(userId: string): AuthedUser | null {
  const prof = sqlite
    .prepare('SELECT id, email, full_name, phone, is_active, must_change_password FROM profiles WHERE id = ?')
    .get(userId) as
    | { id: string; email: string; full_name: string; phone: string | null; is_active: number; must_change_password: number }
    | undefined;
  if (!prof || !prof.is_active) return null;

  const roleRows = sqlite
    .prepare('SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?')
    .all(userId) as { code: RoleCode }[];

  const staffRow = sqlite.prepare('SELECT id FROM staff WHERE profile_id = ?').get(userId) as { id: string } | undefined;
  const guardianRow = sqlite.prepare('SELECT id FROM guardians WHERE profile_id = ?').get(userId) as { id: string } | undefined;
  const studentRow = sqlite.prepare('SELECT id FROM students WHERE profile_id = ?').get(userId) as { id: string } | undefined;

  return {
    id: prof.id,
    email: prof.email,
    fullName: prof.full_name,
    phone: prof.phone,
    roles: roleRows.map((r) => r.code),
    isActive: Boolean(prof.is_active),
    mustChangePassword: Boolean(prof.must_change_password),
    staffId: staffRow?.id ?? null,
    guardianId: guardianRow?.id ?? null,
    studentId: studentRow?.id ?? null,
  };
}

function logAudit(actorId: string | null, action: string, entityType: string, entityId: string | null, details: Record<string, unknown> = {}) {
  sqlite
    .prepare('INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
    .run(uid(), actorId, action, entityType, entityId, JSON.stringify(details));
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expirée ou invalide.' });
    return;
  }
  const user = loadUserById(payload.userId);
  if (!user) {
    res.status(401).json({ error: 'Compte introuvable ou désactivé.' });
    return;
  }
  req.user = user;
  next();
}

function requirePerm(perm: AppPermission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !hasPermission(req.user.roles, perm)) {
      res.status(403).json({ error: 'Accès refusé : permissions insuffisantes.' });
      return;
    }
    next();
  };
}

function ensureYearMutable(yearId: string): boolean {
  const row = sqlite.prepare('SELECT status FROM academic_years WHERE id = ?').get(yearId) as { status: string } | undefined;
  return Boolean(row && row.status !== 'closed');
}

export function createApiRouter() {
  const router = express.Router();

  // --- AUTH & BOOTSTRAP ---
  router.get('/auth/status', (_req, res) => {
    const claimed = sqlite.prepare('SELECT COUNT(*) as c FROM profiles WHERE password_hash IS NOT NULL').get() as { c: number };
    const envPass = Boolean(process.env.EDUGEST_ADMIN_PASSCODE && process.env.EDUGEST_ADMIN_PASSCODE.trim().length > 0);
    res.json({
      needsBootstrap: claimed.c === 0 && !envPass,
      mode: process.env.VITE_SUPABASE_URL ? 'supabase' : 'sqlite-local',
    });
  });

  router.post('/auth/bootstrap', (req, res) => {
    const claimed = sqlite.prepare('SELECT COUNT(*) as c FROM profiles WHERE password_hash IS NOT NULL').get() as { c: number };
    const envPass = Boolean(process.env.EDUGEST_ADMIN_PASSCODE && process.env.EDUGEST_ADMIN_PASSCODE.trim().length > 0);
    if (claimed.c > 0 || envPass) {
      res.status(409).json({ error: 'L’établissement est déjà initialisé.' });
      return;
    }

    const { email, fullName, password, provisionSamplePasswords } = req.body ?? {};
    if (!email || !fullName || !password || String(password).length < 6) {
      res.status(400).json({ error: 'Veuillez renseigner un nom, un e-mail valide et un mot de passe (6 caractères min.).' });
      return;
    }

    const adminId = uid();
    const pwHash = hashPassword(String(password));
    sqlite.exec('BEGIN');
    try {
      sqlite
        .prepare('INSERT INTO profiles (id, email, full_name, password_hash, is_active) VALUES (?, ?, ?, ?, 1)')
        .run(adminId, String(email).trim().toLowerCase(), String(fullName).trim(), pwHash);
      const adminRole = sqlite.prepare("SELECT id FROM roles WHERE code = 'admin'").get() as { id: string };
      const directorRole = sqlite.prepare("SELECT id FROM roles WHERE code = 'director'").get() as { id: string };
      sqlite.prepare('INSERT INTO user_roles (id, user_id, role_id) VALUES (?, ?, ?)').run(uid(), adminId, adminRole.id);
      sqlite.prepare('INSERT INTO user_roles (id, user_id, role_id) VALUES (?, ?, ?)').run(uid(), adminId, directorRole.id);

      if (provisionSamplePasswords) {
        sqlite.prepare('UPDATE profiles SET password_hash = ? WHERE password_hash IS NULL').run(pwHash);
      }

      logAudit(adminId, 'BOOTSTRAP_ADMIN', 'profiles', adminId, { email });
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
      return;
    }

    const user = loadUserById(adminId)!;
    const token = signToken({ userId: user.id, email: user.email, exp: Date.now() + 1000 * 60 * 60 * 24 });
    res.json({ token, user });
  });

  router.post('/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: 'E-mail et mot de passe requis.' });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const row = sqlite
      .prepare('SELECT id, email, password_hash, is_active FROM profiles WHERE lower(email) = ?')
      .get(cleanEmail) as { id: string; email: string; password_hash: string | null; is_active: number } | undefined;

    const envPass = process.env.EDUGEST_ADMIN_PASSCODE?.trim();
    if (!row && envPass && password === envPass) {
      const adminId = uid();
      sqlite
        .prepare('INSERT INTO profiles (id, email, full_name, password_hash, is_active) VALUES (?, ?, ?, ?, 1)')
        .run(adminId, cleanEmail, 'Administrateur Principal', hashPassword(envPass));
      const adminRole = sqlite.prepare("SELECT id FROM roles WHERE code = 'admin'").get() as { id: string };
      sqlite.prepare('INSERT INTO user_roles (id, user_id, role_id) VALUES (?, ?, ?)').run(uid(), adminId, adminRole.id);
      const user = loadUserById(adminId)!;
      const token = signToken({ userId: user.id, email: user.email, exp: Date.now() + 1000 * 60 * 60 * 24 });
      res.json({ token, user });
      return;
    }

    if (!row || !row.is_active || !row.password_hash || !verifyPassword(String(password), row.password_hash)) {
      res.status(401).json({ error: 'Identifiants invalides ou compte désactivé.' });
      return;
    }

    const user = loadUserById(row.id)!;
    const token = signToken({ userId: user.id, email: user.email, exp: Date.now() + 1000 * 60 * 60 * 24 });
    res.json({ token, user });
  });

  /**
   * Pont Supabase ⇄ API Express.
   * Valide un token Supabase (JWT émis par Supabase Auth), récupère le contexte
   * complet de l'utilisateur via l'RPC get_user_context (service_role), puis
   * émet un token de session local pour l'API Express. Permet au front-end
   * d'utiliser Supabase Auth tout en conservant l'API Express comme couche
   * de données (mode SQLite reste le repli lorsque SUPABASE_* n'est pas configuré).
   */
  router.post('/auth/supabase-bridge', async (req, res) => {
    const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!supabaseUrl || !serviceRoleKey) {
      res.status(503).json({ error: 'Supabase non configuré côté serveur (variables SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).' });
      return;
    }

    const { supabaseToken } = req.body ?? {};
    if (!supabaseToken || typeof supabaseToken !== 'string') {
      res.status(400).json({ error: 'Token Supabase requis.' });
      return;
    }

    // 1. Validation du JWT par l'API Auth Supabase
    let authRes: globalThis.Response;
    try {
      authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${supabaseToken}`,
          apikey: serviceRoleKey,
          'Content-Type': 'application/json',
        },
      });
    } catch {
      res.status(502).json({ error: 'Impossible de contacter Supabase (Auth).' });
      return;
    }
    if (!authRes.ok) {
      res.status(401).json({ error: 'Session Supabase invalide ou expirée.' });
      return;
    }
    const authUser = (await authRes.json()) as { id?: string; email?: string };
    if (!authUser.id) {
      res.status(401).json({ error: 'Utilisateur Supabase introuvable.' });
      return;
    }

    // 2. Contexte complet via RPC (service_role, SECURITY DEFINER)
    let rpcRes: globalThis.Response;
    try {
      rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/get_user_context`, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({ target_user_id: authUser.id }),
      });
    } catch {
      res.status(502).json({ error: 'Impossible de contacter Supabase (PostgREST/RPC).' });
      return;
    }
    if (!rpcRes.ok) {
      res.status(502).json({ error: 'Récupération du contexte utilisateur impossible via Supabase.' });
      return;
    }
    const rows = (await rpcRes.json()) as Array<Record<string, unknown>>;
    const row = rows?.[0];
    if (!row) {
      res.status(401).json({ error: 'Profil utilisateur introuvable dans Supabase.' });
      return;
    }

    const user: AuthedUser = {
      id: String(row.id),
      email: String(row.email ?? authUser.email ?? ''),
      fullName: String(row.full_name ?? ''),
      phone: row.phone == null ? null : String(row.phone),
      roles: ((row.roles as string[] | null) ?? []) as RoleCode[],
      isActive: Boolean(row.is_active),
      mustChangePassword: Boolean(row.must_change_password),
      staffId: (row.staff_id as string | null) ?? null,
      guardianId: (row.guardian_id as string | null) ?? null,
      studentId: (row.student_id as string | null) ?? null,
    };
    if (!user.isActive) {
      res.status(403).json({ error: 'Compte désactivé.' });
      return;
    }

    const token = signToken({ userId: user.id, email: user.email, exp: Date.now() + 1000 * 60 * 60 * 24 });
    res.json({ token, user });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (!newPassword || String(newPassword).length < 6) {
      res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' });
      return;
    }
    const row = sqlite.prepare('SELECT password_hash FROM profiles WHERE id = ?').get(req.user!.id) as { password_hash: string | null };
    if (!row.password_hash || !verifyPassword(String(currentPassword || ''), row.password_hash)) {
      res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
      return;
    }
    sqlite
      .prepare('UPDATE profiles SET password_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(hashPassword(String(newPassword)), req.user!.id);
    logAudit(req.user!.id, 'CHANGE_PASSWORD', 'profiles', req.user!.id);
    res.json({ ok: true });
  });

  router.post('/auth/reset-request', (req, res) => {
    const { email } = req.body ?? {};
    if (!email) {
      res.status(400).json({ error: 'E-mail requis.' });
      return;
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const target = sqlite.prepare('SELECT id, full_name FROM profiles WHERE lower(email) = ?').get(cleanEmail) as
      | { id: string; full_name: string }
      | undefined;
    if (target) {
      logAudit(target.id, 'PASSWORD_RESET_REQUESTED', 'profiles', target.id, { email: cleanEmail });
    }
    res.json({
      message: 'Si ce compte existe, une demande de réinitialisation a été transmise à l’administrateur de l’établissement.',
    });
  });

  // --- USERS & RBAC ---
  router.get('/users', requireAuth, requirePerm('settings.manage'), (_req, res) => {
    const users = sqlite.prepare('SELECT id, email, full_name, phone, is_active, created_at FROM profiles ORDER BY created_at DESC').all() as Array<{
      id: string; email: string; full_name: string; phone: string | null; is_active: number; created_at: string;
    }>;
    const roleMap = new Map<string, RoleCode[]>();
    const urRows = sqlite
      .prepare('SELECT ur.user_id, r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id')
      .all() as { user_id: string; code: RoleCode }[];
    for (const r of urRows) {
      roleMap.set(r.user_id, [...(roleMap.get(r.user_id) ?? []), r.code]);
    }
    const allRoles = sqlite.prepare('SELECT id, code, label, description FROM roles').all();
    res.json({
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        phone: u.phone,
        isActive: Boolean(u.is_active),
        roles: roleMap.get(u.id) ?? [],
        createdAt: u.created_at,
      })),
      roles: allRoles,
    });
  });

  router.post('/users', requireAuth, requirePerm('settings.manage'), (req: AuthedRequest, res) => {
    const { email, fullName, phone, password, roles } = req.body ?? {};
    if (!email || !fullName || !password || !Array.isArray(roles) || roles.length === 0) {
      res.status(400).json({ error: 'Champs requis manquants (email, nom, mot de passe, rôle).' });
      return;
    }
    const newId = uid();
    sqlite.exec('BEGIN');
    try {
      sqlite
        .prepare('INSERT INTO profiles (id, email, full_name, phone, password_hash, is_active) VALUES (?, ?, ?, ?, ?, 1)')
        .run(newId, String(email).trim().toLowerCase(), String(fullName).trim(), phone ?? null, hashPassword(String(password)));
      const insRole = sqlite.prepare('INSERT INTO user_roles (id, user_id, role_id) SELECT ?, ?, id FROM roles WHERE code = ?');
      for (const rc of roles as string[]) {
        insRole.run(uid(), newId, rc);
      }
      logAudit(req.user!.id, 'CREATE_USER', 'profiles', newId, { email, roles });
      sqlite.exec('COMMIT');
      res.status(201).json({ id: newId });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.patch('/users/:id/toggle', requireAuth, requirePerm('settings.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (id === req.user!.id) {
      res.status(400).json({ error: 'Impossible de désactiver votre propre compte administrateur.' });
      return;
    }
    const row = sqlite.prepare('SELECT is_active FROM profiles WHERE id = ?').get(id) as { is_active: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }
    const nextState = row.is_active ? 0 : 1;
    sqlite.prepare('UPDATE profiles SET is_active = ? WHERE id = ?').run(nextState, id);
    logAudit(req.user!.id, nextState ? 'ACTIVATE_USER' : 'DEACTIVATE_USER', 'profiles', id);
    res.json({ isActive: Boolean(nextState) });
  });

  router.post('/users/:id/roles', requireAuth, requirePerm('settings.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { roles } = req.body ?? {};
    if (!Array.isArray(roles) || roles.length === 0) {
      res.status(400).json({ error: 'Au moins un rôle est requis.' });
      return;
    }
    sqlite.exec('BEGIN');
    try {
      sqlite.prepare('DELETE FROM user_roles WHERE user_id = ?').run(id);
      const ins = sqlite.prepare('INSERT INTO user_roles (id, user_id, role_id) SELECT ?, ?, id FROM roles WHERE code = ?');
      for (const rc of roles as string[]) {
        ins.run(uid(), id, rc);
      }
      logAudit(req.user!.id, 'UPDATE_USER_ROLES', 'profiles', id, { roles });
      sqlite.exec('COMMIT');
      res.json({ ok: true });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/users/:id/password', requireAuth, requirePerm('settings.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { password } = req.body ?? {};
    if (!password || String(password).length < 6) {
      res.status(400).json({ error: 'Mot de passe minimum 6 caractères.' });
      return;
    }
    sqlite.prepare('UPDATE profiles SET password_hash = ? WHERE id = ?').run(hashPassword(String(password)), id);
    logAudit(req.user!.id, 'ADMIN_RESET_PASSWORD', 'profiles', id);
    res.json({ ok: true });
  });

  // --- DASHBOARD ---
  router.get('/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const yearId =
      (req.query.yearId as string) ||
      (sqlite.prepare("SELECT id FROM academic_years WHERE status = 'active' LIMIT 1").get() as { id: string } | undefined)?.id;
    const termId = (req.query.termId as string) || '';
    const classId = (req.query.classId as string) || '';

    if (!yearId) {
      res.json({ empty: true });
      return;
    }

    const classFilter = `(? = '' OR e.class_id = ?)`;
    const attClassFilter = `(? = '' OR class_id = ?)`;

    const totalStudents = (
      sqlite
        .prepare(
          `SELECT COUNT(*) as c FROM enrollments e JOIN students s ON s.id = e.student_id
           WHERE e.academic_year_id = ? AND e.status = 'active' AND s.status = 'active' AND ${classFilter}`
        )
        .get(yearId, classId) as { c: number }
    ).c;

    const totalStaff = (sqlite.prepare("SELECT COUNT(*) as c FROM staff WHERE status = 'active'").get() as { c: number }).c;

    const byCycle = sqlite
      .prepare(`
        SELECT cy.name as name, COUNT(e.id) as value
        FROM cycles cy
        LEFT JOIN levels lv ON lv.cycle_id = cy.id
        LEFT JOIN classes cl ON cl.level_id = lv.id AND cl.academic_year_id = ?
        LEFT JOIN enrollments e ON e.class_id = cl.id AND e.status = 'active'
        WHERE ${classFilter}
        GROUP BY cy.id, cy.name
        ORDER BY cy.order_index
      `)
      .all(yearId, classId) as { name: string; value: number }[];
    const byCycleData = byCycle;

    const byClass = sqlite
      .prepare(`
        SELECT cl.name as name, cl.capacity as capacity, COUNT(e.id) as enrolled
        FROM classes cl
        LEFT JOIN enrollments e ON e.class_id = cl.id AND e.status = 'active'
        WHERE cl.academic_year_id = ? AND (? = '' OR cl.id = ?)
        GROUP BY cl.id, cl.name, cl.capacity
        ORDER BY cl.name
      `)
      .all(yearId, classId, classId);

    const attStats = sqlite
      .prepare(`
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present_count,
          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent_count,
          SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late_count
        FROM attendance_records
        WHERE academic_year_id = ? AND ${attClassFilter}
      `)
      .get(yearId, classId) as { total: number; present_count: number; absent_count: number; late_count: number };

    const attendanceRate = attStats.total > 0 ? Math.round(((attStats.present_count + attStats.late_count) / attStats.total) * 100) : 100;

    const canFinance = hasPermission(req.user!.roles, 'finance.view');
    let finance = { totalBilled: 0, totalCollected: 0, totalUnpaid: 0, totalExpenses: 0 };
    if (canFinance) {
      const billedRow = sqlite
        .prepare('SELECT COALESCE(SUM(gross_amount - discount_amount), 0) as billed FROM student_fees WHERE academic_year_id = ?')
        .get(yearId) as { billed: number };
      const collectedRow = sqlite
        .prepare("SELECT COALESCE(SUM(amount), 0) as collected FROM payments WHERE academic_year_id = ? AND status = 'confirmed'")
        .get(yearId) as { collected: number };
      const expRow = sqlite
        .prepare('SELECT COALESCE(SUM(amount), 0) as exp FROM expenses WHERE academic_year_id = ?')
        .get(yearId) as { exp: number };
      finance = {
        totalBilled: billedRow.billed,
        totalCollected: collectedRow.collected,
        totalUnpaid: Math.max(0, billedRow.billed - collectedRow.collected),
        totalExpenses: expRow.exp,
      };
    }

    const recentStudents = sqlite
      .prepare(`
        SELECT s.id, s.matricule, s.first_name, s.last_name, cl.name as class_name, e.enrollment_date
        FROM enrollments e
        JOIN students s ON s.id = e.student_id
        JOIN classes cl ON cl.id = e.class_id
        WHERE e.academic_year_id = ? AND ${classFilter}
        ORDER BY e.enrollment_date DESC, s.created_at DESC
        LIMIT 6
      `)
      .all(yearId, classId);

    const announcements = sqlite.prepare('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 4').all();
    const lowStock = sqlite.prepare('SELECT id, name, quantity, min_threshold FROM inventory_items WHERE quantity <= min_threshold').all();

    const classPerformance = sqlite
      .prepare(`
        SELECT cl.name as name, ROUND(AVG(g.score), 2) as average
        FROM grades g
        JOIN evaluations ev ON ev.id = g.evaluation_id
        JOIN classes cl ON cl.id = ev.class_id
        WHERE ev.academic_year_id = ?
          AND g.is_absent = 0 AND g.score IS NOT NULL
          AND (? = '' OR ev.term_id = ?)
          AND (? = '' OR ev.class_id = ?)
        GROUP BY cl.id, cl.name
        ORDER BY average DESC
      `)
      .all(yearId, termId, termId, classId, classId);

    res.json({
      totalStudents,
      totalStaff,
      attendanceRate,
      attendanceStats: attStats,
      byCycle: byCycleData,
      byClass,
      classPerformance,
      finance,
      recentStudents,
      announcements,
      alerts: lowStock,
    });
  });

  // --- DASHBOARDS SPÉCIALISÉS (tableaux de bord par profil) ---

  // Comptable / Caissier : trésorerie du jour
  router.get('/dashboard/finance', requireAuth, requirePerm('finance.view'), (req: AuthedRequest, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const yearId = (req.query.yearId as string) || '';

    const todayPayments = sqlite
      .prepare(`
        SELECT COALESCE(SUM(amount), 0) as collected, COUNT(*) as count
        FROM payments WHERE status = 'confirmed' AND substr(paid_at, 1, 10) = ?
        ${yearId ? 'AND academic_year_id = ?' : ''}
      `)
      .get(...(yearId ? [today, yearId] : [today])) as { collected: number; count: number };

    const todayExpenses = sqlite
      .prepare(`
        SELECT COALESCE(SUM(amount), 0) as spent, COUNT(*) as count
        FROM expenses WHERE expense_date = ?
        ${yearId ? 'AND academic_year_id = ?' : ''}
      `)
      .get(...(yearId ? [today, yearId] : [today])) as { spent: number; count: number };

    const openSession = sqlite
      .prepare("SELECT id, cashier_id, opened_at, opening_balance FROM cash_sessions WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1")
      .get() as { id: string; cashier_id: string; opened_at: string; opening_balance: number } | undefined;

    const todaySessions = sqlite
      .prepare("SELECT COUNT(*) as c FROM cash_sessions WHERE substr(opened_at, 1, 10) = ?")
      .get(today) as { c: number };

    const unpaidByClass = sqlite
      .prepare(`
        SELECT cl.name as class_name, COALESCE(SUM(sf.gross_amount - sf.discount_amount), 0) as unpaid
        FROM student_fees sf
        JOIN enrollments e ON e.student_id = sf.student_id AND e.status = 'active'
        JOIN classes cl ON cl.id = e.class_id
        WHERE sf.status IN ('pending', 'partial')
        ${yearId ? 'AND sf.academic_year_id = ?' : ''}
        GROUP BY cl.id, cl.name
        ORDER BY unpaid DESC
        LIMIT 10
      `)
      .all(...(yearId ? [yearId] : [])) as Array<{ class_name: string; unpaid: number }>;

    res.json({
      today,
      cash: {
        collectedToday: todayPayments.collected,
        paymentsToday: todayPayments.count,
        spentToday: todayExpenses.spent,
        expensesToday: todayExpenses.count,
        balanceToday: todayPayments.collected - todayExpenses.spent,
        openSession,
        sessionsToday: todaySessions.c,
      },
      unpaidByClass,
    });
  });

  // Surveillant général : absences à justifier
  router.get('/dashboard/supervision', requireAuth, requirePerm('attendance.record'), (req: AuthedRequest, res) => {
    const yearId = (req.query.yearId as string) || '';
    const yearFilter = yearId ? 'AND ar.academic_year_id = ?' : '';
    const yearParam = yearId ? [yearId] : [];

    const pendingJustifications = sqlite
      .prepare(`
        SELECT aj.id, aj.reason, aj.submitted_by, aj.document_path, aj.approval_status,
               aj.created_at, s.first_name, s.last_name, s.matricule, cl.name as class_name
        FROM absence_justifications aj
        JOIN attendance_records ar ON ar.id = aj.attendance_id
        JOIN students s ON s.id = ar.student_id
        JOIN classes cl ON cl.id = ar.class_id
        WHERE aj.approval_status = 'pending'
        ${yearFilter}
        ORDER BY aj.created_at DESC
        LIMIT 20
      `)
      .all(...yearParam);

    const absenceStats = sqlite
      .prepare(`
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN ar.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
          SUM(CASE WHEN ar.status = 'late' THEN 1 ELSE 0 END) as late_count,
          SUM(CASE WHEN ar.status = 'excused' THEN 1 ELSE 0 END) as excused_count
        FROM attendance_records ar
        WHERE ar.status IN ('absent', 'late', 'excused')
        ${yearFilter}
      `)
      .get(...yearParam) as { total: number; absent_count: number; late_count: number; excused_count: number };

    const absencesByClass = sqlite
      .prepare(`
        SELECT cl.name as class_name, COUNT(*) as count
        FROM attendance_records ar
        JOIN classes cl ON cl.id = ar.class_id
        WHERE ar.status IN ('absent', 'late')
        ${yearFilter}
        GROUP BY cl.id, cl.name
        ORDER BY count DESC
        LIMIT 10
      `)
      .all(...yearParam) as Array<{ class_name: string; count: number }>;

    res.json({
      counts: {
        absent: absenceStats.absent_count,
        late: absenceStats.late_count,
        excused: absenceStats.excused_count,
        pendingJustifications: pendingJustifications.length,
      },
      pendingJustifications,
      absencesByClass,
    });
  });

  // Enseignant : évaluations en attente
  router.get('/dashboard/teaching', requireAuth, requirePerm('grades.entry'), (req: AuthedRequest, res) => {
    const staffId = req.user!.staffId;
    if (!staffId) {
      res.json({ empty: true, staffId: null });
      return;
    }
    const yearId = (req.query.yearId as string) || '';
    const yearFilter = yearId ? 'AND ev.academic_year_id = ?' : '';
    const yearParam = yearId ? [yearId] : [];

    const pendingEvaluations = sqlite
      .prepare(`
        SELECT ev.id, ev.title, ev.eval_type, ev.eval_date, ev.status, ev.max_score,
               cl.name as class_name, s.name as subject_name
        FROM evaluations ev
        JOIN classes cl ON cl.id = ev.class_id
        JOIN subjects s ON s.id = ev.subject_id
        WHERE ev.teacher_staff_id = ? AND ev.status IN ('draft', 'submitted')
        ${yearFilter}
        ORDER BY ev.eval_date DESC
        LIMIT 20
      `)
      .all(staffId, ...yearParam);

    const counts = sqlite
      .prepare(`
        SELECT
          SUM(CASE WHEN ev.status = 'draft' THEN 1 ELSE 0 END) as draft,
          SUM(CASE WHEN ev.status = 'submitted' THEN 1 ELSE 0 END) as submitted,
          SUM(CASE WHEN ev.status = 'validated' THEN 1 ELSE 0 END) as validated,
          SUM(CASE WHEN ev.status = 'published' THEN 1 ELSE 0 END) as published
        FROM evaluations ev
        WHERE ev.teacher_staff_id = ?
        ${yearFilter}
      `)
      .get(staffId, ...yearParam) as { draft: number; submitted: number; validated: number; published: number };

    const pendingGrades = sqlite
      .prepare(`
        SELECT COUNT(*) as c
        FROM grades g
        JOIN evaluations ev ON ev.id = g.evaluation_id
        WHERE ev.teacher_staff_id = ? AND g.status IN ('draft', 'submitted')
        ${yearFilter}
      `)
      .get(staffId, ...yearParam) as { c: number };

    res.json({
      staffId,
      counts: {
        draft: counts.draft ?? 0,
        submitted: counts.submitted ?? 0,
        validated: counts.validated ?? 0,
        published: counts.published ?? 0,
        pendingGrades: pendingGrades.c,
      },
      pendingEvaluations,
    });
  });

  // --- SETTINGS & ORGANIZATION ---
  router.get('/settings', requireAuth, (_req, res) => {
    const settings = sqlite.prepare('SELECT * FROM school_settings LIMIT 1').get();
    res.json(settings);
  });

  router.put('/settings', requireAuth, requirePerm('settings.manage'), (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const cur = sqlite.prepare('SELECT id FROM school_settings LIMIT 1').get() as { id: string };
    sqlite
      .prepare(`
        UPDATE school_settings
        SET school_name = ?, motto = ?, address = ?, city = ?, country = ?, phone = ?, email = ?, website = ?,
            director_name = ?, currency = ?, default_passing_average = ?, grading_scale = ?, matricule_prefix = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `)
      .run(
        b.school_name, b.motto, b.address, b.city, b.country, b.phone, b.email, b.website,
        b.director_name, b.currency, Number(b.default_passing_average ?? 10), Number(b.grading_scale ?? 20),
        b.matricule_prefix || 'EDG', cur.id
      );
    logAudit(req.user!.id, 'UPDATE_SETTINGS', 'school_settings', cur.id);
    res.json(sqlite.prepare('SELECT * FROM school_settings LIMIT 1').get());
  });

  router.get('/organization', requireAuth, (req, res) => {
    const years = sqlite.prepare('SELECT * FROM academic_years ORDER BY start_date DESC').all() as Array<{ id: string; status: string }>;
    const activeYearId =
      (req.query.yearId as string) || years.find((y) => y.status === 'active')?.id || years[0]?.id;

    const terms = activeYearId
      ? sqlite.prepare('SELECT * FROM terms WHERE academic_year_id = ? ORDER BY order_index').all(activeYearId)
      : [];
    const cycles = sqlite.prepare('SELECT * FROM cycles ORDER BY order_index').all();
    const levels = sqlite
      .prepare('SELECT l.*, c.name as cycle_name FROM levels l JOIN cycles c ON c.id = l.cycle_id ORDER BY l.order_index')
      .all();
    const rooms = sqlite.prepare('SELECT * FROM rooms ORDER BY code').all();
    const classes = activeYearId
      ? sqlite
          .prepare(`
            SELECT cl.*, l.name as level_name, c.name as cycle_name, r.name as room_name,
              (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = cl.id AND e.status = 'active') as student_count
            FROM classes cl
            JOIN levels l ON l.id = cl.level_id
            JOIN cycles c ON c.id = l.cycle_id
            LEFT JOIN rooms r ON r.id = cl.room_id
            WHERE cl.academic_year_id = ?
            ORDER BY l.order_index, cl.name
          `)
          .all(activeYearId)
      : [];
    const subjects = sqlite.prepare('SELECT * FROM subjects ORDER BY name').all();
    const classSubjects = activeYearId
      ? sqlite
          .prepare(`
            SELECT cs.*, cl.name as class_name, s.name as subject_name, s.code as subject_code
            FROM class_subjects cs
            JOIN classes cl ON cl.id = cs.class_id
            JOIN subjects s ON s.id = cs.subject_id
            WHERE cl.academic_year_id = ?
          `)
          .all(activeYearId)
      : [];
    const teacherAssignments = activeYearId
      ? sqlite
          .prepare(`
            SELECT ta.*, st.full_name as teacher_name, cl.name as class_name, s.name as subject_name
            FROM teacher_assignments ta
            JOIN staff st ON st.id = ta.staff_id
            JOIN classes cl ON cl.id = ta.class_id
            JOIN subjects s ON s.id = ta.subject_id
            WHERE ta.academic_year_id = ?
          `)
          .all(activeYearId)
      : [];

    res.json({ years, activeYearId, terms, cycles, levels, rooms, classes, subjects, classSubjects, teacherAssignments });
  });

  router.post('/organization/years', requireAuth, requirePerm('organization.manage'), (req: AuthedRequest, res) => {
    const { label, start_date, end_date } = req.body ?? {};
    if (!label || !start_date || !end_date || end_date <= start_date) {
      res.status(400).json({ error: 'Dates ou libellé d’année scolaire invalides.' });
      return;
    }
    const id = uid();
    try {
      sqlite
        .prepare("INSERT INTO academic_years (id, label, start_date, end_date, status) VALUES (?, ?, ?, ?, 'draft')")
        .run(id, label, start_date, end_date);
      logAudit(req.user!.id, 'CREATE_YEAR', 'academic_years', id, { label });
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/organization/years/:id/activate', requireAuth, requirePerm('organization.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const yr = sqlite.prepare('SELECT status FROM academic_years WHERE id = ?').get(id) as { status: string } | undefined;
    if (!yr || yr.status === 'closed') {
      res.status(409).json({ error: 'Impossible de réactiver une année clôturée ou introuvable.' });
      return;
    }
    sqlite.exec('BEGIN');
    sqlite.prepare("UPDATE academic_years SET status = 'draft' WHERE status = 'active'").run();
    sqlite.prepare("UPDATE academic_years SET status = 'active' WHERE id = ?").run(id);
    logAudit(req.user!.id, 'ACTIVATE_YEAR', 'academic_years', id);
    sqlite.exec('COMMIT');
    res.json({ ok: true });
  });

  router.post('/organization/years/:id/close', requireAuth, requirePerm('organization.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    sqlite
      .prepare("UPDATE academic_years SET status = 'closed', closed_at = datetime('now') WHERE id = ?")
      .run(id);
    logAudit(req.user!.id, 'CLOSE_YEAR', 'academic_years', id);
    res.json({ ok: true });
  });

  router.post('/organization/terms', requireAuth, requirePerm('organization.manage'), (req: AuthedRequest, res) => {
    const { academic_year_id, name, code, order_index, start_date, end_date } = req.body ?? {};
    if (!ensureYearMutable(academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée : ajout de période impossible.' });
      return;
    }
    const id = uid();
    sqlite
      .prepare('INSERT INTO terms (id, academic_year_id, name, code, order_index, start_date, end_date) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, academic_year_id, name, code, Number(order_index || 1), start_date, end_date);
    res.status(201).json({ id });
  });

  router.post('/organization/classes', requireAuth, requirePerm('organization.manage'), (req: AuthedRequest, res) => {
    const { academic_year_id, level_id, room_id, name, capacity } = req.body ?? {};
    if (!ensureYearMutable(academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée : création de classe interdite.' });
      return;
    }
    const id = uid();
    try {
      sqlite
        .prepare('INSERT INTO classes (id, academic_year_id, level_id, room_id, name, capacity) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, academic_year_id, level_id, room_id || null, name, Number(capacity || 35));
      logAudit(req.user!.id, 'CREATE_CLASS', 'classes', id, { name });
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/organization/subjects', requireAuth, requirePerm('organization.manage'), (req, res) => {
    const { code, name, category, default_coefficient } = req.body ?? {};
    const id = uid();
    try {
      sqlite
        .prepare('INSERT INTO subjects (id, code, name, category, default_coefficient) VALUES (?, ?, ?, ?, ?)')
        .run(id, String(code).toUpperCase(), name, category || 'Général', Number(default_coefficient || 1));
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/organization/rooms', requireAuth, requirePerm('organization.manage'), (req, res) => {
    const { code, name, capacity, building, room_type } = req.body ?? {};
    const id = uid();
    try {
      sqlite
        .prepare('INSERT INTO rooms (id, code, name, capacity, building, room_type) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, String(code).toUpperCase(), name, Number(capacity || 35), building || null, room_type || 'classroom');
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/organization/class-subjects', requireAuth, requirePerm('organization.manage'), (req, res) => {
    const { class_id, subject_id, coefficient, weekly_hours } = req.body ?? {};
    const id = uid();
    sqlite
      .prepare(`
        INSERT INTO class_subjects (id, class_id, subject_id, coefficient, weekly_hours)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(class_id, subject_id) DO UPDATE SET coefficient = excluded.coefficient, weekly_hours = excluded.weekly_hours
      `)
      .run(id, class_id, subject_id, Number(coefficient || 1), Number(weekly_hours || 2));
    res.status(201).json({ ok: true });
  });

  router.post('/organization/teacher-assignments', requireAuth, requirePerm('organization.manage'), (req, res) => {
    const { academic_year_id, staff_id, class_id, subject_id } = req.body ?? {};
    if (!ensureYearMutable(academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée : affectation impossible.' });
      return;
    }
    const id = uid();
    try {
      sqlite
        .prepare('INSERT INTO teacher_assignments (id, academic_year_id, staff_id, class_id, subject_id) VALUES (?, ?, ?, ?, ?)')
        .run(id, academic_year_id, staff_id, class_id, subject_id);
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/organization/teacher-assignments/:id', requireAuth, requirePerm('organization.manage'), (req, res) => {
    sqlite.prepare('DELETE FROM teacher_assignments WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  // --- STUDENTS ---
  router.get('/students', requireAuth, requirePerm('students.view'), (req: AuthedRequest, res) => {
    const yearId =
      (req.query.yearId as string) ||
      (sqlite.prepare("SELECT id FROM academic_years WHERE status = 'active' LIMIT 1").get() as { id: string } | undefined)?.id ||
      '';
    if (!yearId) {
      res.json([]);
      return;
    }
    const search = String(req.query.search || '').trim().toLowerCase();
    const classId = String(req.query.classId || '');
    const status = String(req.query.status || '');

    const rows = sqlite
      .prepare(`
        SELECT s.*, e.class_id, cl.name as class_name, lv.name as level_name, cy.name as cycle_name,
          COALESCE((SELECT SUM(sf.gross_amount - sf.discount_amount) FROM student_fees sf WHERE sf.student_id = s.id AND sf.academic_year_id = ?), 0) -
          COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.student_id = s.id AND p.academic_year_id = ? AND p.status = 'confirmed'), 0) as balance_due
        FROM students s
        LEFT JOIN enrollments e ON e.student_id = s.id AND e.academic_year_id = ?
        LEFT JOIN classes cl ON cl.id = e.class_id
        LEFT JOIN levels lv ON lv.id = cl.level_id
        LEFT JOIN cycles cy ON cy.id = lv.cycle_id
        ORDER BY s.last_name, s.first_name
      `)
      .all(yearId, yearId, yearId) as Array<Record<string, unknown>>;

    let filtered = rows;
    if (req.user!.roles.length === 1 && req.user!.roles[0] === 'teacher' && req.user!.staffId) {
      const assigned = sqlite
        .prepare('SELECT DISTINCT class_id FROM teacher_assignments WHERE staff_id = ? AND academic_year_id = ?')
        .all(req.user!.staffId, yearId) as { class_id: string }[];
      const set = new Set(assigned.map((a) => a.class_id));
      filtered = filtered.filter((r) => set.has(String(r.class_id || '')));
    }
    if (search) {
      filtered = filtered.filter((r) =>
        `${r.matricule} ${r.first_name} ${r.last_name}`.toLowerCase().includes(search)
      );
    }
    if (classId) {
      filtered = filtered.filter((r) => r.class_id === classId);
    }
    if (status) {
      filtered = filtered.filter((r) => r.status === status);
    }

    res.json(filtered);
  });

  router.post('/students', requireAuth, requirePerm('students.write'), (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (!b.first_name || !b.last_name || !b.date_of_birth || !b.gender || !b.class_id || !b.academic_year_id) {
      res.status(400).json({ error: 'Champs obligatoires manquants pour l’inscription.' });
      return;
    }
    if (!ensureYearMutable(b.academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée : nouvelle inscription impossible.' });
      return;
    }

    const id = uid();
    const settings = sqlite.prepare('SELECT matricule_prefix FROM school_settings LIMIT 1').get() as { matricule_prefix: string };
    const yr = new Date().getFullYear();
    const countRow = sqlite.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number };
    const matricule = `${settings.matricule_prefix || 'EDG'}-${yr}-${String(countRow.c + 1).padStart(4, '0')}`;

    sqlite.exec('BEGIN');
    try {
      sqlite
        .prepare(`
          INSERT INTO students (id, matricule, first_name, last_name, date_of_birth, place_of_birth, gender, address, emergency_contact_name, emergency_contact_phone, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
        `)
        .run(
          id, matricule, b.first_name, b.last_name, b.date_of_birth, b.place_of_birth || null,
          b.gender, b.address || null, b.emergency_contact_name || null, b.emergency_contact_phone || null
        );
      sqlite
        .prepare("INSERT INTO enrollments (id, student_id, academic_year_id, class_id, enrollment_type, status) VALUES (?, ?, ?, ?, ?, 'active')")
        .run(uid(), id, b.academic_year_id, b.class_id, b.enrollment_type || 'new');

      // Assign default registration fee if exists
      const inscFee = sqlite.prepare("SELECT id, name, default_amount FROM fee_types WHERE code = 'INSC'").get() as
        | { id: string; name: string; default_amount: number }
        | undefined;
      if (inscFee) {
        sqlite
          .prepare("INSERT INTO student_fees (id, academic_year_id, student_id, fee_type_id, label, gross_amount, discount_amount, due_date, status) VALUES (?, ?, ?, ?, ?, ?, 0, date('now', '+15 days'), 'pending')")
          .run(uid(), b.academic_year_id, id, inscFee.id, inscFee.name, inscFee.default_amount);
      }

      logAudit(req.user!.id, 'CREATE_STUDENT', 'students', id, { matricule });
      sqlite.exec('COMMIT');
      res.status(201).json({ id, matricule });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/students/:id', requireAuth, requirePerm('students.write'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const b = req.body ?? {};
    sqlite
      .prepare(`
        UPDATE students
        SET first_name = ?, last_name = ?, date_of_birth = ?, place_of_birth = ?, gender = ?,
            address = ?, emergency_contact_name = ?, emergency_contact_phone = ?, status = ?
        WHERE id = ?
      `)
      .run(
        b.first_name, b.last_name, b.date_of_birth, b.place_of_birth || null, b.gender,
        b.address || null, b.emergency_contact_name || null, b.emergency_contact_phone || null, b.status || 'active', id
      );
    logAudit(req.user!.id, 'UPDATE_STUDENT', 'students', id);
    res.json({ ok: true });
  });

  router.post('/students/:id/transfer', requireAuth, requirePerm('students.write'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { academic_year_id, new_class_id } = req.body ?? {};
    if (!ensureYearMutable(academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée.' });
      return;
    }
    sqlite
      .prepare('UPDATE enrollments SET class_id = ? WHERE student_id = ? AND academic_year_id = ?')
      .run(new_class_id, id, academic_year_id);
    logAudit(req.user!.id, 'CHANGE_STUDENT_CLASS', 'students', id, { new_class_id });
    res.json({ ok: true });
  });

  router.post('/students/:id/archive', requireAuth, requirePerm('students.write'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    sqlite.prepare("UPDATE students SET status = 'archived' WHERE id = ?").run(id);
    logAudit(req.user!.id, 'ARCHIVE_STUDENT', 'students', id);
    res.json({ ok: true });
  });

  router.post('/students/:id/restore', requireAuth, requirePerm('students.write'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    sqlite.prepare("UPDATE students SET status = 'active' WHERE id = ?").run(id);
    logAudit(req.user!.id, 'RESTORE_STUDENT', 'students', id);
    res.json({ ok: true });
  });

  router.post('/students/:id/enroll', requireAuth, requirePerm('students.write'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { academic_year_id, class_id, enrollment_type } = req.body ?? {};
    if (!academic_year_id || !class_id) {
      res.status(400).json({ error: 'Année scolaire et classe requises.' });
      return;
    }
    if (!ensureYearMutable(academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée : réinscription interdite.' });
      return;
    }
    try {
      sqlite
        .prepare(`
          INSERT INTO enrollments (id, student_id, academic_year_id, class_id, enrollment_type, status)
          VALUES (?, ?, ?, ?, ?, 'active')
          ON CONFLICT(student_id, academic_year_id) DO UPDATE SET class_id = excluded.class_id, status = 'active'
        `)
        .run(uid(), id, academic_year_id, class_id, enrollment_type || 're_enrollment');
      sqlite.prepare("UPDATE students SET status = 'active' WHERE id = ?").run(id);
      logAudit(req.user!.id, 'REENROLL_STUDENT', 'enrollments', id, { academic_year_id, class_id });
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/students/:id/detail', requireAuth, requirePerm('students.view'), (req, res) => {
    const { id } = req.params;
    const student = sqlite.prepare('SELECT * FROM students WHERE id = ?').get(id);
    if (!student) {
      res.status(404).json({ error: 'Élève introuvable.' });
      return;
    }
    const enrollments = sqlite
      .prepare(`
        SELECT e.*, ay.label as year_label, cl.name as class_name
        FROM enrollments e
        JOIN academic_years ay ON ay.id = e.academic_year_id
        JOIN classes cl ON cl.id = e.class_id
        WHERE e.student_id = ?
        ORDER BY ay.start_date DESC
      `)
      .all(id);
    const guardians = sqlite
      .prepare(`
        SELECT g.*, sg.is_primary_legal
        FROM student_guardians sg
        JOIN guardians g ON g.id = sg.guardian_id
        WHERE sg.student_id = ?
      `)
      .all(id);
    const grades = sqlite
      .prepare(`
        SELECT g.*, ev.title as eval_title, ev.max_score, ev.eval_date, s.name as subject_name
        FROM grades g
        JOIN evaluations ev ON ev.id = g.evaluation_id
        JOIN subjects s ON s.id = ev.subject_id
        WHERE g.student_id = ?
        ORDER BY ev.eval_date DESC
      `)
      .all(id);
    const attendance = sqlite
      .prepare('SELECT * FROM attendance_records WHERE student_id = ? ORDER BY attendance_date DESC LIMIT 20')
      .all(id);
    const fees = sqlite
      .prepare('SELECT * FROM student_fees WHERE student_id = ? ORDER BY due_date DESC')
      .all(id);
    const payments = sqlite
      .prepare("SELECT p.*, r.receipt_number FROM payments p LEFT JOIN receipts r ON r.payment_id = p.id WHERE p.student_id = ? ORDER BY p.paid_at DESC")
      .all(id);

    res.json({ student, enrollments, guardians, grades, attendance, fees, payments });
  });

  // --- GUARDIANS ---
  router.get('/guardians', requireAuth, requirePerm('guardians.manage'), (_req, res) => {
    const rows = sqlite.prepare('SELECT * FROM guardians ORDER BY full_name').all() as Array<{ id: string; [k: string]: unknown }>;
    const links = sqlite
      .prepare(`
        SELECT sg.guardian_id, s.id as student_id, s.first_name || ' ' || s.last_name as full_name
        FROM student_guardians sg
        JOIN students s ON s.id = sg.student_id
      `)
      .all() as { guardian_id: string; student_id: string; full_name: string }[];

    const enriched = rows.map((g) => {
      const children = links.filter((l) => l.guardian_id === g.id);
      return {
        ...g,
        children_names: children.map((c) => c.full_name),
        children_ids: children.map((c) => c.student_id),
      };
    });
    res.json(enriched);
  });

  router.post('/guardians', requireAuth, requirePerm('guardians.manage'), (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const id = uid();
    sqlite
      .prepare('INSERT INTO guardians (id, full_name, relationship, phone, email, profession, address, is_emergency_contact) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, b.full_name, b.relationship || 'Parent', b.phone, b.email || null, b.profession || null, b.address || null, b.is_emergency_contact ? 1 : 0);
    if (b.student_id) {
      sqlite
        .prepare('INSERT INTO student_guardians (id, student_id, guardian_id, is_primary_legal) VALUES (?, ?, ?, 1)')
        .run(uid(), b.student_id, id);
    }
    logAudit(req.user!.id, 'CREATE_GUARDIAN', 'guardians', id);
    res.status(201).json({ id });
  });

  router.post('/guardians/:id/link', requireAuth, requirePerm('guardians.manage'), (req, res) => {
    const { id } = req.params;
    const { student_id, is_primary_legal } = req.body ?? {};
    sqlite
      .prepare('INSERT OR IGNORE INTO student_guardians (id, student_id, guardian_id, is_primary_legal) VALUES (?, ?, ?, ?)')
      .run(uid(), student_id, id, is_primary_legal ? 1 : 0);
    res.json({ ok: true });
  });

  router.delete('/guardians/:id/link/:studentId', requireAuth, requirePerm('guardians.manage'), (req, res) => {
    sqlite.prepare('DELETE FROM student_guardians WHERE guardian_id = ? AND student_id = ?').run(req.params.id, req.params.studentId);
    res.json({ ok: true });
  });

  // --- STAFF ---
  router.get('/staff', requireAuth, requirePerm('staff.view'), (_req, res) => {
    res.json(sqlite.prepare('SELECT * FROM staff ORDER BY full_name').all());
  });

  router.post('/staff', requireAuth, requirePerm('staff.manage'), (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const id = uid();
    const countRow = sqlite.prepare('SELECT COUNT(*) as c FROM staff').get() as { c: number };
    const code = b.employee_code || `EMP-${String(countRow.c + 1).padStart(3, '0')}`;
    sqlite
      .prepare('INSERT INTO staff (id, employee_code, full_name, staff_type, function_title, contract_type, hire_date, base_salary, phone, email, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, code, b.full_name, b.staff_type || 'teacher', b.function_title, b.contract_type || 'CDI', b.hire_date, Number(b.base_salary || 0), b.phone || null, b.email || null, 'active');
    logAudit(req.user!.id, 'CREATE_STAFF', 'staff', id, { code });
    res.status(201).json({ id, employee_code: code });
  });

  router.put('/staff/:id', requireAuth, requirePerm('staff.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const b = req.body ?? {};
    sqlite
      .prepare(`
        UPDATE staff
        SET full_name = ?, staff_type = ?, function_title = ?, contract_type = ?, hire_date = ?, base_salary = ?, phone = ?, email = ?
        WHERE id = ?
      `)
      .run(b.full_name, b.staff_type || 'teacher', b.function_title, b.contract_type || 'CDI', b.hire_date, Number(b.base_salary || 0), b.phone || null, b.email || null, id);
    logAudit(req.user!.id, 'UPDATE_STAFF', 'staff', id);
    res.json({ ok: true });
  });

  router.patch('/staff/:id/status', requireAuth, requirePerm('staff.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { status } = req.body ?? {};
    if (!['active', 'on_leave', 'terminated'].includes(status)) {
      res.status(400).json({ error: 'Statut personnel invalide.' });
      return;
    }
    sqlite.prepare('UPDATE staff SET status = ? WHERE id = ?').run(status, id);
    logAudit(req.user!.id, 'UPDATE_STAFF_STATUS', 'staff', id, { status });
    res.json({ ok: true });
  });

  // --- EVALUATIONS & GRADES ---
  router.get('/evaluations', requireAuth, (req: AuthedRequest, res) => {
    const yearId = (req.query.yearId as string) || (sqlite.prepare("SELECT id FROM academic_years WHERE status = 'active' LIMIT 1").get() as { id: string })?.id;
    const classId = req.query.classId as string | undefined;
    const termId = req.query.termId as string | undefined;

    let rows = sqlite
      .prepare(`
        SELECT ev.*, cl.name as class_name, s.name as subject_name, t.name as term_name
        FROM evaluations ev
        JOIN classes cl ON cl.id = ev.class_id
        JOIN subjects s ON s.id = ev.subject_id
        JOIN terms t ON t.id = ev.term_id
        WHERE ev.academic_year_id = ?
        ORDER BY ev.eval_date DESC
      `)
      .all(yearId) as Array<Record<string, unknown>>;

    if (classId) rows = rows.filter((r) => r.class_id === classId);
    if (termId) rows = rows.filter((r) => r.term_id === termId);

    if (req.user!.roles.length === 1 && req.user!.roles[0] === 'teacher' && req.user!.staffId) {
      const assigned = sqlite
        .prepare('SELECT class_id, subject_id FROM teacher_assignments WHERE staff_id = ? AND academic_year_id = ?')
        .all(req.user!.staffId, yearId) as { class_id: string; subject_id: string }[];
      rows = rows.filter((r) => assigned.some((a) => a.class_id === r.class_id && a.subject_id === r.subject_id));
    }

    res.json(rows);
  });

  router.post('/evaluations', requireAuth, requirePerm('grades.entry'), (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (!ensureYearMutable(b.academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée : création d’évaluation interdite.' });
      return;
    }
    const id = uid();
    sqlite
      .prepare(`
        INSERT INTO evaluations (id, academic_year_id, term_id, class_id, subject_id, teacher_staff_id, title, eval_type, max_score, weight, eval_date, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')
      `)
      .run(
        id, b.academic_year_id, b.term_id, b.class_id, b.subject_id, req.user!.staffId || null,
        b.title, b.eval_type || 'devoir', Number(b.max_score || 20), Number(b.weight || 1), b.eval_date
      );
    logAudit(req.user!.id, 'CREATE_EVALUATION', 'evaluations', id);
    res.status(201).json({ id });
  });

  router.get('/evaluations/:id/grades', requireAuth, (req, res) => {
    const { id } = req.params;
    const ev = sqlite.prepare('SELECT * FROM evaluations WHERE id = ?').get(id) as { class_id: string; academic_year_id: string } | undefined;
    if (!ev) {
      res.status(404).json({ error: 'Évaluation introuvable.' });
      return;
    }

    const students = sqlite
      .prepare(`
        SELECT s.id as student_id, s.matricule, s.first_name || ' ' || s.last_name as student_name,
               g.id as grade_id, g.score, COALESCE(g.is_absent, 0) as is_absent, g.appreciation, COALESCE(g.status, 'draft') as status
        FROM enrollments e
        JOIN students s ON s.id = e.student_id
        LEFT JOIN grades g ON g.evaluation_id = ? AND g.student_id = s.id
        WHERE e.class_id = ? AND e.academic_year_id = ? AND e.status = 'active'
        ORDER BY s.last_name, s.first_name
      `)
      .all(id, ev.class_id, ev.academic_year_id);

    res.json({ evaluation: ev, rows: students });
  });

  router.post('/evaluations/:id/grades/bulk', requireAuth, requirePerm('grades.entry'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { entries, submit } = req.body ?? {};
    const ev = sqlite.prepare('SELECT * FROM evaluations WHERE id = ?').get(id) as
      | { id: string; academic_year_id: string; max_score: number; status: string }
      | undefined;

    if (!ev) {
      res.status(404).json({ error: 'Évaluation introuvable.' });
      return;
    }
    if (!ensureYearMutable(ev.academic_year_id)) {
      res.status(409).json({ error: 'Année scolaire clôturée.' });
      return;
    }
    if (ev.status === 'published' && !hasPermission(req.user!.roles, 'grades.publish_override')) {
      res.status(403).json({ error: 'Les notes publiées ne peuvent plus être modifiées sans autorisation pédagogique.' });
      return;
    }

    const nextStatus = submit ? 'submitted' : ev.status === 'published' ? 'published' : 'draft';
    sqlite.exec('BEGIN');
    try {
      const stmt = sqlite.prepare(`
        INSERT INTO grades (id, evaluation_id, student_id, score, is_absent, appreciation, status, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(evaluation_id, student_id) DO UPDATE SET
          score = excluded.score,
          is_absent = excluded.is_absent,
          appreciation = excluded.appreciation,
          status = excluded.status,
          updated_by = excluded.updated_by,
          updated_at = datetime('now')
      `);

      for (const item of entries as Array<{ student_id: string; score: number | null; is_absent: boolean; appreciation?: string }>) {
        if (item.score !== null && !item.is_absent && (item.score < 0 || item.score > ev.max_score)) {
          throw new Error(`Note invalide (${item.score}) : doit être comprise entre 0 et ${ev.max_score}.`);
        }
        stmt.run(
          uid(),
          id,
          item.student_id,
          item.is_absent ? null : item.score,
          item.is_absent ? 1 : 0,
          item.appreciation || null,
          nextStatus,
          req.user!.id
        );
      }

      if (submit && ev.status === 'draft') {
        sqlite.prepare("UPDATE evaluations SET status = 'submitted' WHERE id = ?").run(id);
      }
      if (ev.status === 'published') {
        logAudit(req.user!.id, 'OVERRIDE_PUBLISHED_GRADES', 'evaluations', id, { count: entries.length });
      }
      sqlite.exec('COMMIT');
      res.json({ ok: true, status: nextStatus });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/evaluations/:id/status', requireAuth, requirePerm('grades.validate'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { status } = req.body ?? {};
    if (!['draft', 'submitted', 'validated', 'published'].includes(status)) {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    sqlite.exec('BEGIN');
    sqlite.prepare('UPDATE evaluations SET status = ? WHERE id = ?').run(status, id);
    sqlite.prepare('UPDATE grades SET status = ? WHERE evaluation_id = ?').run(status, id);
    logAudit(req.user!.id, 'CHANGE_EVALUATION_STATUS', 'evaluations', id, { status });
    sqlite.exec('COMMIT');
    res.json({ ok: true, status });
  });

  // --- REPORT CARDS & DELIBERATIONS ---
  router.post('/reports/generate', requireAuth, requirePerm('reports.manage'), (req: AuthedRequest, res) => {
    const { academic_year_id, term_id, class_id } = req.body ?? {};
    if (!academic_year_id || !term_id || !class_id) {
      res.status(400).json({ error: 'Année, période et classe requises.' });
      return;
    }

    const students = sqlite
      .prepare(`
        SELECT s.id, s.first_name || ' ' || s.last_name as full_name
        FROM enrollments e
        JOIN students s ON s.id = e.student_id
        WHERE e.class_id = ? AND e.academic_year_id = ? AND e.status = 'active'
      `)
      .all(class_id, academic_year_id) as { id: string; full_name: string }[];

    const subjects = sqlite
      .prepare(`
        SELECT s.id, s.name, COALESCE(cs.coefficient, s.default_coefficient) as coefficient
        FROM class_subjects cs
        JOIN subjects s ON s.id = cs.subject_id
        WHERE cs.class_id = ?
      `)
      .all(class_id) as { id: string; name: string; coefficient: number }[];

    const evals = sqlite
      .prepare('SELECT id, subject_id, max_score, weight FROM evaluations WHERE class_id = ? AND term_id = ?')
      .all(class_id, term_id) as { id: string; subject_id: string; max_score: number; weight: number }[];

    const grades = sqlite
      .prepare(`
        SELECT g.evaluation_id, g.student_id, g.score, g.is_absent
        FROM grades g
        JOIN evaluations ev ON ev.id = g.evaluation_id
        WHERE ev.class_id = ? AND ev.term_id = ?
      `)
      .all(class_id, term_id) as { evaluation_id: string; student_id: string; score: number | null; is_absent: number }[];

    const inputs = students.map((st) => ({
      studentId: st.id,
      studentName: st.full_name,
      subjects: subjects.map((subj) => {
        const subjEvals = evals.filter((e) => e.subject_id === subj.id);
        return {
          subjectId: subj.id,
          subjectName: subj.name,
          coefficient: subj.coefficient,
          grades: subjEvals.map((ev) => {
            const g = grades.find((gr) => gr.evaluation_id === ev.id && gr.student_id === st.id);
            return {
              score: g ? g.score : null,
              isAbsent: g ? Boolean(g.is_absent) : false,
              maxScore: ev.max_score,
              weight: ev.weight,
            };
          }),
        };
      }),
    }));

    const { ranked, classAverage } = computeClassRanking(inputs, 20, 2);

    sqlite.exec('BEGIN');
    try {
      const upsert = sqlite.prepare(`
        INSERT INTO report_cards (id, student_id, academic_year_id, term_id, class_id, general_average, class_average, rank_position, total_students, absences_count, details_json, generated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(student_id, term_id) DO UPDATE SET
          general_average = excluded.general_average,
          class_average = excluded.class_average,
          rank_position = excluded.rank_position,
          total_students = excluded.total_students,
          absences_count = excluded.absences_count,
          details_json = excluded.details_json,
          generated_at = datetime('now')
      `);

      for (const r of ranked) {
        const absRow = sqlite
          .prepare("SELECT COUNT(*) as c FROM attendance_records WHERE student_id = ? AND academic_year_id = ? AND status = 'absent'")
          .get(r.studentId, academic_year_id) as { c: number };
        upsert.run(
          uid(),
          r.studentId,
          academic_year_id,
          term_id,
          class_id,
          r.generalAverage,
          classAverage,
          r.rank,
          ranked.length,
          absRow.c,
          JSON.stringify(r.subjectResults)
        );
      }
      logAudit(req.user!.id, 'GENERATE_REPORT_CARDS', 'report_cards', class_id, { term_id, count: ranked.length });
      sqlite.exec('COMMIT');
      res.json({ count: ranked.length, classAverage });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/reports', requireAuth, (req, res) => {
    const classId = req.query.classId as string | undefined;
    const termId = req.query.termId as string | undefined;
    let rows = sqlite
      .prepare(`
        SELECT rc.*, s.first_name || ' ' || s.last_name as student_name, s.matricule,
               cl.name as class_name, t.name as term_name
        FROM report_cards rc
        JOIN students s ON s.id = rc.student_id
        JOIN classes cl ON cl.id = rc.class_id
        JOIN terms t ON t.id = rc.term_id
        ORDER BY rc.rank_position ASC NULLS LAST
      `)
      .all() as Array<Record<string, unknown>>;

    if (classId) rows = rows.filter((r) => r.class_id === classId);
    if (termId) rows = rows.filter((r) => r.term_id === termId);

    res.json(
      rows.map((r) => ({
        ...r,
        is_published: Boolean(r.is_published),
        details_json: typeof r.details_json === 'string' ? JSON.parse(r.details_json) : r.details_json,
      }))
    );
  });

  router.patch('/reports/:id/decision', requireAuth, requirePerm('reports.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { council_decision, council_observation } = req.body ?? {};
    sqlite
      .prepare('UPDATE report_cards SET council_decision = ?, council_observation = ? WHERE id = ?')
      .run(council_decision, council_observation || null, id);
    logAudit(req.user!.id, 'UPDATE_DELIBERATION', 'report_cards', id, { council_decision });
    res.json({ ok: true });
  });

  router.post('/reports/publish', requireAuth, requirePerm('reports.manage'), (req: AuthedRequest, res) => {
    const { reportIds, visible = true } = req.body ?? {};
    if (!Array.isArray(reportIds)) {
      res.status(400).json({ error: 'Liste des bulletins requise.' });
      return;
    }
    const stmt = sqlite.prepare('UPDATE report_cards SET is_published = ? WHERE id = ?');
    for (const rid of reportIds as string[]) {
      stmt.run(visible ? 1 : 0, rid);
    }
    logAudit(req.user!.id, 'PUBLISH_REPORT_CARDS', 'report_cards', null, { count: reportIds.length, visible });
    res.json({ ok: true });
  });

  // --- TIMETABLES ---
  router.get('/timetables', requireAuth, (req, res) => {
    const yearId = (req.query.yearId as string) || (sqlite.prepare("SELECT id FROM academic_years WHERE status = 'active' LIMIT 1").get() as { id: string })?.id;
    const slots = sqlite
      .prepare(`
        SELECT ts.*, tt.class_id, cl.name as class_name, s.name as subject_name,
               st.full_name as teacher_name, r.name as room_name
        FROM timetable_slots ts
        JOIN timetables tt ON tt.id = ts.timetable_id
        JOIN classes cl ON cl.id = tt.class_id
        JOIN subjects s ON s.id = ts.subject_id
        JOIN staff st ON st.id = ts.teacher_staff_id
        JOIN rooms r ON r.id = ts.room_id
        WHERE tt.academic_year_id = ?
        ORDER BY ts.day_of_week, ts.start_time
      `)
      .all(yearId);
    res.json(slots);
  });

  router.post('/timetables/slots', requireAuth, requirePerm('timetables.manage'), (req: AuthedRequest, res) => {
    const { academic_year_id, class_id, day_of_week, start_time, end_time, subject_id, teacher_staff_id, room_id } = req.body ?? {};
    if (!class_id || !day_of_week || !start_time || !end_time || end_time <= start_time) {
      res.status(400).json({ error: 'Créneau horaire invalide.' });
      return;
    }

    const existingSlots = sqlite
      .prepare(`
        SELECT ts.*, tt.class_id, cl.name as class_name, st.full_name as teacher_name, r.name as room_name
        FROM timetable_slots ts
        JOIN timetables tt ON tt.id = ts.timetable_id
        JOIN classes cl ON cl.id = tt.class_id
        JOIN staff st ON st.id = ts.teacher_staff_id
        JOIN rooms r ON r.id = ts.room_id
        WHERE tt.academic_year_id = ? AND ts.day_of_week = ?
      `)
      .all(academic_year_id, Number(day_of_week)) as Array<{
        class_id: string; class_name: string; teacher_staff_id: string; teacher_name: string;
        room_id: string; room_name: string; start_time: string; end_time: string;
      }>;

    for (const ex of existingSlots) {
      if (!hasTimeOverlap(start_time, end_time, ex.start_time, ex.end_time)) continue;
      if (ex.class_id === class_id) {
        res.status(409).json({ error: `Chevauchement : la classe ${ex.class_name} a déjà un cours de ${ex.start_time} à ${ex.end_time}.` });
        return;
      }
      if (ex.teacher_staff_id === teacher_staff_id) {
        res.status(409).json({ error: `Conflit enseignant : ${ex.teacher_name} enseigne déjà en ${ex.class_name} (${ex.start_time}-${ex.end_time}).` });
        return;
      }
      if (ex.room_id === room_id) {
        res.status(409).json({ error: `Conflit de salle : ${ex.room_name} est occupée par ${ex.class_name} (${ex.start_time}-${ex.end_time}).` });
        return;
      }
    }

    let tt = sqlite
      .prepare('SELECT id FROM timetables WHERE academic_year_id = ? AND class_id = ?')
      .get(academic_year_id, class_id) as { id: string } | undefined;
    if (!tt) {
      const ttId = uid();
      const cls = sqlite.prepare('SELECT name FROM classes WHERE id = ?').get(class_id) as { name: string };
      sqlite
        .prepare('INSERT INTO timetables (id, academic_year_id, class_id, name, is_active) VALUES (?, ?, ?, ?, 1)')
        .run(ttId, academic_year_id, class_id, `Emploi du temps ${cls.name}`);
      tt = { id: ttId };
    }

    const slotId = uid();
    sqlite
      .prepare('INSERT INTO timetable_slots (id, timetable_id, day_of_week, start_time, end_time, subject_id, teacher_staff_id, room_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(slotId, tt.id, Number(day_of_week), start_time, end_time, subject_id, teacher_staff_id, room_id);
    logAudit(req.user!.id, 'CREATE_TIMETABLE_SLOT', 'timetable_slots', slotId);
    res.status(201).json({ id: slotId });
  });

  router.delete('/timetables/slots/:id', requireAuth, requirePerm('timetables.manage'), (req, res) => {
    sqlite.prepare('DELETE FROM timetable_slots WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  // --- ATTENDANCE & DISCIPLINE ---
  router.get('/attendance', requireAuth, (req, res) => {
    const classId = req.query.classId as string | undefined;
    const date = req.query.date as string | undefined;
    let rows = sqlite
      .prepare(`
        SELECT ar.*, s.first_name || ' ' || s.last_name as student_name, s.matricule, cl.name as class_name,
               aj.approval_status as justification_status, aj.reason as justification_reason, aj.id as justification_id
        FROM attendance_records ar
        JOIN students s ON s.id = ar.student_id
        JOIN classes cl ON cl.id = ar.class_id
        LEFT JOIN absence_justifications aj ON aj.attendance_id = ar.id
        ORDER BY ar.attendance_date DESC, ar.created_at DESC
      `)
      .all() as Array<Record<string, unknown>>;
    if (classId) rows = rows.filter((r) => r.class_id === classId);
    if (date) rows = rows.filter((r) => r.attendance_date === date);
    res.json(rows);
  });

  router.post('/attendance/bulk', requireAuth, requirePerm('attendance.record'), (req: AuthedRequest, res) => {
    const { academic_year_id, class_id, attendance_date, period_label, records } = req.body ?? {};
    if (!academic_year_id || !class_id || !attendance_date || !Array.isArray(records)) {
      res.status(400).json({ error: 'Paramètres d’appel incomplets.' });
      return;
    }

    sqlite.exec('BEGIN');
    try {
      const ins = sqlite.prepare(`
        INSERT INTO attendance_records (id, academic_year_id, student_id, class_id, attendance_date, period_label, status, minutes_late, recorded_by, notes, client_op_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(client_op_id) DO NOTHING
      `);
      for (const r of records as Array<{ student_id: string; status: string; minutes_late?: number; notes?: string; client_op_id?: string }>) {
        ins.run(
          uid(), academic_year_id, r.student_id, class_id, attendance_date,
          period_label || 'Journée', r.status, Number(r.minutes_late || 0),
          req.user!.id, r.notes || null, r.client_op_id || null
        );
      }
      sqlite.exec('COMMIT');
      res.status(201).json({ ok: true, count: records.length });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/attendance/:id/justify', requireAuth, requirePerm('attendance.justify'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { reason, approve } = req.body ?? {};
    const jId = uid();
    sqlite
      .prepare('INSERT INTO absence_justifications (id, attendance_id, reason, approval_status, reviewed_by, reviewed_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(jId, id, reason || 'Justificatif fourni', approve ? 'approved' : 'pending', approve ? req.user!.id : null);
    if (approve) {
      sqlite.prepare("UPDATE attendance_records SET status = 'excused' WHERE id = ?").run(id);
    }
    res.status(201).json({ id: jId });
  });

  router.get('/discipline', requireAuth, (req, res) => {
    const rows = sqlite
      .prepare(`
        SELECT da.*, s.first_name || ' ' || s.last_name as student_name, s.matricule
        FROM disciplinary_actions da
        JOIN students s ON s.id = da.student_id
        ORDER BY da.incident_date DESC
      `)
      .all();
    res.json(rows);
  });

  router.post('/discipline', requireAuth, requirePerm('discipline.manage'), (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const id = uid();
    sqlite
      .prepare('INSERT INTO disciplinary_actions (id, academic_year_id, student_id, incident_date, category, severity, description, sanction, parent_notified, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, b.academic_year_id, b.student_id, b.incident_date, b.category, b.severity, b.description, b.sanction || null, b.parent_notified ? 1 : 0, req.user!.id);
    logAudit(req.user!.id, 'CREATE_DISCIPLINE', 'disciplinary_actions', id);
    res.status(201).json({ id });
  });

  // --- FINANCE ---
  router.get('/finance/summary', requireAuth, requirePerm('finance.view'), (req, res) => {
    const yearId = (req.query.yearId as string) || (sqlite.prepare("SELECT id FROM academic_years WHERE status = 'active' LIMIT 1").get() as { id: string })?.id;
    const feeTypes = sqlite.prepare('SELECT * FROM fee_types ORDER BY name').all();
    const feesRaw = sqlite
      .prepare(`
        SELECT sf.*, s.first_name || ' ' || s.last_name as student_name, s.matricule, ft.name as fee_type_name,
               COALESCE((SELECT SUM(pa.allocated_amount) FROM payment_allocations pa JOIN payments p ON p.id = pa.payment_id WHERE pa.student_fee_id = sf.id AND p.status = 'confirmed'), 0) as paid_amount
        FROM student_fees sf
        JOIN students s ON s.id = sf.student_id
        JOIN fee_types ft ON ft.id = sf.fee_type_id
        WHERE sf.academic_year_id = ?
        ORDER BY sf.due_date ASC
      `)
      .all(yearId) as Array<Record<string, unknown>>;

    const fees = feesRaw.map((f) => {
      const calc = computeFeeBalance(Number(f.gross_amount), Number(f.discount_amount), Number(f.paid_amount));
      return {
        ...f,
        paid_amount: calc.paid,
        remaining_amount: calc.remaining,
        status: calc.status,
      };
    });

    const payments = sqlite
      .prepare(`
        SELECT p.*, s.first_name || ' ' || s.last_name as student_name, s.matricule, r.receipt_number
        FROM payments p
        JOIN students s ON s.id = p.student_id
        LEFT JOIN receipts r ON r.payment_id = p.id
        WHERE p.academic_year_id = ?
        ORDER BY p.paid_at DESC
      `)
      .all(yearId);

    const expenses = sqlite
      .prepare('SELECT * FROM expenses WHERE academic_year_id = ? ORDER BY expense_date DESC')
      .all(yearId);

    const cashSessions = sqlite
      .prepare(`
        SELECT cs.*, pr.full_name as cashier_name
        FROM cash_sessions cs
        JOIN profiles pr ON pr.id = cs.cashier_id
        ORDER BY cs.opened_at DESC
      `)
      .all();

    res.json({ feeTypes, fees, payments, expenses, cashSessions });
  });

  router.post('/finance/student-fees', requireAuth, requirePerm('finance.manage'), (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const id = uid();
    sqlite
      .prepare("INSERT INTO student_fees (id, academic_year_id, student_id, fee_type_id, label, gross_amount, discount_amount, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')")
      .run(id, b.academic_year_id, b.student_id, b.fee_type_id, b.label, Number(b.gross_amount), Number(b.discount_amount || 0), b.due_date);
    logAudit(req.user!.id, 'CREATE_STUDENT_FEE', 'student_fees', id);
    res.status(201).json({ id });
  });

  router.post('/finance/payments', requireAuth, requirePerm('finance.collect'), (req: AuthedRequest, res) => {
    const { academic_year_id, student_id, student_fee_id, amount, payment_method, external_reference, idempotency_key } = req.body ?? {};
    const amt = Number(amount);
    if (!academic_year_id || !student_id || !student_fee_id || !(amt > 0)) {
      res.status(400).json({ error: 'Données de paiement invalides.' });
      return;
    }

    if (idempotency_key) {
      const dup = sqlite.prepare('SELECT id FROM payments WHERE idempotency_key = ?').get(idempotency_key) as { id: string } | undefined;
      if (dup) {
        res.status(409).json({ error: 'Double encaissement bloqué : transaction déjà enregistrée.' });
        return;
      }
    }

    const fee = sqlite.prepare('SELECT gross_amount, discount_amount FROM student_fees WHERE id = ?').get(student_fee_id) as
      | { gross_amount: number; discount_amount: number }
      | undefined;
    if (!fee) {
      res.status(404).json({ error: 'Ligne de frais introuvable.' });
      return;
    }

    const paidRow = sqlite
      .prepare("SELECT COALESCE(SUM(pa.allocated_amount), 0) as paid FROM payment_allocations pa JOIN payments p ON p.id = pa.payment_id WHERE pa.student_fee_id = ? AND p.status = 'confirmed'")
      .get(student_fee_id) as { paid: number };

    const bal = computeFeeBalance(fee.gross_amount, fee.discount_amount, paidRow.paid);
    if (amt > bal.remaining) {
      res.status(400).json({ error: `Le montant (${amt}) dépasse le solde restant (${bal.remaining}).` });
      return;
    }

    const openSession = sqlite
      .prepare("SELECT id FROM cash_sessions WHERE cashier_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1")
      .get(req.user!.id) as { id: string } | undefined;

    const paymentId = uid();
    const receiptNumber = `REC-${new Date().getFullYear()}-${paymentId.slice(0, 6).toUpperCase()}`;

    sqlite.exec('BEGIN');
    try {
      sqlite
        .prepare("INSERT INTO payments (id, academic_year_id, student_id, cash_session_id, amount, payment_method, external_reference, idempotency_key, status, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)")
        .run(paymentId, academic_year_id, student_id, openSession?.id || null, amt, payment_method, external_reference || null, idempotency_key || uid(), req.user!.id);
      sqlite
        .prepare('INSERT INTO payment_allocations (id, payment_id, student_fee_id, allocated_amount) VALUES (?, ?, ?, ?)')
        .run(uid(), paymentId, student_fee_id, amt);
      sqlite
        .prepare('INSERT INTO receipts (id, payment_id, receipt_number) VALUES (?, ?, ?)')
        .run(uid(), paymentId, receiptNumber);

      const newBal = computeFeeBalance(fee.gross_amount, fee.discount_amount, paidRow.paid + amt);
      sqlite.prepare('UPDATE student_fees SET status = ? WHERE id = ?').run(newBal.status, student_fee_id);
      logAudit(req.user!.id, 'RECORD_PAYMENT', 'payments', paymentId, { amt, receiptNumber, payment_method });
      sqlite.exec('COMMIT');
      res.status(201).json({ id: paymentId, receipt_number: receiptNumber });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/finance/payments/:id/cancel', requireAuth, requirePerm('finance.manage'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { reason } = req.body ?? {};
    if (!reason || String(reason).trim().length < 3) {
      res.status(400).json({ error: 'Un motif d’annulation traçable est obligatoire.' });
      return;
    }
    sqlite.exec('BEGIN');
    try {
      sqlite
        .prepare("UPDATE payments SET status = 'cancelled', cancelled_reason = ? WHERE id = ? AND status = 'confirmed'")
        .run(String(reason).trim(), id);
      const allocs = sqlite.prepare('SELECT student_fee_id FROM payment_allocations WHERE payment_id = ?').all(id) as { student_fee_id: string }[];
      for (const a of allocs) {
        const fee = sqlite.prepare('SELECT gross_amount, discount_amount FROM student_fees WHERE id = ?').get(a.student_fee_id) as { gross_amount: number; discount_amount: number };
        const paidRow = sqlite
          .prepare("SELECT COALESCE(SUM(pa.allocated_amount), 0) as paid FROM payment_allocations pa JOIN payments p ON p.id = pa.payment_id WHERE pa.student_fee_id = ? AND p.status = 'confirmed'")
          .get(a.student_fee_id) as { paid: number };
        const bal = computeFeeBalance(fee.gross_amount, fee.discount_amount, paidRow.paid);
        sqlite.prepare('UPDATE student_fees SET status = ? WHERE id = ?').run(bal.status, a.student_fee_id);
      }
      logAudit(req.user!.id, 'CANCEL_PAYMENT', 'payments', id, { reason });
      sqlite.exec('COMMIT');
      res.json({ ok: true });
    } catch (err) {
      sqlite.exec('ROLLBACK');
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/finance/cash-sessions', requireAuth, requirePerm('finance.collect'), (req: AuthedRequest, res) => {
    const { opening_balance, notes } = req.body ?? {};
    const id = uid();
    sqlite
      .prepare("INSERT INTO cash_sessions (id, cashier_id, opening_balance, status, notes) VALUES (?, ?, ?, 'open', ?)")
      .run(id, req.user!.id, Number(opening_balance || 0), notes || null);
    res.status(201).json({ id });
  });

  router.post('/finance/cash-sessions/:id/close', requireAuth, requirePerm('finance.collect'), (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { closing_balance, notes } = req.body ?? {};
    sqlite
      .prepare("UPDATE cash_sessions SET status = 'closed', closed_at = datetime('now'), closing_balance = ?, notes = COALESCE(?, notes) WHERE id = ?")
      .run(Number(closing_balance || 0), notes || null, id);
    logAudit(req.user!.id, 'CLOSE_CASH_SESSION', 'cash_sessions', id, { closing_balance });
    res.json({ ok: true });
  });

  router.post('/finance/expenses', requireAuth, requirePerm('finance.manage'), (req: AuthedRequest, res) => {
    const { academic_year_id, category, description, amount, expense_date, payment_method } = req.body ?? {};
    const id = uid();
    sqlite
      .prepare('INSERT INTO expenses (id, academic_year_id, category, description, amount, expense_date, payment_method, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, academic_year_id, category, description, Number(amount), expense_date, payment_method || 'virement', req.user!.id);
    logAudit(req.user!.id, 'CREATE_EXPENSE', 'expenses', id, { amount, category });
    res.status(201).json({ id });
  });

  // --- CAMPUS MODULES ---
  router.get('/campus/library', requireAuth, (_req, res) => {
    const books = sqlite
      .prepare(`
        SELECT b.*, COUNT(bc.id) as total_copies,
               SUM(CASE WHEN bc.status = 'available' THEN 1 ELSE 0 END) as available_copies
        FROM library_books b
        LEFT JOIN book_copies bc ON bc.book_id = b.id
        GROUP BY b.id
      `)
      .all();
    const copies = sqlite
      .prepare('SELECT bc.*, lb.title FROM book_copies bc JOIN library_books lb ON lb.id = bc.book_id')
      .all();
    const loans = sqlite
      .prepare(`
        SELECT bl.*, bc.barcode, lb.title as book_title, s.first_name || ' ' || s.last_name as student_name
        FROM book_loans bl
        JOIN book_copies bc ON bc.id = bl.copy_id
        JOIN library_books lb ON lb.id = bc.book_id
        JOIN students s ON s.id = bl.student_id
        ORDER BY bl.loaned_at DESC
      `)
      .all();
    res.json({ books, copies, loans });
  });

  router.post('/campus/library/books', requireAuth, requirePerm('library.manage'), (req, res) => {
    const { title, author, category, isbn, barcode } = req.body ?? {};
    const bId = uid();
    sqlite.exec('BEGIN');
    sqlite.prepare('INSERT INTO library_books (id, isbn, title, author, category) VALUES (?, ?, ?, ?, ?)').run(bId, isbn || null, title, author, category || 'Général');
    sqlite.prepare("INSERT INTO book_copies (id, book_id, barcode, condition, status) VALUES (?, ?, ?, 'Neuf', 'available')").run(uid(), bId, barcode || `BIB-${bId.slice(0, 6).toUpperCase()}`);
    sqlite.exec('COMMIT');
    res.status(201).json({ id: bId });
  });

  router.post('/campus/library/loans', requireAuth, requirePerm('library.manage'), (req, res) => {
    const { copy_id, student_id, due_date } = req.body ?? {};
    const id = uid();
    sqlite.exec('BEGIN');
    sqlite.prepare("INSERT INTO book_loans (id, copy_id, student_id, due_date, status) VALUES (?, ?, ?, ?, 'active')").run(id, copy_id, student_id, due_date);
    sqlite.prepare("UPDATE book_copies SET status = 'loaned' WHERE id = ?").run(copy_id);
    sqlite.exec('COMMIT');
    res.status(201).json({ id });
  });

  router.post('/campus/library/loans/:id/return', requireAuth, requirePerm('library.manage'), (req, res) => {
    const loan = sqlite.prepare('SELECT copy_id FROM book_loans WHERE id = ?').get(req.params.id) as { copy_id: string } | undefined;
    if (!loan) {
      res.status(404).json({ error: 'Emprunt introuvable.' });
      return;
    }
    sqlite.exec('BEGIN');
    sqlite.prepare("UPDATE book_loans SET status = 'returned', returned_at = date('now') WHERE id = ?").run(req.params.id);
    sqlite.prepare("UPDATE book_copies SET status = 'available' WHERE id = ?").run(loan.copy_id);
    sqlite.exec('COMMIT');
    res.json({ ok: true });
  });

  router.get('/campus/transport', requireAuth, (_req, res) => {
    const vehicles = sqlite.prepare('SELECT * FROM vehicles').all();
    const routes = sqlite
      .prepare('SELECT tr.*, v.plate_number, v.driver_name FROM transport_routes tr LEFT JOIN vehicles v ON v.id = tr.vehicle_id')
      .all();
    const assignments = sqlite
      .prepare(`
        SELECT ta.*, s.first_name || ' ' || s.last_name as student_name, s.matricule, tr.name as route_name
        FROM transport_assignments ta
        JOIN students s ON s.id = ta.student_id
        JOIN transport_routes tr ON tr.id = ta.route_id
      `)
      .all();
    res.json({ vehicles, routes, assignments });
  });

  router.post('/campus/transport/assignments', requireAuth, requirePerm('transport.manage'), (req, res) => {
    const { student_id, route_id, stop_name } = req.body ?? {};
    const id = uid();
    sqlite
      .prepare("INSERT OR REPLACE INTO transport_assignments (id, student_id, route_id, stop_name, status) VALUES (?, ?, ?, ?, 'active')")
      .run(id, student_id, route_id, stop_name);
    res.status(201).json({ id });
  });

  router.post('/campus/transport/vehicles', requireAuth, requirePerm('transport.manage'), (req, res) => {
    const { plate_number, model, capacity, driver_name, driver_phone } = req.body ?? {};
    const id = uid();
    try {
      sqlite
        .prepare('INSERT INTO vehicles (id, plate_number, model, capacity, driver_name, driver_phone) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, String(plate_number).toUpperCase(), model, Number(capacity || 30), driver_name, driver_phone || null);
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/campus/transport/routes', requireAuth, requirePerm('transport.manage'), (req, res) => {
    const { name, vehicle_id, monthly_fee } = req.body ?? {};
    const id = uid();
    try {
      sqlite
        .prepare("INSERT INTO transport_routes (id, name, vehicle_id, stops_json, monthly_fee) VALUES (?, ?, ?, '[]', ?)")
        .run(id, name, vehicle_id || null, Number(monthly_fee || 0));
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/campus/canteen', requireAuth, (_req, res) => {
    const menus = sqlite.prepare('SELECT * FROM canteen_menus ORDER BY menu_date DESC').all();
    const subscriptions = sqlite
      .prepare(`
        SELECT ms.*, s.first_name || ' ' || s.last_name as student_name, s.matricule
        FROM meal_subscriptions ms
        JOIN students s ON s.id = ms.student_id
      `)
      .all();
    res.json({ menus, subscriptions });
  });

  router.post('/campus/canteen/menus', requireAuth, requirePerm('canteen.manage'), (req, res) => {
    const { menu_date, meal_name, description, allergens } = req.body ?? {};
    const id = uid();
    sqlite
      .prepare('INSERT INTO canteen_menus (id, menu_date, meal_name, description, allergens) VALUES (?, ?, ?, ?, ?)')
      .run(id, menu_date, meal_name, description || null, allergens || null);
    res.status(201).json({ id });
  });

  router.post('/campus/canteen/subscriptions', requireAuth, requirePerm('canteen.manage'), (req, res) => {
    const { student_id, academic_year_id, plan_type, monthly_fee } = req.body ?? {};
    const activeYr =
      academic_year_id ||
      (sqlite.prepare("SELECT id FROM academic_years WHERE status = 'active' LIMIT 1").get() as { id: string } | undefined)?.id ||
      '';
    const id = uid();
    sqlite
      .prepare(`
        INSERT INTO meal_subscriptions (id, student_id, academic_year_id, plan_type, monthly_fee, status)
        VALUES (?, ?, ?, ?, ?, 'active')
        ON CONFLICT(student_id, academic_year_id) DO UPDATE SET plan_type = excluded.plan_type, monthly_fee = excluded.monthly_fee, status = 'active'
      `)
      .run(id, student_id, activeYr, plan_type || 'Mensuel', Number(monthly_fee || 0));
    res.status(201).json({ id });
  });

  // Strict Medical Confidentiality: only admin, director, medical_staff
  router.get('/campus/medical', requireAuth, requirePerm('medical.view'), (_req, res) => {
    const visits = sqlite
      .prepare(`
        SELECT mv.*, s.first_name || ' ' || s.last_name as student_name, s.matricule
        FROM medical_visits mv
        JOIN students s ON s.id = mv.student_id
        ORDER BY mv.visit_date DESC
      `)
      .all();
    res.json(visits);
  });

  router.post('/campus/medical', requireAuth, requirePerm('medical.view'), (req: AuthedRequest, res) => {
    const { student_id, symptoms, diagnosis_notes, treatment_given, parent_contacted } = req.body ?? {};
    const id = uid();
    sqlite
      .prepare('INSERT INTO medical_visits (id, student_id, symptoms, diagnosis_notes, treatment_given, parent_contacted, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, student_id, symptoms, diagnosis_notes || null, treatment_given || null, parent_contacted ? 1 : 0, req.user!.id);
    logAudit(req.user!.id, 'CREATE_MEDICAL_VISIT', 'medical_visits', id);
    res.status(201).json({ id });
  });

  router.get('/campus/inventory', requireAuth, (_req, res) => {
    const items = sqlite.prepare('SELECT * FROM inventory_items ORDER BY name').all();
    const movements = sqlite
      .prepare(`
        SELECT sm.*, ii.name as item_name, ii.sku
        FROM stock_movements sm
        JOIN inventory_items ii ON ii.id = sm.item_id
        ORDER BY sm.created_at DESC
        LIMIT 30
      `)
      .all();
    res.json({ items, movements });
  });

  router.post('/campus/inventory/items', requireAuth, requirePerm('inventory.manage'), (req, res) => {
    const { sku, name, category, quantity, min_threshold, unit, location } = req.body ?? {};
    const id = uid();
    try {
      sqlite
        .prepare('INSERT INTO inventory_items (id, sku, name, category, quantity, min_threshold, unit, location) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, String(sku).toUpperCase(), name, category || 'Général', Number(quantity || 0), Number(min_threshold || 5), unit || 'unité', location || null);
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/campus/inventory/movements', requireAuth, requirePerm('inventory.manage'), (req: AuthedRequest, res) => {
    const { item_id, movement_type, quantity, reason } = req.body ?? {};
    const qty = Number(quantity);
    if (!(qty > 0)) {
      res.status(400).json({ error: 'Quantité invalide.' });
      return;
    }
    const item = sqlite.prepare('SELECT quantity FROM inventory_items WHERE id = ?').get(item_id) as { quantity: number } | undefined;
    if (!item) {
      res.status(404).json({ error: 'Article introuvable.' });
      return;
    }
    const nextQty = movement_type === 'out' ? item.quantity - qty : item.quantity + qty;
    if (nextQty < 0) {
      res.status(400).json({ error: 'Stock insuffisant pour cette sortie.' });
      return;
    }
    sqlite.exec('BEGIN');
    sqlite.prepare('UPDATE inventory_items SET quantity = ? WHERE id = ?').run(nextQty, item_id);
    sqlite
      .prepare('INSERT INTO stock_movements (id, item_id, movement_type, quantity, reason, recorded_by) VALUES (?, ?, ?, ?, ?, ?)')
      .run(uid(), item_id, movement_type, qty, reason, req.user!.id);
    sqlite.exec('COMMIT');
    res.status(201).json({ quantity: nextQty });
  });

  // --- COMMUNICATION, MESSAGES, AUDIT & BACKUP ---
  router.get('/announcements', requireAuth, (_req, res) => {
    res.json(sqlite.prepare('SELECT * FROM announcements ORDER BY created_at DESC').all());
  });

  router.post('/announcements', requireAuth, requirePerm('communication.manage'), (req: AuthedRequest, res) => {
    const { title, body, audience, category, event_date } = req.body ?? {};
    const id = uid();
    sqlite
      .prepare('INSERT INTO announcements (id, title, body, audience, category, event_date, published_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, title, body, audience || 'all', category || 'Annonce', event_date || null, req.user!.id);
    res.status(201).json({ id });
  });

  router.delete('/announcements/:id', requireAuth, requirePerm('communication.manage'), (req, res) => {
    sqlite.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.get('/messages/recipients', requireAuth, (req: AuthedRequest, res) => {
    const rows = sqlite
      .prepare('SELECT id, full_name, email FROM profiles WHERE is_active = 1 AND id != ? ORDER BY full_name')
      .all(req.user!.id);
    res.json(rows);
  });

  router.get('/messages', requireAuth, (req: AuthedRequest, res) => {
    const rows = sqlite
      .prepare(`
        SELECT m.*, s.full_name as sender_name, s.email as sender_email,
               r.full_name as recipient_name, r.email as recipient_email
        FROM messages m
        JOIN profiles s ON s.id = m.sender_id
        JOIN profiles r ON r.id = m.recipient_id
        WHERE m.sender_id = ? OR m.recipient_id = ?
        ORDER BY m.created_at DESC
      `)
      .all(req.user!.id, req.user!.id) as Array<Record<string, unknown>>;
    res.json(rows.map((m) => ({ ...m, is_read: Boolean(m.is_read) })));
  });

  router.post('/messages', requireAuth, (req: AuthedRequest, res) => {
    const { recipient_id, subject, body } = req.body ?? {};
    if (!recipient_id || !subject || !body) {
      res.status(400).json({ error: 'Destinataire, objet et message requis.' });
      return;
    }
    const id = uid();
    sqlite
      .prepare('INSERT INTO messages (id, sender_id, recipient_id, subject, body) VALUES (?, ?, ?, ?, ?)')
      .run(id, req.user!.id, String(recipient_id), String(subject), String(body));
    res.status(201).json({ id });
  });

  router.patch('/messages/:id/read', requireAuth, (req: AuthedRequest, res) => {
    sqlite
      .prepare('UPDATE messages SET is_read = 1 WHERE id = ? AND recipient_id = ?')
      .run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  router.get('/audit-logs', requireAuth, requirePerm('settings.manage'), (_req, res) => {
    const rows = sqlite
      .prepare(`
        SELECT al.*, pr.full_name as actor_name, pr.email as actor_email
        FROM audit_logs al
        LEFT JOIN profiles pr ON pr.id = al.actor_id
        ORDER BY al.created_at DESC
        LIMIT 100
      `)
      .all();
    res.json(rows);
  });

  router.get('/backup/export', requireAuth, requirePerm('settings.manage'), (_req, res) => {
    const tables = [
      'school_settings', 'academic_years', 'terms', 'cycles', 'levels', 'rooms', 'classes',
      'subjects', 'students', 'guardians', 'student_guardians', 'enrollments', 'evaluations',
      'grades', 'report_cards', 'attendance_records', 'student_fees', 'payments', 'expenses',
    ];
    const snapshot: Record<string, unknown[]> = {};
    for (const t of tables) {
      snapshot[t] = sqlite.prepare(`SELECT * FROM ${t}`).all();
    }
    res.json({ exportedAt: new Date().toISOString(), snapshot });
  });

  // --- PORTAL PARENT & ÉLÈVE ---
  router.get('/portal/parent', requireAuth, (req: AuthedRequest, res) => {
    let guardianId = req.user!.guardianId;
    if (!guardianId && hasAnyRole(req.user!.roles, ['admin', 'director']) && req.query.guardianId) {
      guardianId = String(req.query.guardianId);
    }
    if (!guardianId) {
      res.json({ children: [], announcements: sqlite.prepare("SELECT * FROM announcements WHERE audience IN ('all', 'parents') ORDER BY created_at DESC").all() });
      return;
    }

    const children = sqlite
      .prepare(`
        SELECT s.*, e.class_id, cl.name as class_name, lv.name as level_name
        FROM student_guardians sg
        JOIN students s ON s.id = sg.student_id
        LEFT JOIN enrollments e ON e.student_id = s.id AND e.status = 'active'
        LEFT JOIN classes cl ON cl.id = e.class_id
        LEFT JOIN levels lv ON lv.id = cl.level_id
        WHERE sg.guardian_id = ?
      `)
      .all(guardianId) as Array<{ id: string; class_id: string | null; [k: string]: unknown }>;

    const enrichedChildren = children.map((ch) => {
      const grades = sqlite
        .prepare(`
          SELECT g.score, g.is_absent, g.appreciation, ev.title, ev.max_score, ev.eval_date, s.name as subject_name
          FROM grades g
          JOIN evaluations ev ON ev.id = g.evaluation_id
          JOIN subjects s ON s.id = ev.subject_id
          WHERE g.student_id = ? AND g.status = 'published'
          ORDER BY ev.eval_date DESC
        `)
        .all(ch.id);

      const reportCards = sqlite
        .prepare(`
          SELECT rc.*, t.name as term_name
          FROM report_cards rc
          JOIN terms t ON t.id = rc.term_id
          WHERE rc.student_id = ? AND rc.is_published = 1
        `)
        .all(ch.id)
        .map((r: Record<string, unknown>) => ({
          ...r,
          details_json: typeof r.details_json === 'string' ? JSON.parse(r.details_json) : r.details_json,
        }));

      const attendance = sqlite
        .prepare(`
          SELECT ar.*, aj.approval_status as justification_status, aj.reason as justification_reason
          FROM attendance_records ar
          LEFT JOIN absence_justifications aj ON aj.attendance_id = ar.id
          WHERE ar.student_id = ?
          ORDER BY ar.attendance_date DESC
          LIMIT 15
        `)
        .all(ch.id);

      const timetable = ch.class_id
        ? sqlite
            .prepare(`
              SELECT ts.*, s.name as subject_name, st.full_name as teacher_name, r.name as room_name
              FROM timetable_slots ts
              JOIN timetables tt ON tt.id = ts.timetable_id
              JOIN subjects s ON s.id = ts.subject_id
              JOIN staff st ON st.id = ts.teacher_staff_id
              JOIN rooms r ON r.id = ts.room_id
              WHERE tt.class_id = ?
              ORDER BY ts.day_of_week, ts.start_time
            `)
            .all(ch.class_id)
        : [];

      const fees = sqlite
        .prepare(`
          SELECT sf.*,
            COALESCE((SELECT SUM(pa.allocated_amount) FROM payment_allocations pa JOIN payments p ON p.id = pa.payment_id WHERE pa.student_fee_id = sf.id AND p.status = 'confirmed'), 0) as paid_amount
          FROM student_fees sf
          WHERE sf.student_id = ?
        `)
        .all(ch.id);

      return { ...ch, grades, reportCards, attendance, timetable, fees };
    });

    const announcements = sqlite
      .prepare("SELECT * FROM announcements WHERE audience IN ('all', 'parents') ORDER BY created_at DESC")
      .all();

    res.json({ children: enrichedChildren, announcements });
  });

  router.post('/portal/parent/justify', requireAuth, (req: AuthedRequest, res) => {
    const guardianId = req.user!.guardianId;
    const { attendance_id, reason } = req.body ?? {};
    if (!guardianId || !attendance_id || !reason || String(reason).trim().length < 3) {
      res.status(400).json({ error: 'Justificatif ou dossier parent invalide.' });
      return;
    }
    const owned = sqlite
      .prepare(`
        SELECT ar.id
        FROM attendance_records ar
        JOIN student_guardians sg ON sg.student_id = ar.student_id
        WHERE ar.id = ? AND sg.guardian_id = ?
      `)
      .get(String(attendance_id), guardianId) as { id: string } | undefined;
    if (!owned) {
      res.status(403).json({ error: 'Accès refusé à cette absence.' });
      return;
    }
    const jId = uid();
    sqlite
      .prepare("INSERT INTO absence_justifications (id, attendance_id, reason, approval_status) VALUES (?, ?, ?, 'pending')")
      .run(jId, String(attendance_id), String(reason).trim());
    logAudit(req.user!.id, 'PARENT_SUBMIT_JUSTIFICATION', 'absence_justifications', jId, { attendance_id });
    res.status(201).json({ id: jId });
  });

  router.get('/portal/student', requireAuth, (req: AuthedRequest, res) => {
    let studentId = req.user!.studentId;
    if (!studentId && hasAnyRole(req.user!.roles, ['admin', 'director']) && req.query.studentId) {
      studentId = String(req.query.studentId);
    }
    if (!studentId) {
      res.json({ student: null, announcements: [] });
      return;
    }
    const student = sqlite
      .prepare(`
        SELECT s.*, e.class_id, cl.name as class_name
        FROM students s
        LEFT JOIN enrollments e ON e.student_id = s.id AND e.status = 'active'
        LEFT JOIN classes cl ON cl.id = e.class_id
        WHERE s.id = ?
      `)
      .get(studentId) as { id: string; class_id: string | null } | undefined;

    if (!student) {
      res.status(404).json({ error: 'Dossier élève introuvable.' });
      return;
    }

    const grades = sqlite
      .prepare(`
        SELECT g.score, g.is_absent, g.appreciation, ev.title, ev.max_score, ev.eval_date, s.name as subject_name
        FROM grades g
        JOIN evaluations ev ON ev.id = g.evaluation_id
        JOIN subjects s ON s.id = ev.subject_id
        WHERE g.student_id = ? AND g.status = 'published'
        ORDER BY ev.eval_date DESC
      `)
      .all(studentId);

    const reportCards = sqlite
      .prepare('SELECT rc.*, t.name as term_name FROM report_cards rc JOIN terms t ON t.id = rc.term_id WHERE rc.student_id = ? AND rc.is_published = 1')
      .all(studentId)
      .map((r: Record<string, unknown>) => ({
        ...r,
        details_json: typeof r.details_json === 'string' ? JSON.parse(r.details_json) : r.details_json,
      }));

    const attendance = sqlite
      .prepare('SELECT * FROM attendance_records WHERE student_id = ? ORDER BY attendance_date DESC LIMIT 20')
      .all(studentId);

    const timetable = student.class_id
      ? sqlite
          .prepare(`
            SELECT ts.*, s.name as subject_name, st.full_name as teacher_name, r.name as room_name
            FROM timetable_slots ts
            JOIN timetables tt ON tt.id = ts.timetable_id
            JOIN subjects s ON s.id = ts.subject_id
            JOIN staff st ON st.id = ts.teacher_staff_id
            JOIN rooms r ON r.id = ts.room_id
            WHERE tt.class_id = ?
            ORDER BY ts.day_of_week, ts.start_time
          `)
          .all(student.class_id)
      : [];

    const announcements = sqlite
      .prepare("SELECT * FROM announcements WHERE audience IN ('all', 'students') ORDER BY created_at DESC")
      .all();

    res.json({ student, grades, reportCards, attendance, timetable, announcements });
  });

  // --- OFFLINE SYNC BATCH ---
  router.post('/sync/batch', requireAuth, (req: AuthedRequest, res) => {
    const { operations } = req.body ?? {};
    if (!Array.isArray(operations)) {
      res.status(400).json({ error: 'Opérations invalides.' });
      return;
    }

    const results: Array<{ opId: string; status: 'synced' | 'conflict' | 'error'; message?: string }> = [];
    for (const op of operations as Array<{ opId: string; type: string; payload: Record<string, unknown> }>) {
      try {
        if (op.type === 'attendance') {
          if (!hasPermission(req.user!.roles, 'attendance.record')) {
            results.push({ opId: op.opId, status: 'error', message: 'Permission refusée.' });
            continue;
          }
          const p = op.payload;
          sqlite
            .prepare(`
              INSERT INTO attendance_records (id, academic_year_id, student_id, class_id, attendance_date, period_label, status, minutes_late, recorded_by, notes, client_op_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(client_op_id) DO NOTHING
            `)
            .run(
              uid(),
              String(p.academic_year_id ?? ''),
              String(p.student_id ?? ''),
              String(p.class_id ?? ''),
              String(p.attendance_date ?? ''),
              String(p.period_label || 'Journée'),
              String(p.status ?? 'present'),
              Number(p.minutes_late || 0),
              req.user!.id,
              p.notes ? String(p.notes) : null,
              op.opId
            );
          results.push({ opId: op.opId, status: 'synced' });
        } else if (op.type === 'draft_grade') {
          if (!hasPermission(req.user!.roles, 'grades.entry')) {
            results.push({ opId: op.opId, status: 'error', message: 'Permission refusée.' });
            continue;
          }
          const p = op.payload;
          const evId = String(p.evaluation_id ?? '');
          const ev = sqlite.prepare('SELECT status FROM evaluations WHERE id = ?').get(evId) as { status: string } | undefined;
          if (!ev || ev.status === 'published') {
            results.push({ opId: op.opId, status: 'conflict', message: 'Évaluation déjà publiée ou introuvable.' });
            continue;
          }
          const isAbsent = Boolean(p.is_absent);
          const numericScore =
            !isAbsent && p.score !== null && p.score !== undefined && p.score !== '' ? Number(p.score) : null;
          sqlite
            .prepare(`
              INSERT INTO grades (id, evaluation_id, student_id, score, is_absent, appreciation, status, updated_by, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, datetime('now'))
              ON CONFLICT(evaluation_id, student_id) DO UPDATE SET
                score = excluded.score, is_absent = excluded.is_absent, appreciation = excluded.appreciation, updated_by = excluded.updated_by, updated_at = datetime('now')
            `)
            .run(
              uid(),
              evId,
              String(p.student_id ?? ''),
              numericScore,
              isAbsent ? 1 : 0,
              p.appreciation ? String(p.appreciation) : null,
              req.user!.id
            );
          results.push({ opId: op.opId, status: 'synced' });
        } else {
          results.push({ opId: op.opId, status: 'error', message: 'Type non supporté hors ligne.' });
        }
      } catch (err) {
        results.push({ opId: op.opId, status: 'error', message: (err as Error).message });
      }
    }

    res.json({ results });
  });

  return router;
}
