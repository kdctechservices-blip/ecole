import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, Eye, Plus, Search, ArrowRightLeft, Archive, FileText, Pencil, RotateCcw, GraduationCap } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { exportToCsv, generateCertificatePdf } from '../../lib/pdf';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { AcademicYear, SchoolClass, Student } from '../../types/database';

const studentSchema = z.object({
  first_name: z.string().min(2, 'Prénom requis'),
  last_name: z.string().min(2, 'Nom requis'),
  date_of_birth: z.string().min(4, 'Date de naissance requise'),
  place_of_birth: z.string().optional(),
  gender: z.enum(['M', 'F']),
  class_id: z.string().min(1, 'Classe requise'),
  address: z.string().optional(),
  emergency_contact_name: z.string().optional(),
  emergency_contact_phone: z.string().optional(),
});

type StudentFormValues = z.infer<typeof studentSchema>;

interface StudentDetailResponse {
  student: Student;
  enrollments: Array<{ id: string; year_label: string; class_name: string; status: string; enrollment_date: string }>;
  guardians: Array<{ id: string; full_name: string; relationship: string; phone: string; email: string | null }>;
  grades: Array<{ id: string; eval_title: string; subject_name: string; score: number | null; max_score: number; is_absent: number }>;
  attendance: Array<{ id: string; attendance_date: string; status: string; notes: string | null }>;
  fees: Array<{ id: string; label: string; gross_amount: number; discount_amount: number; status: string }>;
}

export const StudentsPage: React.FC = () => {
  const { user, settings } = useAuth();
  const qc = useQueryClient();
  const canWrite = hasPermission(user?.roles, 'students.write');

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [createOpen, setCreateOpen] = useState(false);
  const [editStudent, setEditStudent] = useState<Student | null>(null);
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    date_of_birth: '',
    place_of_birth: '',
    gender: 'M' as 'M' | 'F',
    address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    status: 'active' as Student['status'],
  });
  const [enrollStudent, setEnrollStudent] = useState<Student | null>(null);
  const [enrollTargetYearId, setEnrollTargetYearId] = useState('');
  const [enrollTargetClassId, setEnrollTargetClassId] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [transferStudent, setTransferStudent] = useState<Student | null>(null);
  const [newClassId, setNewClassId] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: org } = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<{ years: AcademicYear[]; activeYearId: string; classes: SchoolClass[] }>('/api/organization'),
  });

  const activeYearId = org?.activeYearId || '';
  const activeYearLabel = org?.years.find((y) => y.id === activeYearId)?.label || '2025-2026';

  const { data: students = [], isLoading } = useQuery({
    queryKey: ['students', activeYearId, search, classFilter, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (activeYearId) params.set('yearId', activeYearId);
      if (search) params.set('search', search);
      if (classFilter) params.set('classId', classFilter);
      if (statusFilter) params.set('status', statusFilter);
      return apiFetch<Student[]>(`/api/students?${params.toString()}`);
    },
    enabled: Boolean(activeYearId),
  });

  const { data: detail } = useQuery({
    queryKey: ['student-detail', detailId],
    queryFn: () => apiFetch<StudentDetailResponse>(`/api/students/${detailId}/detail`),
    enabled: Boolean(detailId),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<StudentFormValues>({
    resolver: zodResolver(studentSchema),
    defaultValues: { gender: 'M' },
  });

  const createMut = useMutation({
    mutationFn: (values: StudentFormValues) =>
      apiFetch('/api/students', {
        method: 'POST',
        body: JSON.stringify({ ...values, academic_year_id: activeYearId }),
      }),
    onSuccess: () => {
      setCreateOpen(false);
      reset();
      setActionError(null);
      void qc.invalidateQueries({ queryKey: ['students'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const transferMut = useMutation({
    mutationFn: ({ id, targetClassId }: { id: string; targetClassId: string }) =>
      apiFetch(`/api/students/${id}/transfer`, {
        method: 'POST',
        body: JSON.stringify({ academic_year_id: activeYearId, new_class_id: targetClassId }),
      }),
    onSuccess: () => {
      setTransferStudent(null);
      void qc.invalidateQueries({ queryKey: ['students'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const archiveMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/students/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['students'] });
    },
  });

  const restoreMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/students/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['students'] });
    },
  });

  const updateMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/students/${editStudent!.id}`, {
        method: 'PUT',
        body: JSON.stringify(editForm),
      }),
    onSuccess: () => {
      setEditStudent(null);
      setActionError(null);
      void qc.invalidateQueries({ queryKey: ['students'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const reenrollMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/students/${enrollStudent!.id}/enroll`, {
        method: 'POST',
        body: JSON.stringify({
          academic_year_id: enrollTargetYearId,
          class_id: enrollTargetClassId,
          enrollment_type: 're_enrollment',
        }),
      }),
    onSuccess: () => {
      setEnrollStudent(null);
      setActionError(null);
      void qc.invalidateQueries({ queryKey: ['students'] });
    },
    onError: (err) => setActionError((err as Error).message),
  });

  const handleExport = () => {
    exportToCsv(
      `eleves_${activeYearLabel}.csv`,
      ['Matricule', 'Nom', 'Prénom', 'Sexe', 'Date naissance', 'Classe', 'Cycle', 'Solde dû', 'Statut'],
      students.map((s) => [
        s.matricule,
        s.last_name,
        s.first_name,
        s.gender,
        s.date_of_birth,
        s.class_name,
        s.cycle_name,
        s.balance_due ?? 0,
        s.status,
      ])
    );
  };

  return (
    <div>
      <PageHeader
        title="Gestion des Élèves"
        description="Inscriptions, attribution automatique de matricule, fiches complètes, changements de classe et exports."
        actions={
          <>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Exporter CSV
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setActionError(null);
                  setCreateOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Inscrire un élève
              </button>
            )}
          </>
        }
      />

      {actionError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {actionError}
        </div>
      )}

      {/* Search & Filters */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom ou matricule…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          <option value="">Toutes les classes</option>
          {org?.classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          <option value="">Tous les statuts</option>
          <option value="active">Actifs</option>
          <option value="archived">Archivés</option>
          <option value="transferred">Transférés</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Matricule</th>
                <th className="px-4 py-3 font-medium">Nom & Prénom</th>
                <th className="px-4 py-3 font-medium">Classe / Cycle</th>
                <th className="px-4 py-3 font-medium">Contact urgence</th>
                <th className="px-4 py-3 font-medium text-right">Solde dû</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">Chargement des dossiers élèves…</td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">Aucun élève ne correspond aux filtres sélectionnés.</td>
                </tr>
              ) : (
                students.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {st.matricule}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {st.last_name.toUpperCase()} {st.first_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {st.gender === 'F' ? 'Fille' : 'Garçon'} · Né(e) le {st.date_of_birth}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {st.class_name || 'Non affecté'} · {st.cycle_name || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {st.emergency_contact_phone || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                      <span className={(st.balance_due || 0) > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                        {(st.balance_due || 0).toLocaleString('fr-FR')} {settings?.currency || 'FCFA'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailId(st.id)}
                          className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Fiche complète"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {settings && (
                          <button
                            type="button"
                            onClick={() => generateCertificatePdf(st, settings, activeYearLabel)}
                            className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Certificat de scolarité PDF"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canWrite && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditStudent(st);
                                setEditForm({
                                  first_name: st.first_name,
                                  last_name: st.last_name,
                                  date_of_birth: st.date_of_birth,
                                  place_of_birth: st.place_of_birth || '',
                                  gender: st.gender,
                                  address: st.address || '',
                                  emergency_contact_name: st.emergency_contact_name || '',
                                  emergency_contact_phone: st.emergency_contact_phone || '',
                                  status: st.status,
                                });
                              }}
                              className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Modifier le dossier"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTransferStudent(st);
                                setNewClassId(st.class_id || '');
                              }}
                              className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Changer de classe"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEnrollStudent(st);
                                setEnrollTargetYearId(activeYearId);
                                setEnrollTargetClassId(st.class_id || org?.classes[0]?.id || '');
                              }}
                              className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="Réinscrire / Promouvoir"
                            >
                              <GraduationCap className="h-3.5 w-3.5" />
                            </button>
                            {st.status === 'active' ? (
                              <button
                                type="button"
                                onClick={() => archiveMut.mutate(st.id)}
                                className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                title="Archiver"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => restoreMut.mutate(st.id)}
                                className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                title="Réactiver l’élève"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Student Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Inscrire un nouvel élève" subtitle="Le matricule est généré automatiquement à l’enregistrement.">
        <form onSubmit={handleSubmit((vals) => createMut.mutate(vals))} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nom</label>
              <input {...register('last_name')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
              {errors.last_name && <p className="text-xs text-red-600 mt-1">{errors.last_name.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Prénom</label>
              <input {...register('first_name')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
              {errors.first_name && <p className="text-xs text-red-600 mt-1">{errors.first_name.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Date de naissance</label>
              <input type="date" {...register('date_of_birth')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Lieu de naissance</label>
              <input {...register('place_of_birth')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Sexe</label>
              <select {...register('gender')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                <option value="M">Masculin</option>
                <option value="F">Féminin</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Classe d’affectation ({activeYearLabel})</label>
            <select {...register('class_id')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
              <option value="">Sélectionner une classe…</option>
              {org?.classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.cycle_name})</option>
              ))}
            </select>
            {errors.class_id && <p className="text-xs text-red-600 mt-1">{errors.class_id.message}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Contact d’urgence (nom)</label>
              <input {...register('emergency_contact_name')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Téléphone d’urgence</label>
              <input {...register('emergency_contact_phone')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Adresse</label>
            <input {...register('address')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer">
              Annuler
            </button>
            <button type="submit" disabled={createMut.isPending} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer">
              {createMut.isPending ? 'Inscription…' : 'Enregistrer l’élève'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Class Modal */}
      <Modal open={transferStudent !== null} onClose={() => setTransferStudent(null)} title="Changer de classe">
        {transferStudent && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Élève : <strong>{transferStudent.first_name} {transferStudent.last_name}</strong> ({transferStudent.matricule})
            </p>
            <select
              value={newClassId}
              onChange={(e) => setNewClassId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              {org?.classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferStudent(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                onClick={() => transferMut.mutate({ id: transferStudent.id, targetClassId: newClassId })}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                Confirmer le transfert
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Student Modal */}
      <Modal open={editStudent !== null} onClose={() => setEditStudent(null)} title="Modifier la fiche élève">
        {editStudent && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMut.mutate();
            }}
            className="space-y-4 text-sm"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Nom</label>
                <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={editForm.last_name} onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Prénom</label>
                <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={editForm.first_name} onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Naissance</label>
                <input type="date" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={editForm.date_of_birth} onChange={(e) => setEditForm({ ...editForm, date_of_birth: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Lieu</label>
                <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={editForm.place_of_birth} onChange={(e) => setEditForm({ ...editForm, place_of_birth: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Sexe</label>
                <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={editForm.gender} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value as 'M' | 'F' })}>
                  <option value="M">Masculin</option>
                  <option value="F">Féminin</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Contact urgence</label>
                <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={editForm.emergency_contact_name} onChange={(e) => setEditForm({ ...editForm, emergency_contact_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Téléphone urgence</label>
                <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={editForm.emergency_contact_phone} onChange={(e) => setEditForm({ ...editForm, emergency_contact_phone: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Adresse</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditStudent(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
              <button type="submit" disabled={updateMut.isPending} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Enregistrer</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Re-enroll / Promote Student Modal */}
      <Modal open={enrollStudent !== null} onClose={() => setEnrollStudent(null)} title="Réinscription / Promotion annuelle">
        {enrollStudent && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reenrollMut.mutate();
            }}
            className="space-y-4 text-sm"
          >
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Élève : <strong>{enrollStudent.first_name} {enrollStudent.last_name}</strong> ({enrollStudent.matricule})
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Année scolaire cible</label>
              <select required value={enrollTargetYearId} onChange={(e) => setEnrollTargetYearId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                {org?.years.filter((y) => y.status !== 'closed').map((y) => (
                  <option key={y.id} value={y.id}>{y.label} ({y.status === 'active' ? 'Active' : 'Brouillon'})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Classe cible</label>
              <select required value={enrollTargetClassId} onChange={(e) => setEnrollTargetClassId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                {org?.classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEnrollStudent(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
              <button type="submit" disabled={reenrollMut.isPending} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Valider la réinscription</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Student Detail Modal */}
      <Modal
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        title={detail ? `${detail.student.first_name} ${detail.student.last_name}` : 'Fiche élève'}
        subtitle={detail ? `Matricule ${detail.student.matricule} · Né(e) le ${detail.student.date_of_birth}` : undefined}
        maxWidthClass="max-w-3xl"
      >
        {detail && (
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white mb-1">Responsables légaux</p>
                {detail.guardians.length === 0 ? (
                  <p className="text-slate-500">Aucun parent rattaché.</p>
                ) : (
                  detail.guardians.map((g) => (
                    <p key={g.id} className="text-slate-600 dark:text-slate-300">
                      {g.full_name} ({g.relationship}) · {g.phone}
                    </p>
                  ))
                )}
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white mb-1">Parcours & Inscriptions</p>
                {detail.enrollments.map((en) => (
                  <p key={en.id} className="text-slate-600 dark:text-slate-300">
                    {en.year_label} · {en.class_name} ({en.status})
                  </p>
                ))}
              </div>
            </div>

            <div>
              <p className="font-semibold text-slate-900 dark:text-white mb-2">Dernières notes</p>
              {detail.grades.length === 0 ? (
                <p className="text-slate-500">Aucune note enregistrée.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {detail.grades.slice(0, 8).map((g) => (
                    <div key={g.id} className="flex justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2">
                      <span>{g.subject_name} · {g.eval_title}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {g.is_absent ? 'Absent' : g.score !== null ? `${g.score}/${g.max_score}` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="font-semibold text-slate-900 dark:text-white mb-2">Situation financière</p>
              {detail.fees.map((f) => (
                <div key={f.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>{f.label}</span>
                  <span className="font-mono tabular-nums">
                    {(f.gross_amount - f.discount_amount).toLocaleString('fr-FR')} {settings?.currency || 'FCFA'} · {f.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
