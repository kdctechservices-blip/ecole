import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Send, CheckCircle2, Globe } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { enqueueOfflineOperation } from '../../lib/offlineDb';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { Evaluation, SchoolClass, Subject, Term } from '../../types/database';

interface GradeEntryRow {
  student_id: string;
  matricule: string;
  student_name: string;
  score: number | null;
  is_absent: number;
  appreciation: string | null;
  status: string;
}

export const GradesPage: React.FC = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canValidate = hasPermission(user?.roles, 'grades.validate');
  const canOverride = hasPermission(user?.roles, 'grades.publish_override');

  const [selectedEvalId, setSelectedEvalId] = useState<string>('');
  const [createOpen, setCreateOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { score: string; is_absent: boolean; appreciation: string }>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newEval, setNewEval] = useState({
    term_id: '',
    class_id: '',
    subject_id: '',
    title: '',
    eval_type: 'devoir',
    max_score: '20',
    weight: '1',
    eval_date: new Date().toISOString().slice(0, 10),
  });

  const { data: org } = useQuery({
    queryKey: ['organization'],
    queryFn: () =>
      apiFetch<{ activeYearId: string; terms: Term[]; classes: SchoolClass[]; subjects: Subject[] }>('/api/organization'),
  });

  const { data: evaluations = [] } = useQuery({
    queryKey: ['evaluations', org?.activeYearId],
    queryFn: () => apiFetch<Evaluation[]>(`/api/evaluations?yearId=${org?.activeYearId}`),
    enabled: Boolean(org?.activeYearId),
  });

  const activeEval = evaluations.find((e) => e.id === selectedEvalId) || evaluations[0];

  const { data: gradeData } = useQuery({
    queryKey: ['eval-grades', activeEval?.id],
    queryFn: () => apiFetch<{ evaluation: Evaluation; rows: GradeEntryRow[] }>(`/api/evaluations/${activeEval!.id}/grades`),
    enabled: Boolean(activeEval?.id),
  });

  useEffect(() => {
    if (!gradeData) return;
    const init: Record<string, { score: string; is_absent: boolean; appreciation: string }> = {};
    for (const r of gradeData.rows) {
      init[r.student_id] = {
        score: r.score !== null && r.score !== undefined ? String(r.score) : '',
        is_absent: Boolean(r.is_absent),
        appreciation: r.appreciation || '',
      };
    }
    setDrafts(init);
  }, [gradeData]);

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/evaluations', {
        method: 'POST',
        body: JSON.stringify({ ...newEval, academic_year_id: org?.activeYearId }),
      }),
    onSuccess: (res) => {
      setCreateOpen(false);
      setSelectedEvalId((res as { id: string }).id);
      void qc.invalidateQueries({ queryKey: ['evaluations'] });
    },
    onError: (err) => setError((err as Error).message),
  });

  const saveGrades = async (submit: boolean) => {
    if (!activeEval || !gradeData) return;
    setError(null);
    setFeedback(null);

    const entries = gradeData.rows.map((r) => {
      const d = drafts[r.student_id] || { score: '', is_absent: false, appreciation: '' };
      return {
        student_id: r.student_id,
        score: d.is_absent || d.score.trim() === '' ? null : Number(d.score),
        is_absent: d.is_absent,
        appreciation: d.appreciation,
      };
    });

    if (!navigator.onLine && !submit) {
      for (const item of entries) {
        await enqueueOfflineOperation('draft_grade', `Note brouillon ${activeEval.title}`, {
          evaluation_id: activeEval.id,
          ...item,
        });
      }
      setFeedback('Hors ligne : brouillons enregistrés dans la file locale pour synchronisation ultérieure.');
      return;
    }

    try {
      await apiFetch(`/api/evaluations/${activeEval.id}/grades/bulk`, {
        method: 'POST',
        body: JSON.stringify({ entries, submit }),
      });
      setFeedback(submit ? 'Notes soumises pour validation pédagogique.' : 'Brouillon enregistré en base.');
      void qc.invalidateQueries({ queryKey: ['eval-grades', activeEval.id] });
      void qc.invalidateQueries({ queryKey: ['evaluations'] });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const changeStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/api/evaluations/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      setFeedback('Statut de l’évaluation mis à jour.');
      void qc.invalidateQueries({ queryKey: ['evaluations'] });
      void qc.invalidateQueries({ queryKey: ['eval-grades'] });
    },
  });

  const isLocked = activeEval?.status === 'published' && !canOverride;

  return (
    <div>
      <PageHeader
        title="Notes & Évaluations"
        description="Saisie collective, gestion des absences (sans mise à zéro automatique), validation et publication."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouvelle évaluation
          </button>
        }
      />

      {feedback && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Evaluation Selector */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Évaluations ({evaluations.length})</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {evaluations.map((ev) => {
              const selected = activeEval?.id === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    setSelectedEvalId(ev.id);
                    setFeedback(null);
                    setError(null);
                  }}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    selected ? 'bg-blue-50 dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white truncate">{ev.title}</span>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">{ev.status}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {ev.class_name} · {ev.subject_name} · Coef. {ev.weight}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Grade Grid */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {activeEval ? (
            <>
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {activeEval.title} · {activeEval.class_name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {activeEval.subject_name} · Barème /{activeEval.max_score} · Statut : {activeEval.status}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isLocked && (
                    <>
                      <button
                        type="button"
                        onClick={() => void saveGrades(false)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Brouillon
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveGrades(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Soumettre
                      </button>
                    </>
                  )}
                  {canValidate && activeEval.status !== 'validated' && activeEval.status !== 'published' && (
                    <button
                      type="button"
                      onClick={() => changeStatusMut.mutate({ id: activeEval.id, status: 'validated' })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Valider
                    </button>
                  )}
                  {canValidate && activeEval.status === 'validated' && (
                    <button
                      type="button"
                      onClick={() => changeStatusMut.mutate({ id: activeEval.id, status: 'published' })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600 cursor-pointer"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Publier
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Élève</th>
                      <th className="px-4 py-2.5 font-medium w-28">Note /{activeEval.max_score}</th>
                      <th className="px-4 py-2.5 font-medium w-24">Absent</th>
                      <th className="px-4 py-2.5 font-medium">Appréciation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {gradeData?.rows.map((r) => {
                      const d = drafts[r.student_id] || { score: '', is_absent: false, appreciation: '' };
                      return (
                        <tr key={r.student_id}>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-slate-900 dark:text-white">{r.student_name}</p>
                            <p className="font-mono text-[11px] text-slate-500">{r.matricule}</p>
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="number"
                              step="0.25"
                              min={0}
                              max={activeEval.max_score}
                              disabled={isLocked || d.is_absent}
                              value={d.is_absent ? '' : d.score}
                              placeholder="—"
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [r.student_id]: { ...d, score: e.target.value },
                                }))
                              }
                              className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 font-mono tabular-nums text-xs disabled:opacity-40"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="checkbox"
                              disabled={isLocked}
                              checked={d.is_absent}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [r.student_id]: { ...d, is_absent: e.target.checked },
                                }))
                              }
                              className="rounded border-slate-300"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              disabled={isLocked}
                              value={d.appreciation}
                              placeholder="Observation…"
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [r.student_id]: { ...d, appreciation: e.target.value },
                                }))
                              }
                              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 text-xs"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-xs text-slate-500">
              Créez ou sélectionnez une évaluation pour saisir les notes.
            </div>
          )}
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Créer une évaluation">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-4 text-sm"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Titre (ex. Devoir n°2)</label>
            <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={newEval.title} onChange={(e) => setNewEval({ ...newEval, title: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Période</label>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={newEval.term_id} onChange={(e) => setNewEval({ ...newEval, term_id: e.target.value })}>
                <option value="">Choisir…</option>
                {org?.terms.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Classe</label>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={newEval.class_id} onChange={(e) => setNewEval({ ...newEval, class_id: e.target.value })}>
                <option value="">Choisir…</option>
                {org?.classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Matière</label>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={newEval.subject_id} onChange={(e) => setNewEval({ ...newEval, subject_id: e.target.value })}>
                <option value="">Choisir…</option>
                {org?.subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input type="date" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={newEval.eval_date} onChange={(e) => setNewEval({ ...newEval, eval_date: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={newEval.eval_type} onChange={(e) => setNewEval({ ...newEval, eval_type: e.target.value })}>
                <option value="devoir">Devoir</option>
                <option value="composition">Composition</option>
                <option value="interrogation">Interrogation</option>
                <option value="tp">TP</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Barème</label>
              <input type="number" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={newEval.max_score} onChange={(e) => setNewEval({ ...newEval, max_score: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pondération</label>
              <input type="number" step="0.5" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={newEval.weight} onChange={(e) => setNewEval({ ...newEval, weight: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Créer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
