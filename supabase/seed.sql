-- EDUGEST — Seed initial complet (paramétrage, rôles, cycles, classes, élèves, notes, finances)

INSERT INTO school_settings (school_name, motto, address, city, country, phone, email, director_name, currency, default_passing_average, grading_scale, matricule_prefix)
VALUES ('Groupe Scolaire Excellence EDUGEST', 'Savoir · Discipline · Excellence', '14 Avenue des Sciences, Plateau', 'Dakar', 'Sénégal', '+221 33 820 45 10', 'direction@edugest.edu', 'Dr. Aminata Diallo', 'FCFA', 10.00, 20.00, 'EDG')
ON CONFLICT DO NOTHING;

INSERT INTO roles (code, label, description) VALUES
  ('admin', 'Administrateur principal', 'Administration complète du système'),
  ('director', 'Directeur', 'Supervision générale de l''établissement'),
  ('secretary', 'Secrétaire', 'Gestion des inscriptions et dossiers scolaires'),
  ('pedagogic_lead', 'Responsable pédagogique', 'Validation des notes, délibérations et emplois du temps'),
  ('teacher', 'Enseignant', 'Saisie des notes et appel pour ses classes affectées'),
  ('supervisor', 'Surveillant général', 'Suivi des absences, retards et discipline'),
  ('accountant', 'Comptable', 'Gestion des frais, budgets et rapports financiers'),
  ('cashier', 'Caissier', 'Encaissements et gestion de caisse journalière'),
  ('librarian', 'Bibliothécaire', 'Catalogue, emprunts et retours'),
  ('transport_lead', 'Responsable transport', 'Véhicules, circuits et abonnements'),
  ('canteen_lead', 'Responsable cantine', 'Menus, repas et abonnements'),
  ('medical_staff', 'Personnel médical', 'Consultations et dossiers d''infirmerie'),
  ('parent', 'Parent', 'Consultation des dossiers de ses enfants'),
  ('student', 'Élève', 'Consultation de son espace scolaire')
ON CONFLICT (code) DO NOTHING;

INSERT INTO cycles (code, name, order_index) VALUES
  ('MAT', 'Maternelle', 1),
  ('PRI', 'Primaire', 2),
  ('COL', 'Collège', 3),
  ('LYC', 'Lycée', 4)
ON CONFLICT (code) DO NOTHING;

INSERT INTO academic_years (label, start_date, end_date, status) VALUES
  ('2024-2025', '2024-10-01', '2025-07-15', 'closed'),
  ('2025-2026', '2025-10-01', '2026-07-15', 'active')
ON CONFLICT (label) DO NOTHING;

INSERT INTO subjects (code, name, category, default_coefficient) VALUES
  ('MATH', 'Mathématiques', 'Sciences', 4.0),
  ('FR', 'Français', 'Lettres', 4.0),
  ('ANG', 'Anglais', 'Langues', 3.0),
  ('PC', 'Physique-Chimie', 'Sciences', 3.0),
  ('SVT', 'Sciences de la Vie et de la Terre', 'Sciences', 2.0),
  ('HG', 'Histoire-Géographie', 'Sciences Humaines', 2.0),
  ('INFO', 'Informatique', 'Technologie', 2.0),
  ('EPS', 'Éducation Physique et Sportive', 'Sport', 1.0)
ON CONFLICT (code) DO NOTHING;

INSERT INTO fee_types (code, name, category, default_amount, is_recurring) VALUES
  ('INSC', 'Frais d''inscription annuelle', 'inscription', 50000, FALSE),
  ('SCOL_T1', 'Scolarité Trimestre 1', 'scolarite', 120000, TRUE),
  ('SCOL_T2', 'Scolarité Trimestre 2', 'scolarite', 120000, TRUE),
  ('TRANSP', 'Abonnement Transport Mensuel', 'transport', 25000, TRUE),
  ('CANT', 'Abonnement Cantine Mensuel', 'cantine', 30000, TRUE)
ON CONFLICT (code) DO NOTHING;
