import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { enqueueOfflineOperation } from '../../lib/offlineDb';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { AttendanceRecord, DisciplinaryAction, SchoolClass, Student } from '../../types/database';

export const AttendancePage: React.FC = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canJustify = hasPermission(user?.roles, 'attendance.justify');
  const canDiscipline = hasPermission(user?.roles, 'discipline.manage');

  const [tab, setTab] = useState<'rollcall' | 'history' | 'discipline'>('rollcall');
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [period, setPeriod] = useState('Matinée');
  const [statuses, setStatuses] = useState<Record<string, 'present' | 'absent' | 'late'>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [discOpen, setDiscOpen] = useState(false);
  const [discForm, setDiscForm] = useState({ student_id: '', incident_date: new Date().toISOString().slice(0, 10), category: 'Comportement', severity: 'medium', description: '', sanction: '' });

  const { data: org } = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<{ activeYearId: string; classes: SchoolClass[] }>('/api/organization'),
  });

  const activeClassId = classId || org?.classes.find((c) => c.name === '3ème A')?.id || org?.classes[0]?.id || '';

  const { data: students = [] } = useQuery({
    queryKey: ['students-class', activeClassId, org?.activeYearId],
    queryFn: () => apiFetch<Student[]>(`/api/students?yearId=${org?.activeYearId}&classId=${activeClassId}`),
    enabled: Boolean(activeClassId && org?.activeYearId),
  });

  const { data: history = [] } = useQuery({
    queryKey: ['attendance-history', activeClassId],
    queryFn: () => apiFetch<AttendanceRecord[]>(`/api/attendance?classId=${activeClassId}`),
    enabled: Boolean(activeClassId),
  });

  const { data: discipline = [] } = useQuery({
    queryKey: ['discipline'],
    queryFn: () => apiFetch<DisciplinaryAction[]>('/api/discipline'),
  });

  const saveRollCall = async () => {
    if (!org?.activeYearId || !activeClassId) return;
    setFeedback(null);
    const records = students.map((s) => ({
      student_id: s.id,
      status: statuses[s.id] || 'present',
      minutes_late: statuses[s.id] === 'late' ? 10 : 0,
      client_op_id: crypto.randomUUID(),
    }));

    if (!navigator.onLine) {
      for (const r of records) {
        await enqueueOfflineOperation('attendance', `Appel ${date} (${period})`, {
          academic_year_id: org.activeYearId,
          class_id: activeClassId,
          attendance_date: date,
          period_label: period,
          ...r,
        });
      }
      setFeedback('Hors ligne : appel enregistré dans la file de synchronisation locale.');
      return;
    }

    await apiFetch('/api/attendance/bulk', {
      method: 'POST',
      body: JSON.stringify({
        academic_year_id: org.activeYearId,
        class_id: activeClassId,
        attendance_date: date,
        period_label: period,
        records,
      }),
    });
    setFeedback(`Appel enregistré pour ${records.length} élève(s).`);
    void qc.invalidateQueries({ queryKey: ['attendance-history'] });
  };

  const justifyMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/attendance/${id}/justify`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Justificatif parental validé', approve: true }),
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['attendance-history'] }),
  });

  const discMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/discipline', {
        method: 'POST',
        body: JSON.stringify({ ...discForm, academic_year_id: org?.activeYearId, parent_notified: true }),
      }),
    onSuccess: () => {
      setDiscOpen(false);
      void qc.invalidateQueries({ queryKey: ['discipline'] });
    },
  });

  return (
    <div>
      <PageHeader
        title="Absences, Retards & Discipline"
        description="Appel rapide adapté aux téléphones (avec file hors-ligne), justifications et suivi disciplinaire."
        actions={
          canDiscipline && (
            <button
              type="button"
              onClick={() => setDiscOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Signaler un incident
            </button>
          )
        }
      />

      {feedback && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {[
            { id: 'rollcall', label: 'Appel rapide' },
            { id: 'history', label: 'Historique & Justifications' },
            { id: 'discipline', label: 'Discipline' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === t.id ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          value={activeClassId}
          onChange={(e) => setClassId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          {org?.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {tab === 'rollcall' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs">
              <option value="Matinée">Matinée</option>
              <option value="Après-midi">Après-midi</option>
              <option value="Journée">Journée</option>
            </select>
            <button
              type="button"
              onClick={() => void saveRollCall()}
              className="ml-auto inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              Valider l’appel
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {students.map((st) => {
              const cur = statuses[st.id] || 'present';
              return (
                <div key={st.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{st.first_name} {st.last_name}</p>
                    <p className="font-mono text-xs text-slate-500">{st.matricule}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'present', label: 'Présent', active: 'bg-emerald-700 text-white' },
                      { id: 'late', label: 'Retard', active: 'bg-amber-600 text-white' },
                      { id: 'absent', label: 'Absent', active: 'bg-red-700 text-white' },
                    ].map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setStatuses((prev) => ({ ...prev, [st.id]: b.id as 'present' | 'absent' | 'late' }))}
                        className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          cur === b.id ? b.active + ' border-transparent' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Date / Séance</th>
                <th className="px-4 py-3 font-medium">Élève</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-3 font-mono tabular-nums">{h.attendance_date} · {h.period_label}</td>
                  <td className="px-4 py-3 font-medium">{h.student_name}</td>
                  <td className="px-4 py-3">
                    {h.status === 'absent' ? 'Absent' : h.status === 'late' ? `Retard (${h.minutes_late} min)` : h.status === 'excused' ? 'Excusé' : 'Présent'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canJustify && h.status === 'absent' && (
                      <button
                        type="button"
                        onClick={() => justifyMut.mutate(h.id)}
                        className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Justifier
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'discipline' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Élève</th>
                <th className="px-4 py-3 font-medium">Motif & Gravité</th>
                <th className="px-4 py-3 font-medium">Sanction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {discipline.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">Aucun incident disciplinaire enregistré.</td></tr>
              ) : (
                discipline.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-mono tabular-nums">{d.incident_date}</td>
                    <td className="px-4 py-3 font-medium">{d.student_name}</td>
                    <td className="px-4 py-3">{d.category} ({d.severity}) — {d.description}</td>
                    <td className="px-4 py-3">{d.sanction || 'Avertissement'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={discOpen} onClose={() => setDiscOpen(false)} title="Signaler un incident disciplinaire">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            discMut.mutate();
          }}
          className="space-y-4 text-sm"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Élève</label>
            <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={discForm.student_id} onChange={(e) => setDiscForm({ ...discForm, student_id: e.target.value })}>
              <option value="">Sélectionner…</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={discForm.incident_date} onChange={(e) => setDiscForm({ ...discForm, incident_date: e.target.value })} />
            <select className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={discForm.severity} onChange={(e) => setDiscForm({ ...discForm, severity: e.target.value })}>
              <option value="low">Mineure</option>
              <option value="medium">Moyenne</option>
              <option value="high">Élevée</option>
              <option value="critical">Critique</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea required rows={3} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={discForm.description} onChange={(e) => setDiscForm({ ...discForm, description: e.target.value })} />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Sanction / Mesure</label>
            <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={discForm.sanction} onChange={(e) => setDiscForm({ ...discForm, sanction: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDiscOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Enregistrer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
