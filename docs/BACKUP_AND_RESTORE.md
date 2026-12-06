# Stratégie de Sauvegarde et Restauration — EDUGEST

## 1. Sauvegarde de la base relationnelle PostgreSQL / Supabase

- **Sauvegardes automatiques quotidiennes (PITR / Snapshots)** via Supabase Cloud ou `pg_dump` planifié :
  ```bash
  pg_dump --format=custom --no-owner --dbname="$SUPABASE_DB_URL" --file="edugest_$(date +%F).dump"
  ```
- **Export applicatif JSON** disponible depuis **Paramètres → Sauvegarde JSON** (`GET /api/backup/export`).
- **Conservation des années clôturées** : une année clôturée passe en statut `closed` et déclenche une protection SQL (`trg_protect_closed_*`) empêchant toute altération des inscriptions, notes et paiements historiques.

## 2. Sauvegarde séparée des fichiers (Supabase Storage)

Les buckets privés (`student-documents`, `staff-documents`) doivent être sauvegardés indépendamment de la base SQL via synchronisation S3/CLI vers un coffre chiffré hors site.

## 3. Procédure de restauration testée

1. Provisionner une base vierge cible et restaurer le dump :
   ```bash
   pg_restore --clean --if-exists --dbname="$TARGET_DB_URL" edugest_YYYY-MM-DD.dump
   ```
2. Vérifier l’intégrité des tables critiques (`students`, `enrollments`, `grades`, `payments`, `audit_logs`).
3. Restaurer les objets Storage et vérifier la génération d’URL signées temporaires.
