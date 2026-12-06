import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { initSchemaAndSeed, sqlite, hashPassword, uid } from '../../server/db';
import { createApiRouter } from '../../server/routes';

describe('EDUGEST — Tests d’intégration API & Sécurité RBAC', () => {
  let server: http.Server;
  let baseUrl = '';

  const runTag = `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const adminId = uid();
  const teacherProfileId = uid();
  const teacherStaffId = uid();
  const parentProfileId = uid();
  const guardianId = uid();
  const unlinkedStudentId = uid();

  let adminToken = '';
  let teacherToken = '';
  let parentToken = '';

  let activeYearId = '';
  let termId = '';
  let classIdA = '';
  let classIdB = '';
  let subjectId = '';
  let roomId = '';
  let levelId = '';

  const createdStudentIds: string[] = [];
  const createdYearIds: string[] = [];
  const createdEvalIds: string[] = [];
  const createdSlotIds: string[] = [];
  const createdAttendanceIds: string[] = [];
  const createdMessageIds: string[] = [];

  async function api<T = Record<string, unknown>>(
    path: string,
    opts: { method?: string; token?: string; body?: unknown } = {}
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    const data = (text ? JSON.parse(text) : {}) as T;
    return { status: res.status, data };
  }

  beforeAll(async () => {
    initSchemaAndSeed();

    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter());
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    activeYearId = (sqlite.prepare("SELECT id FROM academic_years WHERE status = 'active' LIMIT 1").get() as { id: string }).id;
    termId = (sqlite.prepare('SELECT id FROM terms WHERE academic_year_id = ? LIMIT 1').get(activeYearId) as { id: string }).id;
    const classes = sqlite.prepare('SELECT id, level_id FROM classes WHERE academic_year_id = ? LIMIT 2').all(activeYearId) as Array<{ id: string; level_id: string }>;
    classIdA = classes[0].id;
    classIdB = classes[1].id;
    levelId = classes[0].level_id;
    subjectId = (sqlite.prepare('SELECT id FROM subjects LIMIT 1').get() as { id: string }).id;
    roomId = (sqlite.prepare('SELECT id FROM rooms LIMIT 1').get() as { id: string }).id;

    const pw = 'TestPass2026!';
    const pwHash = hashPassword(pw);

    sqlite.prepare('INSERT INTO profiles (id, email, full_name, password_hash, is_active) VALUES (?, ?, ?, ?, 1)').run(
      adminId, `${runTag}_admin@edugest.test`, 'Test Admin', pwHash
    );
    sqlite.prepare("INSERT INTO user_roles (id, user_id, role_id) SELECT ?, ?, id FROM roles WHERE code = 'admin'").run(uid(), adminId);

    sqlite.prepare('INSERT INTO profiles (id, email, full_name, password_hash, is_active) VALUES (?, ?, ?, ?, 1)').run(
      teacherProfileId, `${runTag}_teacher@edugest.test`, 'Test Teacher', pwHash
    );
    sqlite.prepare("INSERT INTO user_roles (id, user_id, role_id) SELECT ?, ?, id FROM roles WHERE code = 'teacher'").run(uid(), teacherProfileId);
    sqlite.prepare("INSERT INTO staff (id, profile_id, employee_code, full_name, staff_type, function_title, contract_type, hire_date, base_salary, status) VALUES (?, ?, ?, ?, 'teacher', 'Prof Test', 'CDI', '2025-09-01', 350000, 'active')").run(
      teacherStaffId, teacherProfileId, `EMP-${runTag}`, 'Test Teacher'
    );

    sqlite.prepare('INSERT INTO profiles (id, email, full_name, password_hash, is_active) VALUES (?, ?, ?, ?, 1)').run(
      parentProfileId, `${runTag}_parent@edugest.test`, 'Test Parent', pwHash
    );
    sqlite.prepare("INSERT INTO user_roles (id, user_id, role_id) SELECT ?, ?, id FROM roles WHERE code = 'parent'").run(uid(), parentProfileId);
    sqlite.prepare("INSERT INTO guardians (id, profile_id, full_name, relationship, phone) VALUES (?, ?, 'Test Parent', 'Père', '+221770000000')").run(
      guardianId, parentProfileId
    );

    sqlite.prepare("INSERT INTO students (id, matricule, first_name, last_name, date_of_birth, gender, status) VALUES (?, ?, 'Unlinked', 'Student', '2012-01-01', 'M', 'active')").run(
      unlinkedStudentId, `MAT-UNL-${runTag}`
    );
    createdStudentIds.push(unlinkedStudentId);

    const loginAdmin = await api<{ token: string }>('/api/auth/login', { method: 'POST', body: { email: `${runTag}_admin@edugest.test`, password: pw } });
    const loginTeacher = await api<{ token: string }>('/api/auth/login', { method: 'POST', body: { email: `${runTag}_teacher@edugest.test`, password: pw } });
    const loginParent = await api<{ token: string }>('/api/auth/login', { method: 'POST', body: { email: `${runTag}_parent@edugest.test`, password: pw } });

    adminToken = loginAdmin.data.token;
    teacherToken = loginTeacher.data.token;
    parentToken = loginParent.data.token;
  });

  afterAll(async () => {
    for (const mId of createdMessageIds) {
      sqlite.prepare('DELETE FROM messages WHERE id = ?').run(mId);
    }
    for (const aId of createdAttendanceIds) {
      sqlite.prepare('DELETE FROM absence_justifications WHERE attendance_id = ?').run(aId);
      sqlite.prepare('DELETE FROM attendance_records WHERE id = ?').run(aId);
    }
    for (const sId of createdSlotIds) {
      sqlite.prepare('DELETE FROM timetable_slots WHERE id = ?').run(sId);
    }
    for (const eId of createdEvalIds) {
      sqlite.prepare('DELETE FROM grades WHERE evaluation_id = ?').run(eId);
      sqlite.prepare('DELETE FROM evaluations WHERE id = ?').run(eId);
    }
    for (const stId of createdStudentIds) {
      sqlite.prepare('DELETE FROM payment_allocations WHERE payment_id IN (SELECT id FROM payments WHERE student_id = ?)').run(stId);
      sqlite.prepare('DELETE FROM receipts WHERE payment_id IN (SELECT id FROM payments WHERE student_id = ?)').run(stId);
      sqlite.prepare('DELETE FROM payments WHERE student_id = ?').run(stId);
      sqlite.prepare('DELETE FROM student_fees WHERE student_id = ?').run(stId);
      sqlite.prepare('DELETE FROM report_cards WHERE student_id = ?').run(stId);
      sqlite.prepare('DELETE FROM enrollments WHERE student_id = ?').run(stId);
      sqlite.prepare('DELETE FROM student_guardians WHERE student_id = ?').run(stId);
      sqlite.prepare('DELETE FROM students WHERE id = ?').run(stId);
    }
    for (const yId of createdYearIds) {
      sqlite.prepare('DELETE FROM classes WHERE academic_year_id = ?').run(yId);
      sqlite.prepare('DELETE FROM academic_years WHERE id = ?').run(yId);
    }
    sqlite.prepare('DELETE FROM guardians WHERE id = ?').run(guardianId);
    sqlite.prepare('DELETE FROM staff WHERE id = ?').run(teacherStaffId);
    sqlite.prepare('DELETE FROM audit_logs WHERE actor_id IN (?, ?, ?)').run(adminId, teacherProfileId, parentProfileId);
    sqlite.prepare('DELETE FROM profiles WHERE id IN (?, ?, ?)').run(adminId, teacherProfileId, parentProfileId);

    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejette les requêtes non authentifiées (401) et applique le RBAC strict (403)', async () => {
    const unauth = await api('/api/students');
    expect(unauth.status).toBe(401);

    const teacherFinance = await api('/api/finance/summary', { token: teacherToken });
    expect(teacherFinance.status).toBe(403);

    const teacherMedical = await api('/api/campus/medical', { token: teacherToken });
    expect(teacherMedical.status).toBe(403);

    const teacherUsers = await api('/api/users', { token: teacherToken });
    expect(teacherUsers.status).toBe(403);

    const adminStudents = await api<unknown[]>('/api/students', { token: adminToken });
    expect(adminStudents.status).toBe(200);
    expect(Array.isArray(adminStudents.data)).toBe(true);
  });

  it('gère le cycle complet d’un élève : création, édition, transfert, archivage et réactivation', async () => {
    const created = await api<{ id: string; matricule: string }>('/api/students', {
      method: 'POST',
      token: adminToken,
      body: {
        first_name: 'Salif',
        last_name: `Keita_${runTag}`,
        date_of_birth: '2012-05-14',
        gender: 'M',
        class_id: classIdA,
        academic_year_id: activeYearId,
        address: 'Mermoz',
      },
    });
    expect(created.status).toBe(201);
    expect(created.data.matricule).toBeTruthy();
    const studentId = created.data.id;
    createdStudentIds.push(studentId);

    const updated = await api(`/api/students/${studentId}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        first_name: 'Salif',
        last_name: `Keita_${runTag}`,
        date_of_birth: '2012-05-14',
        gender: 'M',
        address: 'Point E, Dakar',
        status: 'active',
      },
    });
    expect(updated.status).toBe(200);

    const transfer = await api(`/api/students/${studentId}/transfer`, {
      method: 'POST',
      token: adminToken,
      body: { academic_year_id: activeYearId, new_class_id: classIdB },
    });
    expect(transfer.status).toBe(200);

    const arch = await api(`/api/students/${studentId}/archive`, { method: 'POST', token: adminToken });
    expect(arch.status).toBe(200);

    const rest = await api(`/api/students/${studentId}/restore`, { method: 'POST', token: adminToken });
    expect(rest.status).toBe(200);

    const detail = await api<{ student: { address: string; status: string }; fees: Array<{ id: string }> }>(
      `/api/students/${studentId}/detail`,
      { token: adminToken }
    );
    expect(detail.status).toBe(200);
    expect(detail.data.student.address).toBe('Point E, Dakar');
    expect(detail.data.student.status).toBe('active');
    expect(detail.data.fees.length).toBeGreaterThanOrEqual(1);
  });

  it('empêche le double paiement (idempotence) et restaure le solde lors d’une annulation traçable', async () => {
    const created = await api<{ id: string }>('/api/students', {
      method: 'POST',
      token: adminToken,
      body: {
        first_name: 'Fatima',
        last_name: `Finance_${runTag}`,
        date_of_birth: '2013-02-10',
        gender: 'F',
        class_id: classIdA,
        academic_year_id: activeYearId,
      },
    });
    expect(created.status).toBe(201);
    const studentId = created.data.id;
    createdStudentIds.push(studentId);

    const detail = await api<{ fees: Array<{ id: string; gross_amount: number }> }>(
      `/api/students/${studentId}/detail`,
      { token: adminToken }
    );
    const feeId = detail.data.fees[0].id;
    const idempKey = `idem-${runTag}`;

    const pay1 = await api<{ id: string; receipt_number: string }>('/api/finance/payments', {
      method: 'POST',
      token: adminToken,
      body: {
        academic_year_id: activeYearId,
        student_id: studentId,
        student_fee_id: feeId,
        amount: 25000,
        payment_method: 'especes',
        idempotency_key: idempKey,
      },
    });
    expect(pay1.status).toBe(201);
    expect(pay1.data.receipt_number).toMatch(/^REC-/);

    const dup = await api('/api/finance/payments', {
      method: 'POST',
      token: adminToken,
      body: {
        academic_year_id: activeYearId,
        student_id: studentId,
        student_fee_id: feeId,
        amount: 25000,
        payment_method: 'especes',
        idempotency_key: idempKey,
      },
    });
    expect(dup.status).toBe(409);

    const badCancel = await api(`/api/finance/payments/${pay1.data.id}/cancel`, {
      method: 'POST',
      token: adminToken,
      body: { reason: '' },
    });
    expect(badCancel.status).toBe(400);

    const cancel = await api(`/api/finance/payments/${pay1.data.id}/cancel`, {
      method: 'POST',
      token: adminToken,
      body: { reason: 'Erreur de caisse constatée' },
    });
    expect(cancel.status).toBe(200);

    const feeRow = sqlite.prepare('SELECT status FROM student_fees WHERE id = ?').get(feeId) as { status: string };
    expect(feeRow.status).toBe('pending');
  });

  it('verrouille la modification des notes après publication et calcule les bulletins', async () => {
    const ev = await api<{ id: string }>('/api/evaluations', {
      method: 'POST',
      token: adminToken,
      body: {
        academic_year_id: activeYearId,
        term_id: termId,
        class_id: classIdA,
        subject_id: subjectId,
        title: `Test Eval ${runTag}`,
        eval_type: 'devoir',
        max_score: 20,
        weight: 1,
        eval_date: '2026-03-01',
      },
    });
    expect(ev.status).toBe(201);
    const evalId = ev.data.id;
    createdEvalIds.push(evalId);

    const gradesGrid = await api<{ rows: Array<{ student_id: string }> }>(`/api/evaluations/${evalId}/grades`, {
      token: teacherToken,
    });
    expect(gradesGrid.status).toBe(200);
    expect(gradesGrid.data.rows.length).toBeGreaterThan(0);

    const firstStudent = gradesGrid.data.rows[0].student_id;
    const bulkSave = await api(`/api/evaluations/${evalId}/grades/bulk`, {
      method: 'POST',
      token: teacherToken,
      body: {
        submit: true,
        entries: [{ student_id: firstStudent, score: 17, is_absent: false, appreciation: 'Très bien' }],
      },
    });
    expect(bulkSave.status).toBe(200);

    const pub = await api(`/api/evaluations/${evalId}/status`, {
      method: 'POST',
      token: adminToken,
      body: { status: 'published' },
    });
    expect(pub.status).toBe(200);

    const teacherEditAfterPublish = await api(`/api/evaluations/${evalId}/grades/bulk`, {
      method: 'POST',
      token: teacherToken,
      body: {
        submit: false,
        entries: [{ student_id: firstStudent, score: 19, is_absent: false }],
      },
    });
    expect(teacherEditAfterPublish.status).toBe(403);

    const gen = await api<{ count: number }>('/api/reports/generate', {
      method: 'POST',
      token: adminToken,
      body: { academic_year_id: activeYearId, term_id: termId, class_id: classIdA },
    });
    expect(gen.status).toBe(200);
    expect(gen.data.count).toBeGreaterThan(0);
  });

  it('détecte les conflits horaires et protège les années scolaires clôturées', async () => {
    const slot1 = await api<{ id: string }>('/api/timetables/slots', {
      method: 'POST',
      token: adminToken,
      body: {
        academic_year_id: activeYearId,
        class_id: classIdA,
        day_of_week: 6,
        start_time: '14:00',
        end_time: '16:00',
        subject_id: subjectId,
        teacher_staff_id: teacherStaffId,
        room_id: roomId,
      },
    });
    expect(slot1.status).toBe(201);
    createdSlotIds.push(slot1.data.id);

    const conflict = await api('/api/timetables/slots', {
      method: 'POST',
      token: adminToken,
      body: {
        academic_year_id: activeYearId,
        class_id: classIdB,
        day_of_week: 6,
        start_time: '15:00',
        end_time: '17:00',
        subject_id: subjectId,
        teacher_staff_id: teacherStaffId,
        room_id: roomId,
      },
    });
    expect(conflict.status).toBe(409);

    const yr = await api<{ id: string }>('/api/organization/years', {
      method: 'POST',
      token: adminToken,
      body: { label: `2099-2100_${runTag}`, start_date: '2099-10-01', end_date: '2100-07-15' },
    });
    expect(yr.status).toBe(201);
    createdYearIds.push(yr.data.id);

    const closeYr = await api(`/api/organization/years/${yr.data.id}/close`, {
      method: 'POST',
      token: adminToken,
    });
    expect(closeYr.status).toBe(200);

    const blockedClass = await api('/api/organization/classes', {
      method: 'POST',
      token: adminToken,
      body: { academic_year_id: yr.data.id, level_id: levelId, name: 'Test Clôturée', capacity: 30 },
    });
    expect(blockedClass.status).toBe(409);
  });

  it('assure la messagerie interne et l’isolation stricte du portail parent', async () => {
    const msg = await api<{ id: string }>('/api/messages', {
      method: 'POST',
      token: teacherToken,
      body: {
        recipient_id: adminId,
        subject: `Message Test ${runTag}`,
        body: 'Bonjour Direction, test d’envoi interne.',
      },
    });
    expect(msg.status).toBe(201);
    createdMessageIds.push(msg.data.id);

    const inbox = await api<Array<{ id: string; is_read: boolean }>>('/api/messages', { token: adminToken });
    expect(inbox.status).toBe(200);
    const mine = inbox.data.find((m) => m.id === msg.data.id);
    expect(mine).toBeDefined();
    expect(mine?.is_read).toBe(false);

    const mark = await api(`/api/messages/${msg.data.id}/read`, { method: 'PATCH', token: adminToken });
    expect(mark.status).toBe(200);

    const childRes = await api<{ id: string }>('/api/students', {
      method: 'POST',
      token: adminToken,
      body: {
        first_name: 'Awa',
        last_name: `ParentChild_${runTag}`,
        date_of_birth: '2014-06-01',
        gender: 'F',
        class_id: classIdA,
        academic_year_id: activeYearId,
      },
    });
    expect(childRes.status).toBe(201);
    const childId = childRes.data.id;
    createdStudentIds.push(childId);

    sqlite
      .prepare('INSERT INTO student_guardians (id, student_id, guardian_id, is_primary_legal) VALUES (?, ?, ?, 1)')
      .run(uid(), childId, guardianId);

    const childAttId = uid();
    const unlinkedAttId = uid();
    sqlite
      .prepare("INSERT INTO attendance_records (id, academic_year_id, student_id, class_id, attendance_date, period_label, status) VALUES (?, ?, ?, ?, '2026-03-04', 'Matinée', 'absent')")
      .run(childAttId, activeYearId, childId, classIdA);
    sqlite
      .prepare("INSERT INTO attendance_records (id, academic_year_id, student_id, class_id, attendance_date, period_label, status) VALUES (?, ?, ?, ?, '2026-03-04', 'Matinée', 'absent')")
      .run(unlinkedAttId, activeYearId, unlinkedStudentId, classIdA);
    createdAttendanceIds.push(childAttId, unlinkedAttId);

    const portal = await api<{ children: Array<{ id: string }> }>('/api/portal/parent', { token: parentToken });
    expect(portal.status).toBe(200);
    expect(portal.data.children.map((c) => c.id)).toEqual([childId]);

    const forbiddenJustify = await api('/api/portal/parent/justify', {
      method: 'POST',
      token: parentToken,
      body: { attendance_id: unlinkedAttId, reason: 'Tentative non autorisée' },
    });
    expect(forbiddenJustify.status).toBe(403);

    const validJustify = await api('/api/portal/parent/justify', {
      method: 'POST',
      token: parentToken,
      body: { attendance_id: childAttId, reason: 'Consultation pédiatrique' },
    });
    expect(validJustify.status).toBe(201);
  });
});
