# EDUGEST — ERP Complet de Gestion d’Établissement Scolaire

EDUGEST est une application web et PWA installable (ordinateur, Android, iOS) dédiée à la gestion unifiée d’un établissement scolaire (Maternelle, Primaire, Collège, Lycée).

## Architecture & Modules

- **Frontend** : React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, React Hook Form, Zod, Recharts, jsPDF.
- **Base de données & Sécurité** :
  - Schéma complet PostgreSQL / Supabase (`supabase/migrations/0001_initial_schema.sql`, `0002_rls_policies.sql`, `0003_functions_triggers.sql`, `supabase/seed.sql`, Edge Functions dans `supabase/functions/`).
  - Serveur Express intégré (`server.ts`, `server/routes.ts`, `server/db.ts`) avec base SQLite relationnelle persistante pour exécution autonome immédiate lorsque `VITE_SUPABASE_URL` n’est pas encore renseigné.
- **PWA & Mode Hors Ligne** :
  - `vite-plugin-pwa` + Workbox (`NetworkOnly` sur `/api/*` pour ne jamais mettre en cache générique les données personnelles, médicales ou financières).
  - File de synchronisation locale IndexedDB via **Dexie** (`src/lib/offlineDb.ts`) pour les appels et brouillons de notes avec identifiant unique d’opération (`client_op_id`).

## Scripts

- `npm run dev` : Démarre le serveur Express + Vite sur le port 3000.
- `npm run lint` / `npm run typecheck` : Vérification TypeScript stricte.
- `npm run test` : Exécute les tests unitaires et d’intégration Vitest.
- `npm run build` : Construit l’application et génère le Service Worker PWA.

## Déploiement Supabase (projet `scolaire`)

Le schéma est déployé sur le projet Supabase `scolaire` (`fkaxrzplbavsbzbvfrfv.supabase.co`) :

- **Migrations appliquées** : `0001_initial_schema.sql` (53 tables), `0002_rls_policies.sql` (RLS + buckets `student-documents` / `staff-documents`), `0003_functions_triggers.sql` (protection des années clôturées, matricule, conflits d’emploi du temps), `0004_rls_photos_rpc_realtime.sql` (RLS complémentaire, bucket `photos`, RPC `needs_bootstrap` / `bootstrap_admin_assign` / `get_my_profile` / `get_my_roles` / `get_my_children`, verrouillage des trimestres, publication Realtime), `0005_user_context_rpc.sql` (RPC `get_user_context` — pont serveur).
- **Storage** : buckets privés `photos`, `student-documents`, `staff-documents` avec politiques RLS.
- **Realtime** : publication `supabase_realtime` sur `messages`, `notifications`, `attendance_records`.
- **Edge Functions** : `publish-report-cards` et `record-payment` (vérification JWT activée).
- **Auth** : pont `POST /api/auth/supabase-bridge` côté Express — valide un JWT Supabase, récupère le contexte utilisateur via l'RPC `get_user_context` (service_role) et émet un token de session local. Le mode SQLite local reste le repli lorsque `VITE_SUPABASE_URL` n'est pas renseigné.

La configuration se fait dans un fichier `.env` (gitignoré) — voir `.env.example`.

## Documentation complémentaire

- [Rôles et Permissions RBAC](docs/ROLES_AND_PERMISSIONS.md)
- [Stratégie de Sauvegarde et Restauration](docs/BACKUP_AND_RESTORE.md)
