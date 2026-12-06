import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Lock, CheckCircle2, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { AcademicYear, Cycle, Level, Room, SchoolClass, StaffMember, Subject, Term } from '../../types/database';

interface OrgPayload {
  years: AcademicYear[];
  activeYearId: string;
  terms: Term[];
  cycles: Cycle[];
  levels: Level[];
  rooms: Room[];
  classes: SchoolClass[];
  subjects: Subject[];
  classSubjects: Array<{ id: string; class_id: string; class_name: string; subject_name: string; subject_code: string; coefficient: number; weekly_hours: number }>;
  teacherAssignments: Array<{ id: string; teacher_name: string; class_name: string; subject_name: string }>;
}

export const OrganizationPage: React.FC = () => {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'years' | 'classes' | 'subjects' | 'assignments'>('classes');
  const [yearFilter, setYearFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<'year' | 'class' | 'subject' | 'room' | 'term' | 'assignment' | 'class_subject' | null>(null);

  const [formState, setFormState] = useState<Record<string, string>>({});

  const { data } = useQuery({
    queryKey: ['organization', yearFilter],
    queryFn: () => apiFetch<OrgPayload>(`/api/organization${yearFilter ? `?yearId=${yearFilter}` : ''}`),
  });

  const { data: staffList } = useQuery({
    queryKey: ['staff-list'],
    queryFn: () => apiFetch<StaffMember[]>('/api/staff'),
  });

  const activeYearId = yearFilter || data?.activeYearId || '';
  const selectedYear = data?.years.find((y) => y.id === activeYearId);
  const isYearClosed = selectedYear?.status === 'closed';

  const mutate = useMutation({
    mutationFn: async ({ url, body }: { url: string; body?: Record<string, unknown> }) => {
      return apiFetch(url, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
    },
    onSuccess: () => {
      setError(null);
      setModal(null);
      setFormState({});
      void qc.invalidateQueries({ queryKey: ['organization'] });
    },
    onError: (err) => setError((err as Error).message),
  });

  const deleteAssignmentMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/organization/teacher-assignments/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['organization'] }),
  });

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (modal === 'year') {
      mutate.mutate({ url: '/api/organization/years', body: formState });
    } else if (modal === 'term') {
      mutate.mutate({ url: '/api/organization/terms', body: { ...formState, academic_year_id: activeYearId } });
    } else if (modal === 'class') {
      mutate.mutate({ url: '/api/organization/classes', body: { ...formState, academic_year_id: activeYearId } });
    } else if (modal === 'subject') {
      mutate.mutate({ url: '/api/organization/subjects', body: formState });
    } else if (modal === 'room') {
      mutate.mutate({ url: '/api/organization/rooms', body: formState });
    } else if (modal === 'class_subject') {
      mutate.mutate({ url: '/api/organization/class-subjects', body: formState });
    } else if (modal === 'assignment') {
      mutate.mutate({ url: '/api/organization/teacher-assignments', body: { ...formState, academic_year_id: activeYearId } });
    }
  };

  return (
    <div>
      <PageHeader
        title="Organisation Scolaire"
        description="Années scolaires, périodes, cycles, classes, salles, matières et affectations pédagogiques."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={activeYearId}
              onChange={(e) => setYearFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
            >
              {data?.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label} ({y.status === 'active' ? 'Active' : y.status === 'closed' ? 'Clôturée' : 'Brouillon'})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setModal(tab === 'years' ? 'year' : tab === 'subjects' ? 'subject' : tab === 'assignments' ? 'assignment' : 'class');
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter
            </button>
          </div>
        }
      />

      {isYearClosed && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Cette année scolaire est clôturée : ses données historiques sont protégées en lecture seule.</span>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>
      )}

      <div className="mb-6 flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 w-fit border border-slate-200 dark:border-slate-800">
        {[
          { id: 'classes', label: 'Classes & Salles' },
          { id: 'subjects', label: 'Matières & Coefficients' },
          { id: 'assignments', label: 'Affectations Enseignants' },
          { id: 'years', label: 'Années & Trimestres' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.id ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'classes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Classes de l’année ({data?.classes.length || 0})</h2>
              <button
                type="button"
                disabled={isYearClosed}
                onClick={() => setModal('class')}
                className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline disabled:opacity-40 cursor-pointer"
              >
                + Nouvelle classe
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Classe</th>
                    <th className="px-4 py-2.5 font-medium">Cycle / Niveau</th>
                    <th className="px-4 py-2.5 font-medium">Salle</th>
                    <th className="px-4 py-2.5 font-medium text-right">Effectif / Cap.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data?.classes.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{c.name}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {c.cycle_name} · {c.level_name}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{c.room_name || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {c.student_count ?? 0} / {c.capacity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Salles ({data?.rooms.length || 0})</h2>
              <button type="button" onClick={() => setModal('room')} className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline cursor-pointer">
                + Salle
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data?.rooms.map((r) => (
                <div key={r.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{r.name}</p>
                    <p className="text-slate-500">{r.code} · {r.building || 'Campus'}</p>
                  </div>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">{r.capacity} pl.</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Matières du catalogue</h2>
              <button type="button" onClick={() => setModal('subject')} className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline cursor-pointer">
                + Matière
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data?.subjects.map((s) => (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{s.name}</p>
                    <p className="text-slate-500">{s.code} · {s.category}</p>
                  </div>
                  <span className="font-mono tabular-nums">Coef. {s.default_coefficient}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Coefficients par classe</h2>
              <button
                type="button"
                disabled={isYearClosed}
                onClick={() => setModal('class_subject')}
                className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline disabled:opacity-40 cursor-pointer"
              >
                + Configurer coefficient
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Classe</th>
                    <th className="px-4 py-2.5 font-medium">Matière</th>
                    <th className="px-4 py-2.5 font-medium text-right">Coef.</th>
                    <th className="px-4 py-2.5 font-medium text-right">H/sem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data?.classSubjects.map((cs) => (
                    <tr key={cs.id}>
                      <td className="px-4 py-2.5 font-medium">{cs.class_name}</td>
                      <td className="px-4 py-2.5">{cs.subject_name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{cs.coefficient}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{cs.weekly_hours}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Affectations Enseignants — Classes — Matières</h2>
            <button type="button" onClick={() => setModal('assignment')} className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline cursor-pointer">
              + Affecter un enseignant
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Enseignant</th>
                  <th className="px-5 py-2.5 font-medium">Classe</th>
                  <th className="px-5 py-2.5 font-medium">Matière</th>
                  <th className="px-5 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data?.teacherAssignments.map((ta) => (
                  <tr key={ta.id}>
                    <td className="px-5 py-2.5 font-medium">{ta.teacher_name}</td>
                    <td className="px-5 py-2.5">{ta.class_name}</td>
                    <td className="px-5 py-2.5">{ta.subject_name}</td>
                    <td className="px-5 py-2.5 text-right">
                      {!isYearClosed && (
                        <button
                          type="button"
                          onClick={() => deleteAssignmentMut.mutate(ta.id)}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Retirer l’affectation"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'years' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Années scolaires</h2>
              <button type="button" onClick={() => setModal('year')} className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline cursor-pointer">
                + Nouvelle année
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data?.years.map((y) => (
                <div key={y.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{y.label}</p>
                    <p className="text-slate-500 font-mono tabular-nums">{y.start_date} → {y.end_date}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {y.status === 'active' ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Active
                        </span>
                        <button
                          type="button"
                          onClick={() => mutate.mutate({ url: `/api/organization/years/${y.id}/close` })}
                          className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Clôturer
                        </button>
                      </>
                    ) : y.status === 'closed' ? (
                      <span className="text-slate-500">Clôturée (archivée)</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => mutate.mutate({ url: `/api/organization/years/${y.id}/activate` })}
                        className="rounded-md bg-blue-900 px-2.5 py-1 text-xs text-white hover:bg-blue-800 cursor-pointer"
                      >
                        Activer
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Périodes / Trimestres</h2>
              <button
                type="button"
                disabled={isYearClosed}
                onClick={() => setModal('term')}
                className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline disabled:opacity-40 cursor-pointer"
              >
                + Période
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data?.terms.map((t) => (
                <div key={t.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{t.name} ({t.code})</p>
                    <p className="text-slate-500 font-mono tabular-nums">{t.start_date} → {t.end_date}</p>
                  </div>
                  <span className="text-slate-500">Ordre #{t.order_index}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={
          modal === 'year'
            ? 'Nouvelle année scolaire'
            : modal === 'term'
            ? 'Nouvelle période'
            : modal === 'class'
            ? 'Créer une classe'
            : modal === 'subject'
            ? 'Nouvelle matière'
            : modal === 'room'
            ? 'Nouvelle salle'
            : modal === 'class_subject'
            ? 'Configurer un coefficient par classe'
            : 'Affecter un enseignant'
        }
      >
        <form onSubmit={submitForm} className="space-y-4 text-sm">
          {modal === 'year' && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1">Libellé (ex. 2026-2027)</label>
                <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.label || ''} onChange={(e) => setFormState({ ...formState, label: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Date début</label>
                  <input type="date" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.start_date || ''} onChange={(e) => setFormState({ ...formState, start_date: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Date fin</label>
                  <input type="date" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.end_date || ''} onChange={(e) => setFormState({ ...formState, end_date: e.target.value })} />
                </div>
              </div>
            </>
          )}

          {modal === 'term' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Nom (ex. 1er Semestre)</label>
                  <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.name || ''} onChange={(e) => setFormState({ ...formState, name: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Code (ex. S1)</label>
                  <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.code || ''} onChange={(e) => setFormState({ ...formState, code: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input type="date" required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.start_date || ''} onChange={(e) => setFormState({ ...formState, start_date: e.target.value })} />
                <input type="date" required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.end_date || ''} onChange={(e) => setFormState({ ...formState, end_date: e.target.value })} />
              </div>
            </>
          )}

          {modal === 'class' && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1">Nom de la classe (ex. 4ème B)</label>
                <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.name || ''} onChange={(e) => setFormState({ ...formState, name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Niveau</label>
                <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={formState.level_id || ''} onChange={(e) => setFormState({ ...formState, level_id: e.target.value })}>
                  <option value="">Choisir un niveau…</option>
                  {data?.levels.map((l) => (
                    <option key={l.id} value={l.id}>{l.cycle_name} — {l.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Salle</label>
                  <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={formState.room_id || ''} onChange={(e) => setFormState({ ...formState, room_id: e.target.value })}>
                    <option value="">Aucune</option>
                    {data?.rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Capacité</label>
                  <input type="number" min={5} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.capacity || '35'} onChange={(e) => setFormState({ ...formState, capacity: e.target.value })} />
                </div>
              </div>
            </>
          )}

          {modal === 'subject' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Code (ex. PHILO)</label>
                  <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.code || ''} onChange={(e) => setFormState({ ...formState, code: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Coefficient par défaut</label>
                  <input type="number" step="0.5" min="0.5" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.default_coefficient || '2'} onChange={(e) => setFormState({ ...formState, default_coefficient: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Intitulé</label>
                <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.name || ''} onChange={(e) => setFormState({ ...formState, name: e.target.value })} />
              </div>
            </>
          )}

          {modal === 'room' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Code (ex. S301)</label>
                  <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.code || ''} onChange={(e) => setFormState({ ...formState, code: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Capacité</label>
                  <input type="number" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.capacity || '35'} onChange={(e) => setFormState({ ...formState, capacity: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nom de la salle</label>
                <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.name || ''} onChange={(e) => setFormState({ ...formState, name: e.target.value })} />
              </div>
            </>
          )}

          {modal === 'class_subject' && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1">Classe</label>
                <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={formState.class_id || ''} onChange={(e) => setFormState({ ...formState, class_id: e.target.value })}>
                  <option value="">Choisir…</option>
                  {data?.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Matière</label>
                <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={formState.subject_id || ''} onChange={(e) => setFormState({ ...formState, subject_id: e.target.value })}>
                  <option value="">Choisir…</option>
                  {data?.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Coefficient</label>
                  <input type="number" step="0.5" min="0.5" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.coefficient || '2'} onChange={(e) => setFormState({ ...formState, coefficient: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Heures / semaine</label>
                  <input type="number" step="0.5" min="1" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={formState.weekly_hours || '3'} onChange={(e) => setFormState({ ...formState, weekly_hours: e.target.value })} />
                </div>
              </div>
            </>
          )}

          {modal === 'assignment' && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1">Enseignant</label>
                <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={formState.staff_id || ''} onChange={(e) => setFormState({ ...formState, staff_id: e.target.value })}>
                  <option value="">Choisir…</option>
                  {staffList?.filter((s) => s.staff_type === 'teacher').map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Classe</label>
                <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={formState.class_id || ''} onChange={(e) => setFormState({ ...formState, class_id: e.target.value })}>
                  <option value="">Choisir…</option>
                  {data?.classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Matière</label>
                <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={formState.subject_id || ''} onChange={(e) => setFormState({ ...formState, subject_id: e.target.value })}>
                  <option value="">Choisir…</option>
                  {data?.subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer">
              Annuler
            </button>
            <button type="submit" disabled={mutate.isPending} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer">
              {mutate.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
