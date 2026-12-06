import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { generateReportCardPdf } from '../../lib/pdf';
import { useAuth } from '../auth/AuthContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { Announcement, ReportCard } from '../../types/database';

interface ParentChildData {
  id: string;
  matricule: string;
  first_name: string;
  last_name: string;
  class_name: string;
  level_name: string;
  grades: Array<{ title: string; subject_name: string; score: number | null; max_score: number; is_absent: number; eval_date: string }>;
  reportCards: ReportCard[];
  attendance: Array<{ id: string; attendance_date: string; period_label: string; status: string; justification_status?: string | null }>;
  timetable: Array<{ id: string; day_of_week: number; start_time: string; end_time: string; subject_name: string; teacher_name: string; room_name: string }>;
  fees: Array<{ id: string; label: string; gross_amount: number; discount_amount: number; paid_amount: number; status: string }>;
}

const DAYS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export const ParentPortalPage: React.FC = () => {
  const { settings } = useAuth();
  const qc = useQueryClient();
  const [selectedChildId, setSelectedChildId] = useState('');
  const [justifyId, setJustifyId] = useState<string | null>(null);
  const [justifyReason, setJustifyReason] = useState('');

  const { data } = useQuery({
    queryKey: ['portal-parent'],
    queryFn: () => apiFetch<{ children: ParentChildData[]; announcements: Announcement[] }>('/api/portal/parent'),
  });

  const justifyMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/portal/parent/justify', {
        method: 'POST',
        body: JSON.stringify({ attendance_id: justifyId, reason: justifyReason }),
      }),
    onSuccess: () => {
      setJustifyId(null);
      setJustifyReason('');
      void qc.invalidateQueries({ queryKey: ['portal-parent'] });
    },
  });

  const children = data?.children || [];
  const child = children.find((c) => c.id === selectedChildId) || children[0];
  const currency = settings?.currency || 'FCFA';

  return (
    <div>
      <PageHeader
        title="Portail Parents"
        description="Suivi des enfants rattachés : notes et bulletins publiés, absences, emploi du temps et scolarité."
      />

      {children.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
          Aucun enfant n’est encore rattaché à votre compte parent. Contactez le secrétariat de l’établissement.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Child selector */}
          <div className="flex flex-wrap gap-2">
            {children.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedChildId(c.id)}
                className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                  child?.id === c.id
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
                }`}
              >
                {c.first_name} {c.last_name} · {c.class_name}
              </button>
            ))}
          </div>

          {child && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                {/* Published Grades */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h2 className="text-sm font-semibold mb-3">Notes publiées</h2>
                  {child.grades.length === 0 ? (
                    <p className="text-xs text-slate-500">Aucune note publiée pour le moment.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {child.grades.map((g, idx) => (
                        <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                          <div>
                            <p className="font-medium text-slate-900 dark:text-white">{g.subject_name} · {g.title}</p>
                            <p className="text-slate-500 font-mono">{g.eval_date}</p>
                          </div>
                          <span className="font-mono font-bold tabular-nums text-sm">
                            {g.is_absent ? 'Absent' : g.score !== null ? `${g.score}/${g.max_score}` : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Published Report Cards */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h2 className="text-sm font-semibold mb-3">Bulletins publiés</h2>
                  {child.reportCards.length === 0 ? (
                    <p className="text-xs text-slate-500">Aucun bulletin publié pour le moment.</p>
                  ) : (
                    <div className="space-y-2">
                      {child.reportCards.map((rc) => (
                        <div key={rc.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
                          <div>
                            <p className="font-semibold">{rc.term_name}</p>
                            <p className="text-slate-500 tabular-nums">
                              Moyenne : {rc.general_average?.toFixed(2) ?? 'N/A'}/20 · Rang : {rc.rank_position ?? '—'}/{rc.total_students}
                            </p>
                          </div>
                          {settings && (
                            <button
                              type="button"
                              onClick={() => generateReportCardPdf(rc, settings)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                            >
                              <FileDown className="h-3.5 w-3.5" /> PDF
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-6">
                {/* Financial situation */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h2 className="text-sm font-semibold mb-3">Situation financière</h2>
                  <div className="space-y-2.5 text-xs">
                    {child.fees.map((f) => {
                      const net = Math.max(0, f.gross_amount - f.discount_amount);
                      const rest = Math.max(0, net - f.paid_amount);
                      return (
                        <div key={f.id} className="flex items-center justify-between py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                          <div>
                            <p className="font-medium">{f.label}</p>
                            <p className="text-slate-500 font-mono tabular-nums">Payé : {f.paid_amount.toLocaleString('fr-FR')} / {net.toLocaleString('fr-FR')}</p>
                          </div>
                          <span className={`font-mono font-semibold tabular-nums ${rest > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                            {rest > 0 ? `Reste ${rest.toLocaleString('fr-FR')} ${currency}` : 'Soldé'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Attendance & Timetable */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <h2 className="text-sm font-semibold mb-3">Emploi du temps & Assiduité</h2>
                  <div className="space-y-2 text-xs mb-4">
                    {child.timetable.slice(0, 6).map((sl) => (
                      <div key={sl.id} className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>{DAYS[sl.day_of_week]} {sl.start_time}–{sl.end_time}</span>
                        <span className="font-medium text-slate-900 dark:text-white">{sl.subject_name}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                    {child.attendance.slice(0, 6).map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-2">
                        <span className="font-mono tabular-nums text-slate-500">{a.attendance_date} ({a.period_label})</span>
                        <div className="flex items-center gap-2">
                          <span>
                            {a.status === 'absent'
                              ? 'Absent'
                              : a.status === 'late'
                              ? 'Retard'
                              : a.status === 'excused'
                              ? 'Excusé'
                              : 'Présent'}
                          </span>
                          {a.status === 'absent' && !a.justification_status && (
                            <button
                              type="button"
                              onClick={() => setJustifyId(a.id)}
                              className="rounded border border-blue-200 px-2 py-0.5 text-[11px] font-medium text-blue-800 dark:text-blue-300 cursor-pointer"
                            >
                              Justifier
                            </button>
                          )}
                          {a.justification_status === 'pending' && (
                            <span className="text-[11px] text-amber-700">En attente</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Announcements */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold mb-3">Annonces de l’établissement</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {data?.announcements.map((a) => (
                <div key={a.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                  <p className="text-slate-500">{a.category} · {a.event_date || a.created_at.slice(0, 10)}</p>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">{a.title}</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{a.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Modal open={justifyId !== null} onClose={() => setJustifyId(null)} title="Transmettre un justificatif d’absence">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            justifyMut.mutate();
          }}
          className="space-y-4 text-sm"
        >
          <textarea
            required
            minLength={3}
            rows={3}
            placeholder="Motif de l’absence (ex. certificat médical, raison familiale)…"
            value={justifyReason}
            onChange={(e) => setJustifyReason(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setJustifyId(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Envoyer au surveillant</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
