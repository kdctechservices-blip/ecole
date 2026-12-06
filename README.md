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

## Documentation complémentaire

- [Rôles et Permissions RBAC](docs/ROLES_AND_PERMISSIONS.md)
- [Stratégie de Sauvegarde et Restauration](docs/BACKUP_AND_RESTORE.md)
