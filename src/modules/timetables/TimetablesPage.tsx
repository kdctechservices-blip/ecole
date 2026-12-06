import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Printer, AlertCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { Room, SchoolClass, StaffMember, Subject, TimetableSlot } from '../../types/database';

const DAYS = [
  { id: 1, label: 'Lundi' },
  { id: 2, label: 'Mardi' },
  { id: 3, label: 'Mercredi' },
  { id: 4, label: 'Jeudi' },
  { id: 5, label: 'Vendredi' },
  { id: 6, label: 'Samedi' },
];

export const TimetablesPage: React.FC = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission(user?.roles, 'timetables.manage');

  const [viewMode, setViewMode] = useState<'class' | 'teacher' | 'room'>('class');
  const [filterId, setFilterId] = useState('');
  const [open, setOpen] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [slotForm, setSlotForm] = useState({
    class_id: '',
    day_of_week: '1',
    start_time: '08:00',
    end_time: '10:00',
    subject_id: '',
    teacher_staff_id: '',
    room_id: '',
  });

  const { data: org } = useQuery({
    queryKey: ['organization'],
    queryFn: () =>
      apiFetch<{ activeYearId: string; classes: SchoolClass[]; subjects: Subject[]; rooms: Room[] }>('/api/organization'),
  });

  const { data: staff = [] } = useQuery({
    queryKey: ['staff-list'],
    queryFn: () => apiFetch<StaffMember[]>('/api/staff'),
  });

  const { data: slots = [] } = useQuery({
    queryKey: ['timetables', org?.activeYearId],
    queryFn: () => apiFetch<TimetableSlot[]>(`/api/timetables?yearId=${org?.activeYearId}`),
    enabled: Boolean(org?.activeYearId),
  });

  const teachers = staff.filter((s) => s.staff_type === 'teacher');
  const activeFilterId =
    filterId ||
    (viewMode === 'class'
      ? org?.classes.find((c) => c.name === '3ème A')?.id || org?.classes[0]?.id || ''
      : viewMode === 'teacher'
      ? teachers[0]?.id || ''
      : org?.rooms[0]?.id || '');

  const filteredSlots = slots.filter((s) => {
    if (!activeFilterId) return true;
    if (viewMode === 'class') return s.class_id === activeFilterId;
    if (viewMode === 'teacher') return s.teacher_staff_id === activeFilterId;
    return s.room_id === activeFilterId;
  });

  const addSlotMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/timetables/slots', {
        method: 'POST',
        body: JSON.stringify({ ...slotForm, academic_year_id: org?.activeYearId }),
      }),
    onSuccess: () => {
      setConflictError(null);
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['timetables'] });
    },
    onError: (err) => setConflictError((err as Error).message),
  });

  const deleteSlotMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/timetables/slots/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['timetables'] }),
  });

  return (
    <div>
      <PageHeader
        title="Emplois du temps"
        description="Planification hebdomadaire avec détection automatique des conflits enseignants, salles et horaires."
        actions={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimer
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setConflictError(null);
                  setOpen(true);
                }}
                className="no-print inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Planifier un cours
              </button>
            )}
          </>
        }
      />

      <div className="no-print mb-5 flex flex-wrap items-center gap-3">
        <div className="flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {[
            { id: 'class', label: 'Par classe' },
            { id: 'teacher', label: 'Par enseignant' },
            { id: 'room', label: 'Par salle' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setViewMode(m.id as typeof viewMode);
                setFilterId('');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === m.id ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <select
          value={activeFilterId}
          onChange={(e) => setFilterId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          {viewMode === 'class' &&
            org?.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          {viewMode === 'teacher' &&
            teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
          {viewMode === 'room' &&
            org?.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {DAYS.map((day) => {
          const daySlots = filteredSlots.filter((s) => s.day_of_week === day.id);
          return (
            <div key={day.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                {day.label}
              </h3>
              <div className="mt-3 space-y-2.5">
                {daySlots.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">Aucun créneau planifié</p>
                ) : (
                  daySlots.map((sl) => (
                    <div key={sl.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold tabular-nums text-blue-900 dark:text-blue-400">
                          {sl.start_time} – {sl.end_time}
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => deleteSlotMut.mutate(sl.id)}
                            className="no-print text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Supprimer le créneau"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 font-semibold text-slate-900 dark:text-white">{sl.subject_name}</p>
                      <p className="mt-0.5 text-slate-500">
                        {sl.class_name} · {sl.teacher_name} · {sl.room_name}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Planifier un créneau" subtitle="Vérification automatique des conflits enseignants, salles et classes.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addSlotMut.mutate();
          }}
          className="space-y-4 text-sm"
        >
          {conflictError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{conflictError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Classe</label>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={slotForm.class_id} onChange={(e) => setSlotForm({ ...slotForm, class_id: e.target.value })}>
                <option value="">Choisir…</option>
                {org?.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Jour</label>
              <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={slotForm.day_of_week} onChange={(e) => setSlotForm({ ...slotForm, day_of_week: e.target.value })}>
                {DAYS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Début</label>
              <input type="time" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={slotForm.start_time} onChange={(e) => setSlotForm({ ...slotForm, start_time: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fin</label>
              <input type="time" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={slotForm.end_time} onChange={(e) => setSlotForm({ ...slotForm, end_time: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Matière</label>
            <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={slotForm.subject_id} onChange={(e) => setSlotForm({ ...slotForm, subject_id: e.target.value })}>
              <option value="">Choisir…</option>
              {org?.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Enseignant</label>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={slotForm.teacher_staff_id} onChange={(e) => setSlotForm({ ...slotForm, teacher_staff_id: e.target.value })}>
                <option value="">Choisir…</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Salle</label>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={slotForm.room_id} onChange={(e) => setSlotForm({ ...slotForm, room_id: e.target.value })}>
                <option value="">Choisir…</option>
                {org?.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Ajouter le créneau</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
