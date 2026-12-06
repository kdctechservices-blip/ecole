# Matrice des Rôles et Permissions (RBAC) — EDUGEST

EDUGEST prend en charge le cumul de plusieurs rôles par utilisateur, contrôlé à la fois côté interface React (`src/shared/rbac.ts`), côté API serveur (`server/routes.ts`) et côté PostgreSQL (`supabase/migrations/0002_rls_policies.sql`).

| Rôle | Périmètre principal | Restrictions clés |
| :--- | :--- | :--- |
| `admin` / `director` | Supervision complète, paramètres, utilisateurs, audit | — |
| `secretary` | Élèves, inscriptions, parents, certificats | Pas d'accès aux dossiers médicaux ni à la caisse |
| `pedagogic_lead` | Organisation, validation/publication notes, bulletins, emplois du temps | Pas de gestion financière |
| `teacher` | Saisie des notes et appel uniquement pour ses classes affectées | Pas d'accès aux notes publiées d'autrui, finances ou infirmerie |
| `supervisor` | Appels, justifications, incidents et sanctions | Pas d'accès financier ni médical |
| `accountant` / `cashier` | Frais, encaissements, reçus, caisse, dépenses | Annulation traçable obligatoire (jamais de suppression) |
| `medical_staff` | Consultations et dossiers d'infirmerie | Données médicales strictement isolées des enseignants et parents |
| `parent` | Consultation exclusive de ses enfants rattachés et résultats publiés | Lecture seule stricte |
| `student` | Consultation de son propre dossier, emploi du temps et bulletins publiés | Lecture seule stricte |
