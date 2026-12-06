/**
 * EDUGEST — Intégration Supabase Storage
 *
 * Buckets privés (politiques RLS dans supabase/migrations/0002 et 0004) :
 *  - photos              : photos d'élèves (écriture : staff ; lecture : authentifiés)
 *  - student-documents   : pièces administratives élèves (lecture/écriture : staff, parents de l'élève)
 *  - staff-documents     : documents de personnel (lecture/écriture : admin/direction)
 *
 * Lorsque Supabase n'est pas configuré, les fonctions renvoient une erreur
 * explicite afin que l'appelant puisse basculer sur le mode SQLite/Express.
 */
import { supabase, isSupabaseConfigured } from './supabase';

export { isSupabaseConfigured };

export const STORAGE_BUCKETS = {
  photos: 'photos',
  studentDocuments: 'student-documents',
  staffDocuments: 'staff-documents',
} as const;

export interface UploadResult {
  path: string;
  fullUrl: string;
}

function assertConfigured(): void {
  if (!supabase) {
    throw new Error('Supabase Storage non configuré : variable VITE_SUPABASE_URL manquante.');
  }
}

function buildUrl(bucket: string, path: string): string {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return `${url}/storage/v1/object/${bucket}/${path}`;
}

/** Téléverse une photo d'élève (bucket `photos`, chemin students/{id}/photo.ext). */
export async function uploadStudentPhoto(studentId: string, file: File): Promise<UploadResult> {
  assertConfigured();
  const ext = file.name.split('.').pop()?.toLowerCase().slice(0, 4) || 'jpg';
  const path = `students/${studentId}/photo.${ext}`;
  const { error } = await supabase!.storage.from(STORAGE_BUCKETS.photos).upload(path, file, {
    cacheControl: '3600',
    upsert: true,
    contentType: file.type || 'image/jpeg',
  });
  if (error) throw new Error(error.message);
  return { path, fullUrl: buildUrl(STORAGE_BUCKETS.photos, path) };
}

/** Supprime la photo d'un élève. */
export async function deleteStudentPhoto(studentId: string): Promise<void> {
  assertConfigured();
  const { error } = await supabase!.storage.from(STORAGE_BUCKETS.photos).remove([
    `students/${studentId}/photo.jpg`,
    `students/${studentId}/photo.jpeg`,
    `students/${studentId}/photo.png`,
    `students/${studentId}/photo.webp`,
  ]);
  if (error) throw new Error(error.message);
}

/** Téléverse une pièce administrative élève (bucket `student-documents`). */
export async function uploadStudentDocument(
  studentId: string,
  docType: string,
  title: string,
  file: File
): Promise<UploadResult> {
  assertConfigured();
  const safeTitle = title.replace(/[^a-z0-9-_ ]/gi, '_').slice(0, 60);
  const path = `students/${studentId}/${docType}-${Date.now()}-${safeTitle}-${file.name}`;
  const { error } = await supabase!.storage
    .from(STORAGE_BUCKETS.studentDocuments)
    .upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type });
  if (error) throw new Error(error.message);
  return { path, fullUrl: buildUrl(STORAGE_BUCKETS.studentDocuments, path) };
}

/** Téléverse un justificatif d'absence (bucket `student-documents`). */
export async function uploadAbsenceJustification(
  studentId: string,
  file: File
): Promise<UploadResult> {
  return uploadStudentDocument(studentId, 'justification', file.name, file);
}

/** Télécharge un objet via une URL signée (expire après `expiresIn` secondes). */
export async function getSignedUrl(bucket: string, path: string, expiresIn = 3600): Promise<string> {
  assertConfigured();
  const { data, error } = await supabase!.storage
    .from(bucket)
    .createSignedUrl(path, expiresIn);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Génération d'URL signée impossible.");
  }
  return data.signedUrl;
}

/** Supprime un objet d'un bucket. */
export async function deleteObject(bucket: string, path: string): Promise<void> {
  assertConfigured();
  const { error } = await supabase!.storage.from(bucket).remove([path]);
  if (error) throw new Error(error.message);
}

/** URL publique d'une photo (bucket `photos` est lisible par les authentifiés via RLS). */
export function photoPublicUrl(studentId: string): string {
  return buildUrl(STORAGE_BUCKETS.photos, `students/${studentId}/photo.jpg`);
}
