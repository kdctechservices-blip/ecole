import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'edugest.db');
export const sqlite = new DatabaseSync(DB_PATH);

sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function uid(): string {
  return crypto.randomUUID();
}

export function initSchemaAndSeed() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id TEXT PRIMARY KEY,
      school_name TEXT NOT NULL,
      motto TEXT,
      address TEXT,
      city TEXT,
      country TEXT DEFAULT 'Sénégal',
      phone TEXT,
      email TEXT,
      website TEXT,
      director_name TEXT,
      currency TEXT NOT NULL DEFAULT 'FCFA',
      default_passing_average REAL NOT NULL DEFAULT 10.0,
      grading_scale REAL NOT NULL DEFAULT 20.0,
      matricule_prefix TEXT NOT NULL DEFAULT 'EDG',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL UNIQUE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS terms (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      order_index INTEGER NOT NULL DEFAULT 1,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_locked INTEGER NOT NULL DEFAULT 0,
      UNIQUE(academic_year_id, code)
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      phone TEXT,
      password_hash TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      UNIQUE(user_id, role_id)
    );

    CREATE TABLE IF NOT EXISTS cycles (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      order_index INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS levels (
      id TEXT PRIMARY KEY,
      cycle_id TEXT NOT NULL REFERENCES cycles(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      order_index INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 35,
      building TEXT,
      room_type TEXT NOT NULL DEFAULT 'classroom'
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      level_id TEXT NOT NULL REFERENCES levels(id),
      room_id TEXT REFERENCES rooms(id),
      name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 40,
      main_teacher_id TEXT REFERENCES profiles(id),
      UNIQUE(academic_year_id, name)
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Général',
      default_coefficient REAL NOT NULL DEFAULT 1.0
    );

    CREATE TABLE IF NOT EXISTS class_subjects (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      coefficient REAL NOT NULL DEFAULT 1.0,
      weekly_hours REAL NOT NULL DEFAULT 2.0,
      UNIQUE(class_id, subject_id)
    );

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      profile_id TEXT UNIQUE REFERENCES profiles(id),
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      staff_type TEXT NOT NULL,
      function_title TEXT NOT NULL,
      contract_type TEXT NOT NULL DEFAULT 'CDI',
      hire_date TEXT NOT NULL,
      base_salary REAL NOT NULL DEFAULT 0,
      phone TEXT,
      email TEXT,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      UNIQUE(academic_year_id, staff_id, class_id, subject_id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      profile_id TEXT UNIQUE REFERENCES profiles(id),
      matricule TEXT NOT NULL UNIQUE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      place_of_birth TEXT,
      gender TEXT NOT NULL,
      address TEXT,
      photo_url TEXT,
      blood_group TEXT,
      emergency_contact_name TEXT,
      emergency_contact_phone TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS guardians (
      id TEXT PRIMARY KEY,
      profile_id TEXT UNIQUE REFERENCES profiles(id),
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT 'Parent',
      phone TEXT NOT NULL,
      email TEXT,
      profession TEXT,
      address TEXT,
      is_emergency_contact INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS student_guardians (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
      is_primary_legal INTEGER NOT NULL DEFAULT 0,
      can_pickup INTEGER NOT NULL DEFAULT 1,
      linked_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, guardian_id)
    );

    CREATE TABLE IF NOT EXISTS student_documents (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL,
      title TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id),
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      class_id TEXT NOT NULL REFERENCES classes(id),
      enrollment_type TEXT NOT NULL DEFAULT 'new',
      enrollment_date TEXT NOT NULL DEFAULT (date('now')),
      status TEXT NOT NULL DEFAULT 'active',
      UNIQUE(student_id, academic_year_id)
    );

    CREATE TABLE IF NOT EXISTS evaluations (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      term_id TEXT NOT NULL REFERENCES terms(id),
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_staff_id TEXT REFERENCES staff(id),
      title TEXT NOT NULL,
      eval_type TEXT NOT NULL DEFAULT 'devoir',
      max_score REAL NOT NULL DEFAULT 20.0,
      weight REAL NOT NULL DEFAULT 1.0,
      eval_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft'
    );

    CREATE TABLE IF NOT EXISTS grades (
      id TEXT PRIMARY KEY,
      evaluation_id TEXT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      score REAL,
      is_absent INTEGER NOT NULL DEFAULT 0,
      appreciation TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      updated_by TEXT REFERENCES profiles(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(evaluation_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS report_cards (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id),
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      term_id TEXT NOT NULL REFERENCES terms(id),
      class_id TEXT NOT NULL REFERENCES classes(id),
      general_average REAL,
      class_average REAL,
      rank_position INTEGER,
      total_students INTEGER NOT NULL DEFAULT 0,
      absences_count INTEGER NOT NULL DEFAULT 0,
      council_decision TEXT NOT NULL DEFAULT 'encours',
      council_observation TEXT,
      details_json TEXT NOT NULL DEFAULT '[]',
      is_published INTEGER NOT NULL DEFAULT 0,
      generated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, term_id)
    );

    CREATE TABLE IF NOT EXISTS timetables (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(academic_year_id, class_id)
    );

    CREATE TABLE IF NOT EXISTS timetable_slots (
      id TEXT PRIMARY KEY,
      timetable_id TEXT NOT NULL REFERENCES timetables(id) ON DELETE CASCADE,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      subject_id TEXT NOT NULL REFERENCES subjects(id),
      teacher_staff_id TEXT NOT NULL REFERENCES staff(id),
      room_id TEXT NOT NULL REFERENCES rooms(id)
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      period_label TEXT NOT NULL DEFAULT 'Journée',
      status TEXT NOT NULL,
      minutes_late INTEGER NOT NULL DEFAULT 0,
      recorded_by TEXT REFERENCES profiles(id),
      notes TEXT,
      client_op_id TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS absence_justifications (
      id TEXT PRIMARY KEY,
      attendance_id TEXT NOT NULL REFERENCES attendance_records(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT REFERENCES profiles(id),
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS disciplinary_actions (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      incident_date TEXT NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL,
      description TEXT NOT NULL,
      sanction TEXT,
      parent_notified INTEGER NOT NULL DEFAULT 0,
      recorded_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_types (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      default_amount REAL NOT NULL,
      is_recurring INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS student_fees (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      student_id TEXT NOT NULL REFERENCES students(id),
      fee_type_id TEXT NOT NULL REFERENCES fee_types(id),
      label TEXT NOT NULL,
      gross_amount REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE TABLE IF NOT EXISTS cash_sessions (
      id TEXT PRIMARY KEY,
      cashier_id TEXT NOT NULL REFERENCES profiles(id),
      opened_at TEXT NOT NULL DEFAULT (datetime('now')),
      closed_at TEXT,
      opening_balance REAL NOT NULL DEFAULT 0,
      closing_balance REAL,
      status TEXT NOT NULL DEFAULT 'open',
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      student_id TEXT NOT NULL REFERENCES students(id),
      cash_session_id TEXT REFERENCES cash_sessions(id),
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      external_reference TEXT,
      idempotency_key TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'confirmed',
      cancelled_reason TEXT,
      paid_at TEXT NOT NULL DEFAULT (datetime('now')),
      recorded_by TEXT REFERENCES profiles(id)
    );

    CREATE TABLE IF NOT EXISTS payment_allocations (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL REFERENCES payments(id),
      student_fee_id TEXT NOT NULL REFERENCES student_fees(id),
      allocated_amount REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL UNIQUE REFERENCES payments(id),
      receipt_number TEXT NOT NULL UNIQUE,
      issued_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      expense_date TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'virement',
      recorded_by TEXT REFERENCES profiles(id)
    );

    CREATE TABLE IF NOT EXISTS library_books (
      id TEXT PRIMARY KEY,
      isbn TEXT,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      category TEXT NOT NULL,
      publisher TEXT,
      published_year INTEGER
    );

    CREATE TABLE IF NOT EXISTS book_copies (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
      barcode TEXT NOT NULL UNIQUE,
      condition TEXT NOT NULL DEFAULT 'Bon état',
      status TEXT NOT NULL DEFAULT 'available'
    );

    CREATE TABLE IF NOT EXISTS book_loans (
      id TEXT PRIMARY KEY,
      copy_id TEXT NOT NULL REFERENCES book_copies(id),
      student_id TEXT NOT NULL REFERENCES students(id),
      loaned_at TEXT NOT NULL DEFAULT (date('now')),
      due_date TEXT NOT NULL,
      returned_at TEXT,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      plate_number TEXT NOT NULL UNIQUE,
      model TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      driver_name TEXT NOT NULL,
      driver_phone TEXT
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      vehicle_id TEXT REFERENCES vehicles(id),
      stops_json TEXT NOT NULL DEFAULT '[]',
      monthly_fee REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transport_assignments (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      route_id TEXT NOT NULL REFERENCES transport_routes(id),
      stop_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      UNIQUE(student_id, route_id)
    );

    CREATE TABLE IF NOT EXISTS canteen_menus (
      id TEXT PRIMARY KEY,
      menu_date TEXT NOT NULL,
      meal_name TEXT NOT NULL,
      description TEXT,
      allergens TEXT
    );

    CREATE TABLE IF NOT EXISTS meal_subscriptions (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
      plan_type TEXT NOT NULL DEFAULT 'Mensuel',
      monthly_fee REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      UNIQUE(student_id, academic_year_id)
    );

    CREATE TABLE IF NOT EXISTS medical_visits (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id),
      visit_date TEXT NOT NULL DEFAULT (datetime('now')),
      symptoms TEXT NOT NULL,
      diagnosis_notes TEXT,
      treatment_given TEXT,
      parent_contacted INTEGER NOT NULL DEFAULT 0,
      recorded_by TEXT REFERENCES profiles(id)
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      min_threshold INTEGER NOT NULL DEFAULT 5,
      unit TEXT NOT NULL DEFAULT 'unité',
      location TEXT
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES inventory_items(id),
      movement_type TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      reason TEXT NOT NULL,
      recorded_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'all',
      category TEXT NOT NULL DEFAULT 'Annonce',
      event_date TEXT,
      published_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES profiles(id),
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const existingSettings = sqlite.prepare('SELECT COUNT(*) as c FROM school_settings').get() as { c: number };
  if (existingSettings.c > 0) return;

  // Seed initial institutional structure (without hardcoded demo user passwords)
  const settingsId = uid();
  sqlite.prepare(`
    INSERT INTO school_settings (id, school_name, motto, address, city, country, phone, email, website, director_name, currency, default_passing_average, grading_scale, matricule_prefix)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    settingsId,
    'Groupe Scolaire Excellence EDUGEST',
    'Savoir · Discipline · Excellence',
    '14 Avenue des Sciences, Plateau',
    'Dakar',
    'Sénégal',
    '+221 33 820 45 10',
    'direction@edugest.edu',
    'https://edugest.edu',
    'Dr. Aminata Diallo',
    'FCFA',
    10.0,
    20.0,
    'EDG'
  );

  const rolesList = [
    ['admin', 'Administrateur principal', 'Administration complète du système'],
    ['director', 'Directeur', 'Supervision générale de l’établissement'],
    ['secretary', 'Secrétaire', 'Gestion des inscriptions et dossiers scolaires'],
    ['pedagogic_lead', 'Responsable pédagogique', 'Validation des notes, délibérations et emplois du temps'],
    ['teacher', 'Enseignant', 'Saisie des notes et appel pour ses classes affectées'],
    ['supervisor', 'Surveillant général', 'Suivi des absences, retards et discipline'],
    ['accountant', 'Comptable', 'Gestion des frais, budgets et rapports financiers'],
    ['cashier', 'Caissier', 'Encaissements et gestion de caisse journalière'],
    ['librarian', 'Bibliothécaire', 'Catalogue, emprunts et retours'],
    ['transport_lead', 'Responsable transport', 'Véhicules, circuits et abonnements'],
    ['canteen_lead', 'Responsable cantine', 'Menus, repas et abonnements'],
    ['medical_staff', 'Personnel médical', 'Consultations et dossiers d’infirmerie'],
    ['parent', 'Parent', 'Consultation des dossiers de ses enfants'],
    ['student', 'Élève', 'Consultation de son espace scolaire'],
  ];
  const insRole = sqlite.prepare('INSERT INTO roles (id, code, label, description) VALUES (?, ?, ?, ?)');
  for (const [code, label, desc] of rolesList) {
    insRole.run(uid(), code, label, desc);
  }

  // Academic Years
  const yClosedId = uid();
  const yActiveId = uid();
  sqlite.prepare('INSERT INTO academic_years (id, label, start_date, end_date, status, closed_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    yClosedId, '2024-2025', '2024-10-01', '2025-07-15', 'closed', '2025-07-20T17:00:00Z'
  );
  sqlite.prepare('INSERT INTO academic_years (id, label, start_date, end_date, status) VALUES (?, ?, ?, ?, ?)').run(
    yActiveId, '2025-2026', '2025-10-01', '2026-07-15', 'active'
  );

  // Terms
  const t1Id = uid();
  const t2Id = uid();
  const t3Id = uid();
  sqlite.prepare('INSERT INTO terms (id, academic_year_id, name, code, order_index, start_date, end_date, is_locked) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    t1Id, yActiveId, '1er Trimestre', 'T1', 1, '2025-10-01', '2025-12-20', 0
  );
  sqlite.prepare('INSERT INTO terms (id, academic_year_id, name, code, order_index, start_date, end_date, is_locked) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    t2Id, yActiveId, '2e Trimestre', 'T2', 2, '2026-01-05', '2026-03-28', 0
  );
  sqlite.prepare('INSERT INTO terms (id, academic_year_id, name, code, order_index, start_date, end_date, is_locked) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    t3Id, yActiveId, '3e Trimestre', 'T3', 3, '2026-04-12', '2026-07-15', 0
  );

  // Cycles
  const cMat = uid(), cPri = uid(), cCol = uid(), cLyc = uid();
  sqlite.prepare('INSERT INTO cycles (id, code, name, order_index) VALUES (?, ?, ?, ?)').run(cMat, 'MAT', 'Maternelle', 1);
  sqlite.prepare('INSERT INTO cycles (id, code, name, order_index) VALUES (?, ?, ?, ?)').run(cPri, 'PRI', 'Primaire', 2);
  sqlite.prepare('INSERT INTO cycles (id, code, name, order_index) VALUES (?, ?, ?, ?)').run(cCol, 'COL', 'Collège', 3);
  sqlite.prepare('INSERT INTO cycles (id, code, name, order_index) VALUES (?, ?, ?, ?)').run(cLyc, 'LYC', 'Lycée', 4);

  // Levels
  const lGS = uid(), lCM2 = uid(), l6e = uid(), l3e = uid(), l2nde = uid(), lTle = uid();
  const insLvl = sqlite.prepare('INSERT INTO levels (id, cycle_id, code, name, order_index) VALUES (?, ?, ?, ?, ?)');
  insLvl.run(lGS, cMat, 'GS', 'Grande Section', 1);
  insLvl.run(lCM2, cPri, 'CM2', 'CM2', 2);
  insLvl.run(l6e, cCol, '6E', '6ème', 3);
  insLvl.run(l3e, cCol, '3E', '3ème', 4);
  insLvl.run(l2nde, cLyc, '2NDE', 'Seconde S', 5);
  insLvl.run(lTle, cLyc, 'TLE', 'Terminale S', 6);

  // Rooms
  const r101 = uid(), r102 = uid(), r201 = uid(), r202 = uid(), rLab = uid();
  const insRoom = sqlite.prepare('INSERT INTO rooms (id, code, name, capacity, building, room_type) VALUES (?, ?, ?, ?, ?, ?)');
  insRoom.run(r101, 'S101', 'Salle 101', 35, 'Bâtiment A', 'classroom');
  insRoom.run(r102, 'S102', 'Salle 102', 35, 'Bâtiment A', 'classroom');
  insRoom.run(r201, 'S201', 'Salle 201', 40, 'Bâtiment B', 'classroom');
  insRoom.run(r202, 'S202', 'Salle 202', 40, 'Bâtiment B', 'classroom');
  insRoom.run(rLab, 'LAB1', 'Laboratoire Sciences', 30, 'Bâtiment C', 'lab');

  // Classes
  const clGS = uid(), clCM2 = uid(), cl6A = uid(), cl3A = uid(), cl2S = uid(), clTS = uid();
  const insClass = sqlite.prepare('INSERT INTO classes (id, academic_year_id, level_id, room_id, name, capacity) VALUES (?, ?, ?, ?, ?, ?)');
  insClass.run(clGS, yActiveId, lGS, r101, 'Grande Section A', 28);
  insClass.run(clCM2, yActiveId, lCM2, r102, 'CM2 A', 32);
  insClass.run(cl6A, yActiveId, l6e, r201, '6ème A', 36);
  insClass.run(cl3A, yActiveId, l3e, r202, '3ème A', 36);
  insClass.run(cl2S, yActiveId, l2nde, rLab, 'Seconde S1', 30);
  insClass.run(clTS, yActiveId, lTle, r202, 'Terminale S1', 32);

  // Subjects
  const sMath = uid(), sFr = uid(), sAng = uid(), sPC = uid(), sSVT = uid(), sHG = uid(), sInfo = uid();
  const insSubj = sqlite.prepare('INSERT INTO subjects (id, code, name, category, default_coefficient) VALUES (?, ?, ?, ?, ?)');
  insSubj.run(sMath, 'MATH', 'Mathématiques', 'Sciences', 5.0);
  insSubj.run(sFr, 'FR', 'Français', 'Lettres', 4.0);
  insSubj.run(sAng, 'ANG', 'Anglais', 'Langues', 3.0);
  insSubj.run(sPC, 'PC', 'Physique-Chimie', 'Sciences', 4.0);
  insSubj.run(sSVT, 'SVT', 'SVT', 'Sciences', 2.0);
  insSubj.run(sHG, 'HG', 'Histoire-Géographie', 'Sciences Humaines', 2.0);
  insSubj.run(sInfo, 'INFO', 'Informatique', 'Technologie', 2.0);

  // Class-Subjects coefficients for 3ème A & Terminale S1 & 6ème A
  const insCS = sqlite.prepare('INSERT INTO class_subjects (id, class_id, subject_id, coefficient, weekly_hours) VALUES (?, ?, ?, ?, ?)');
  for (const cid of [cl3A, clTS, cl6A, cl2S, clCM2]) {
    insCS.run(uid(), cid, sMath, 5.0, 5.0);
    insCS.run(uid(), cid, sFr, 4.0, 4.0);
    insCS.run(uid(), cid, sAng, 3.0, 3.0);
    insCS.run(uid(), cid, sPC, 4.0, 4.0);
    insCS.run(uid(), cid, sSVT, 2.0, 2.0);
    insCS.run(uid(), cid, sHG, 2.0, 2.0);
  }

  // Staff profiles & records (without passwords until provisioned by Admin)
  const stProf1 = uid(), stProf2 = uid(), stProf3 = uid(), stSec = uid(), stAcc = uid(), stMed = uid();
  const insProf = sqlite.prepare('INSERT INTO profiles (id, email, full_name, phone, is_active) VALUES (?, ?, ?, ?, 1)');
  insProf.run(stProf1, 'm.ndiaye@edugest.edu', 'Moussa Ndiaye', '+221 77 410 22 01');
  insProf.run(stProf2, 'f.sow@edugest.edu', 'Fatou Sow', '+221 77 410 22 02');
  insProf.run(stProf3, 'i.ba@edugest.edu', 'Ibrahima Ba', '+221 77 410 22 03');
  insProf.run(stSec, 'secretariat@edugest.edu', 'Marième Fall', '+221 77 410 22 04');
  insProf.run(stAcc, 'comptabilite@edugest.edu', 'Cheikh Diop', '+221 77 410 22 05');
  insProf.run(stMed, 'infirmerie@edugest.edu', 'Dr. Awa Gueye', '+221 77 410 22 06');

  const assignRole = sqlite.prepare('INSERT INTO user_roles (id, user_id, role_id) SELECT ?, ?, id FROM roles WHERE code = ?');
  assignRole.run(uid(), stProf1, 'teacher');
  assignRole.run(uid(), stProf2, 'teacher');
  assignRole.run(uid(), stProf3, 'pedagogic_lead');
  assignRole.run(uid(), stProf3, 'teacher');
  assignRole.run(uid(), stSec, 'secretary');
  assignRole.run(uid(), stAcc, 'accountant');
  assignRole.run(uid(), stAcc, 'cashier');
  assignRole.run(uid(), stMed, 'medical_staff');

  const staff1 = uid(), staff2 = uid(), staff3 = uid(), staffSec = uid(), staffAcc = uid(), staffMed = uid();
  const insStaff = sqlite.prepare('INSERT INTO staff (id, profile_id, employee_code, full_name, staff_type, function_title, contract_type, hire_date, base_salary, phone, email, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insStaff.run(staff1, stProf1, 'EMP-001', 'Moussa Ndiaye', 'teacher', 'Professeur de Mathématiques', 'CDI', '2021-09-15', 380000, '+221 77 410 22 01', 'm.ndiaye@edugest.edu', 'active');
  insStaff.run(staff2, stProf2, 'EMP-002', 'Fatou Sow', 'teacher', 'Professeure de Français', 'CDI', '2022-10-01', 360000, '+221 77 410 22 02', 'f.sow@edugest.edu', 'active');
  insStaff.run(staff3, stProf3, 'EMP-003', 'Ibrahima Ba', 'teacher', 'Responsable Pédagogique & Physique', 'CDI', '2020-09-01', 450000, '+221 77 410 22 03', 'i.ba@edugest.edu', 'active');
  insStaff.run(staffSec, stSec, 'EMP-004', 'Marième Fall', 'admin', 'Secrétaire Générale', 'CDI', '2021-01-10', 310000, '+221 77 410 22 04', 'secretariat@edugest.edu', 'active');
  insStaff.run(staffAcc, stAcc, 'EMP-005', 'Cheikh Diop', 'admin', 'Comptable & Caissier', 'CDI', '2021-03-01', 410000, '+221 77 410 22 05', 'comptabilite@edugest.edu', 'active');
  insStaff.run(staffMed, stMed, 'EMP-006', 'Dr. Awa Gueye', 'medical', 'Médecin Scolaire', 'Vacation', '2023-10-01', 350000, '+221 77 410 22 06', 'infirmerie@edugest.edu', 'active');

  const insTA = sqlite.prepare('INSERT INTO teacher_assignments (id, academic_year_id, staff_id, class_id, subject_id) VALUES (?, ?, ?, ?, ?)');
  insTA.run(uid(), yActiveId, staff1, cl3A, sMath);
  insTA.run(uid(), yActiveId, staff1, clTS, sMath);
  insTA.run(uid(), yActiveId, staff1, cl6A, sMath);
  insTA.run(uid(), yActiveId, staff2, cl3A, sFr);
  insTA.run(uid(), yActiveId, staff2, clTS, sFr);
  insTA.run(uid(), yActiveId, staff3, cl3A, sPC);
  insTA.run(uid(), yActiveId, staff3, clTS, sPC);

  // Students & Enrollments
  const studentsSeed = [
    { id: uid(), mat: 'EDG-2025-0001', fn: 'Aïssatou', ln: 'Diallo', dob: '2011-03-14', pob: 'Dakar', g: 'F', cls: cl3A },
    { id: uid(), mat: 'EDG-2025-0002', fn: 'Ousmane', ln: 'Ndiaye', dob: '2011-07-22', pob: 'Thiès', g: 'M', cls: cl3A },
    { id: uid(), mat: 'EDG-2025-0003', fn: 'Khadija', ln: 'Sarr', dob: '2010-11-05', pob: 'Saint-Louis', g: 'F', cls: cl3A },
    { id: uid(), mat: 'EDG-2025-0004', fn: 'Mamadou', ln: 'Sy', dob: '2011-01-30', pob: 'Dakar', g: 'M', cls: cl3A },
    { id: uid(), mat: 'EDG-2025-0005', fn: 'Coumba', ln: 'Faye', dob: '2008-05-19', pob: 'Kaolack', g: 'F', cls: clTS },
    { id: uid(), mat: 'EDG-2025-0006', fn: 'Amadou', ln: 'Kane', dob: '2008-09-09', pob: 'Dakar', g: 'M', cls: clTS },
    { id: uid(), mat: 'EDG-2025-0007', fn: 'Ndeye', ln: 'Mbaye', dob: '2014-04-12', pob: 'Rufisque', g: 'F', cls: cl6A },
    { id: uid(), mat: 'EDG-2025-0008', fn: 'Pape', ln: 'Gueye', dob: '2015-08-25', pob: 'Dakar', g: 'M', cls: clCM2 },
    { id: uid(), mat: 'EDG-2025-0009', fn: 'Binta', ln: 'Touré', dob: '2020-02-11', pob: 'Dakar', g: 'F', cls: clGS },
    { id: uid(), mat: 'EDG-2025-0010', fn: 'Youssoupha', ln: 'Cissé', dob: '2009-12-03', pob: 'Ziguinchor', g: 'M', cls: cl2S },
  ];

  const insStu = sqlite.prepare(`
    INSERT INTO students (id, matricule, first_name, last_name, date_of_birth, place_of_birth, gender, address, emergency_contact_name, emergency_contact_phone, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `);
  const insEnr = sqlite.prepare(`
    INSERT INTO enrollments (id, student_id, academic_year_id, class_id, enrollment_type, status)
    VALUES (?, ?, ?, ?, 'new', 'active')
  `);

  for (const s of studentsSeed) {
    insStu.run(s.id, s.mat, s.fn, s.ln, s.dob, s.pob, s.g, 'Plateau, Dakar', `Parent ${s.ln}`, '+221 77 500 10 00');
    insEnr.run(uid(), s.id, yActiveId, s.cls);
  }

  // Link student 0 (Aïssatou Diallo) & student 6 (Ndeye Mbaye) to sample parent profiles
  const parentProfile1 = uid();
  const studentProfile1 = uid();
  insProf.run(parentProfile1, 'parent.diallo@edugest.edu', 'Abdoulaye Diallo', '+221 77 620 11 22');
  insProf.run(studentProfile1, 'aissatou.diallo@edugest.edu', 'Aïssatou Diallo', '+221 77 620 11 23');
  assignRole.run(uid(), parentProfile1, 'parent');
  assignRole.run(uid(), studentProfile1, 'student');
  sqlite.prepare('UPDATE students SET profile_id = ? WHERE id = ?').run(studentProfile1, studentsSeed[0].id);

  const g1 = uid(), g2 = uid();
  sqlite.prepare('INSERT INTO guardians (id, profile_id, full_name, relationship, phone, email, profession, address) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    g1, parentProfile1, 'Abdoulaye Diallo', 'Père', '+221 77 620 11 22', 'parent.diallo@edugest.edu', 'Ingénieur Civil', 'Plateau, Dakar'
  );
  sqlite.prepare('INSERT INTO guardians (id, profile_id, full_name, relationship, phone, email, profession, address) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    g2, null, 'Mariama Sarr', 'Mère', '+221 77 620 33 44', 'mariama.sarr@example.com', 'Pharmacienne', 'Mermoz, Dakar'
  );
  sqlite.prepare('INSERT INTO student_guardians (id, student_id, guardian_id, is_primary_legal) VALUES (?, ?, ?, 1)').run(uid(), studentsSeed[0].id, g1);
  sqlite.prepare('INSERT INTO student_guardians (id, student_id, guardian_id, is_primary_legal) VALUES (?, ?, ?, 1)').run(uid(), studentsSeed[6].id, g1);
  sqlite.prepare('INSERT INTO student_guardians (id, student_id, guardian_id, is_primary_legal) VALUES (?, ?, ?, 1)').run(uid(), studentsSeed[2].id, g2);

  // Evaluations & Grades for 3ème A (T1)
  const evMath1 = uid(), evMath2 = uid(), evFr1 = uid(), evPC1 = uid();
  const insEv = sqlite.prepare(`
    INSERT INTO evaluations (id, academic_year_id, term_id, class_id, subject_id, teacher_staff_id, title, eval_type, max_score, weight, eval_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 20.0, ?, ?, ?)
  `);
  insEv.run(evMath1, yActiveId, t1Id, cl3A, sMath, staff1, 'Devoir Surveillé n°1', 'devoir', 1.0, '2025-11-10', 'published');
  insEv.run(evMath2, yActiveId, t1Id, cl3A, sMath, staff1, 'Composition T1 Mathématiques', 'composition', 2.0, '2025-12-08', 'published');
  insEv.run(evFr1, yActiveId, t1Id, cl3A, sFr, staff2, 'Dissertation & Grammaire', 'composition', 2.0, '2025-12-10', 'published');
  insEv.run(evPC1, yActiveId, t1Id, cl3A, sPC, staff3, 'Contrôle Optique & Chimie', 'devoir', 1.0, '2025-11-24', 'validated');

  const insGrade = sqlite.prepare('INSERT INTO grades (id, evaluation_id, student_id, score, is_absent, appreciation, status) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const scores3A = [
    [studentsSeed[0].id, 16.5, 17.0, 15.5, 16.0],
    [studentsSeed[1].id, 13.0, 14.5, 12.0, 13.5],
    [studentsSeed[2].id, 16.5, 17.0, 15.5, 15.0],
    [studentsSeed[3].id, 9.5, 10.5, 11.0, 9.0],
  ] as const;

  for (const [sid, m1, m2, fr1, pc1] of scores3A) {
    insGrade.run(uid(), evMath1, sid, m1, 0, 'Bon travail', 'published');
    insGrade.run(uid(), evMath2, sid, m2, 0, 'Maîtrise solide', 'published');
    insGrade.run(uid(), evFr1, sid, fr1, 0, 'Expression claire', 'published');
    insGrade.run(uid(), evPC1, sid, pc1, 0, 'À encourager', 'validated');
  }

  // Timetable for 3ème A
  const tt3A = uid();
  sqlite.prepare('INSERT INTO timetables (id, academic_year_id, class_id, name, is_active) VALUES (?, ?, ?, ?, 1)').run(
    tt3A, yActiveId, cl3A, 'Emploi du temps 3ème A'
  );
  const insSlot = sqlite.prepare('INSERT INTO timetable_slots (id, timetable_id, day_of_week, start_time, end_time, subject_id, teacher_staff_id, room_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insSlot.run(uid(), tt3A, 1, '08:00', '10:00', sMath, staff1, r202);
  insSlot.run(uid(), tt3A, 1, '10:15', '12:15', sFr, staff2, r202);
  insSlot.run(uid(), tt3A, 2, '08:00', '10:00', sPC, staff3, rLab);
  insSlot.run(uid(), tt3A, 3, '08:00', '10:00', sMath, staff1, r202);
  insSlot.run(uid(), tt3A, 4, '10:15', '12:15', sFr, staff2, r202);

  // Attendance sample
  const insAtt = sqlite.prepare('INSERT INTO attendance_records (id, academic_year_id, student_id, class_id, attendance_date, period_label, status, minutes_late, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insAtt.run(uid(), yActiveId, studentsSeed[0].id, cl3A, '2026-03-02', 'Matinée', 'present', 0, null);
  insAtt.run(uid(), yActiveId, studentsSeed[1].id, cl3A, '2026-03-02', 'Matinée', 'late', 15, 'Retard transport');
  insAtt.run(uid(), yActiveId, studentsSeed[3].id, cl3A, '2026-03-02', 'Matinée', 'absent', 0, 'Absence non justifiée');

  // Fee types & Student Fees
  const ftInsc = uid(), ftScol1 = uid(), ftScol2 = uid(), ftTransp = uid();
  const insFT = sqlite.prepare('INSERT INTO fee_types (id, code, name, category, default_amount, is_recurring) VALUES (?, ?, ?, ?, ?, ?)');
  insFT.run(ftInsc, 'INSC', 'Frais d’inscription annuelle', 'inscription', 50000, 0);
  insFT.run(ftScol1, 'SCOL_T1', 'Scolarité Trimestre 1', 'scolarite', 120000, 1);
  insFT.run(ftScol2, 'SCOL_T2', 'Scolarité Trimestre 2', 'scolarite', 120000, 1);
  insFT.run(ftTransp, 'TRANSP', 'Transport scolaire mensuel', 'transport', 25000, 1);

  const insSF = sqlite.prepare('INSERT INTO student_fees (id, academic_year_id, student_id, fee_type_id, label, gross_amount, discount_amount, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const sf0 = uid(), sf1 = uid(), sf2 = uid(), sf3 = uid();
  insSF.run(sf0, yActiveId, studentsSeed[0].id, ftInsc, 'Inscription 2025-2026', 50000, 0, '2025-10-15', 'paid');
  insSF.run(sf1, yActiveId, studentsSeed[0].id, ftScol1, 'Scolarité Trimestre 1', 120000, 0, '2025-11-15', 'paid');
  insSF.run(sf2, yActiveId, studentsSeed[1].id, ftScol1, 'Scolarité Trimestre 1', 120000, 10000, '2025-11-15', 'partial');
  insSF.run(sf3, yActiveId, studentsSeed[2].id, ftScol1, 'Scolarité Trimestre 1', 120000, 0, '2025-11-15', 'pending');
  for (const s of studentsSeed.slice(3)) {
    insSF.run(uid(), yActiveId, s.id, ftScol1, 'Scolarité Trimestre 1', 120000, 0, '2025-11-15', 'pending');
  }

  // Payments & Receipts
  const pay1 = uid(), pay2 = uid(), pay3 = uid();
  const insPay = sqlite.prepare('INSERT INTO payments (id, academic_year_id, student_id, amount, payment_method, external_reference, idempotency_key, status, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insPay.run(pay1, yActiveId, studentsSeed[0].id, 50000, 'especes', null, 'seed-pay-1', 'confirmed', '2025-10-08T10:15:00Z');
  insPay.run(pay2, yActiveId, studentsSeed[0].id, 120000, 'virement', 'VIR-88412', 'seed-pay-2', 'confirmed', '2025-11-05T14:30:00Z');
  insPay.run(pay3, yActiveId, studentsSeed[1].id, 60000, 'wave', 'WAV-99021', 'seed-pay-3', 'confirmed', '2025-11-12T09:40:00Z');

  sqlite.prepare('INSERT INTO payment_allocations (id, payment_id, student_fee_id, allocated_amount) VALUES (?, ?, ?, ?)').run(uid(), pay1, sf0, 50000);
  sqlite.prepare('INSERT INTO payment_allocations (id, payment_id, student_fee_id, allocated_amount) VALUES (?, ?, ?, ?)').run(uid(), pay2, sf1, 120000);
  sqlite.prepare('INSERT INTO payment_allocations (id, payment_id, student_fee_id, allocated_amount) VALUES (?, ?, ?, ?)').run(uid(), pay3, sf2, 60000);

  sqlite.prepare('INSERT INTO receipts (id, payment_id, receipt_number) VALUES (?, ?, ?)').run(uid(), pay1, 'REC-2025-0001');
  sqlite.prepare('INSERT INTO receipts (id, payment_id, receipt_number) VALUES (?, ?, ?)').run(uid(), pay2, 'REC-2025-0002');
  sqlite.prepare('INSERT INTO receipts (id, payment_id, receipt_number) VALUES (?, ?, ?)').run(uid(), pay3, 'REC-2025-0003');

  // Expenses
  sqlite.prepare('INSERT INTO expenses (id, academic_year_id, category, description, amount, expense_date, payment_method) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    uid(), yActiveId, 'Fournitures pédagogiques', 'Achat ramettes papier et consommables laboratoires', 85000, '2025-11-18', 'virement'
  );

  // Campus modules seed: Library, Transport, Canteen, Medical, Inventory, Announcements
  const b1 = uid(), b2 = uid();
  sqlite.prepare('INSERT INTO library_books (id, isbn, title, author, category, publisher, published_year) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    b1, '978-2070360024', 'Une si longue lettre', 'Mariama Bâ', 'Littérature Africaine', 'Les Nouvelles Éditions Africaines', 1979
  );
  sqlite.prepare('INSERT INTO library_books (id, isbn, title, author, category, publisher, published_year) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    b2, '978-2210112000', 'Mathématiques 3ème — Programme Officiel', 'Collectif', 'Manuel Scolaire', 'Magnard', 2023
  );
  const cp1 = uid(), cp2 = uid();
  sqlite.prepare('INSERT INTO book_copies (id, book_id, barcode, condition, status) VALUES (?, ?, ?, ?, ?)').run(cp1, b1, 'BIB-001', 'Très bon état', 'loaned');
  sqlite.prepare('INSERT INTO book_copies (id, book_id, barcode, condition, status) VALUES (?, ?, ?, ?, ?)').run(cp2, b2, 'BIB-002', 'Neuf', 'available');
  sqlite.prepare('INSERT INTO book_loans (id, copy_id, student_id, loaned_at, due_date, status) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid(), cp1, studentsSeed[0].id, '2026-02-20', '2026-03-10', 'active'
  );

  const v1 = uid(), rt1 = uid();
  sqlite.prepare('INSERT INTO vehicles (id, plate_number, model, capacity, driver_name, driver_phone) VALUES (?, ?, ?, ?, ?, ?)').run(
    v1, 'DK-4821-AM', 'Mercedes Sprinter 32 places', 32, 'Modou Fall', '+221 77 310 55 88'
  );
  sqlite.prepare('INSERT INTO transport_routes (id, name, vehicle_id, stops_json, monthly_fee) VALUES (?, ?, ?, ?, ?)').run(
    rt1, 'Circuit Nord — Almadies / Mermoz / Plateau', v1, JSON.stringify(['Almadies', 'Ngor', 'Mermoz', 'Point E', 'Plateau']), 25000
  );
  sqlite.prepare('INSERT INTO transport_assignments (id, student_id, route_id, stop_name, status) VALUES (?, ?, ?, ?, ?)').run(
    uid(), studentsSeed[0].id, rt1, 'Mermoz', 'active'
  );

  sqlite.prepare('INSERT INTO canteen_menus (id, menu_date, meal_name, description, allergens) VALUES (?, ?, ?, ?, ?)').run(
    uid(), '2026-03-09', 'Thiéboudienne rouge & Bissap', 'Riz au poisson frais, légumes du marché et jus de bissap naturel', 'Poisson'
  );
  sqlite.prepare('INSERT INTO meal_subscriptions (id, student_id, academic_year_id, plan_type, monthly_fee, status) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid(), studentsSeed[0].id, yActiveId, 'Mensuel Complet', 30000, 'active'
  );

  sqlite.prepare('INSERT INTO medical_visits (id, student_id, symptoms, diagnosis_notes, treatment_given, parent_contacted) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid(), studentsSeed[1].id, 'Céphalées légères après cours EPS', 'Déshydratation passagère, tension normale', 'Repos 30 min et hydratation', 1
  );

  const inv1 = uid();
  sqlite.prepare('INSERT INTO inventory_items (id, sku, name, category, quantity, min_threshold, unit, location) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    inv1, 'MAT-VID-01', 'Vidéoprojecteur Epson EB-X51', 'Informatique', 8, 2, 'appareil', 'Magasin Central'
  );
  sqlite.prepare('INSERT INTO stock_movements (id, item_id, movement_type, quantity, reason) VALUES (?, ?, ?, ?, ?)').run(
    uid(), inv1, 'in', 8, 'Dotation rentrée scolaire 2025-2026'
  );

  sqlite.prepare('INSERT INTO announcements (id, title, body, audience, category, event_date) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid(),
    'Conseils de classe du 2e Trimestre',
    'Les conseils de classe se tiendront du 23 au 27 mars 2026. Les enseignants sont priés de finaliser la saisie des notes avant le 20 mars.',
    'all',
    'Pédagogie',
    '2026-03-23'
  );
  sqlite.prepare('INSERT INTO announcements (id, title, body, audience, category, event_date) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid(),
    'Réunion Parents — Professeurs (Collège & Lycée)',
    'La rencontre parents-professeurs aura lieu le samedi 14 mars à partir de 09h00 dans les salles habituelles.',
    'parents',
    'Réunion',
    '2026-03-14'
  );
}
