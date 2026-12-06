import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, FileDown, Globe, Eye } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { generateReportCardPdf } from '../../lib/pdf';
import { useAuth } from '../auth/AuthContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { ReportCard, SchoolClass, Term } from '../../types/database';

export const ReportsPage: React.FC = () => {
  const { settings } = useAuth();
  const qc = useQueryClient();
  const [classId, setClassId] = useState('');
  const [termId, setTermId] = useState('');
  const [preview, setPreview] = useState<ReportCard | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const { data: org } = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<{ activeYearId: string; terms: Term[]; classes: SchoolClass[] }>('/api/organization'),
  });

  const activeClassId = classId || org?.classes.find((c) => c.name === '3ème A')?.id || org?.classes[0]?.id || '';
  const activeTermId = termId || org?.terms[0]?.id || '';

  const { data: reports = [] } = useQuery({
    queryKey: ['reports', activeClassId, activeTermId],
    queryFn: () => apiFetch<ReportCard[]>(`/api/reports?classId=${activeClassId}&termId=${activeTermId}`),
    enabled: Boolean(activeClassId && activeTermId),
  });

  const generateMut = useMutation({
    mutationFn: () =>
      apiFetch<{ count: number; classAverage: number | null }>('/api/reports/generate', {
        method: 'POST',
        body: JSON.stringify({
          academic_year_id: org?.activeYearId,
          term_id: activeTermId,
          class_id: activeClassId,
        }),
      }),
    onSuccess: (res) => {
      setMessage(`${res.count} bulletin(s) calculé(s). Moyenne de classe : ${res.classAverage ?? 'N/A'}/20.`);
      void qc.invalidateQueries({ queryKey: ['reports'] });
    },
  });

  const decisionMut = useMutation({
    mutationFn: ({ id, decision, obs }: { id: string; decision: string; obs?: string }) =>
      apiFetch(`/api/reports/${id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ council_decision: decision, council_observation: obs }),
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['reports'] }),
  });

  const publishMut = useMutation({
    mutationFn: (reportIds: string[]) =>
      apiFetch('/api/reports/publish', { method: 'POST', body: JSON.stringify({ reportIds, visible: true }) }),
    onSuccess: () => {
      setMessage('Bulletins publiés sur les portails Parents et Élèves.');
      void qc.invalidateQueries({ queryKey: ['reports'] });
    },
  });

  return (
    <div>
      <PageHeader
        title="Bulletins & Délibérations"
        description="Calcul des moyennes pondérées, classements ex æquo, décisions du conseil de classe et export PDF."
        actions={
          <>
            <button
              type="button"
              disabled={!activeClassId || !activeTermId || generateMut.isPending}
              onClick={() => generateMut.mutate()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Calculator className="h-3.5 w-3.5" />
              Calculer les bulletins
            </button>
            {reports.length > 0 && (
              <button
                type="button"
                onClick={() => publishMut.mutate(reports.map((r) => r.id))}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 text-emerald-700 dark:text-emerald-400 px-3.5 py-2 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" />
                Publier aux parents
              </button>
            )}
          </>
        }
      />

      {message && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {message}
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-3">
        <select
          value={activeClassId}
          onChange={(e) => setClassId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          {org?.classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          value={activeTermId}
          onChange={(e) => setTermId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          {org?.terms.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Rang</th>
                <th className="px-4 py-3 font-medium">Élève</th>
                <th className="px-4 py-3 font-medium text-right">Moyenne</th>
                <th className="px-4 py-3 font-medium text-right">Absences</th>
                <th className="px-4 py-3 font-medium">Décision Conseil</th>
                <th className="px-4 py-3 font-medium">Publication</th>
                <th className="px-4 py-3 font-medium text-right">Bulletin PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {reports.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Cliquez sur « Calculer les bulletins » pour générer les résultats et le classement de cette classe.
                  </td>
                </tr>
              ) : (
                reports.map((rc) => (
                  <tr key={rc.id}>
                    <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                      {rc.rank_position ? `${rc.rank_position}e / ${rc.total_students}` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{rc.student_name}</p>
                      <p className="font-mono text-[11px] text-slate-500">{rc.matricule}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                      {rc.general_average !== null ? `${rc.general_average.toFixed(2)} / 20` : 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{rc.absences_count}</td>
                    <td className="px-4 py-3">
                      <select
                        value={rc.council_decision}
                        onChange={(e) => decisionMut.mutate({ id: rc.id, decision: e.target.value })}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                      >
                        <option value="encours">En cours</option>
                        <option value="passage">Passage</option>
                        <option value="redoublement">Redoublement</option>
                        <option value="orientation">Orientation</option>
                        <option value="special">Décision spéciale</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {rc.is_published ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">Publié</span>
                      ) : (
                        <span className="text-slate-500">Interne</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreview(rc)}
                          className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Prévisualiser"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {settings && (
                          <button
                            type="button"
                            onClick={() => generateReportCardPdf(rc, settings)}
                            className="inline-flex items-center gap-1 rounded-md bg-blue-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            PDF
                          </button>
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

      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview ? `Aperçu Bulletin — ${preview.student_name}` : ''}
        subtitle={preview ? `${preview.class_name} · ${preview.term_name} · Rang ${preview.rank_position ?? '—'}/${preview.total_students}` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {preview && (
          <div className="space-y-4 text-xs">
            <table className="w-full text-left border border-slate-200 dark:border-slate-800">
              <thead className="bg-slate-50 dark:bg-slate-950">
                <tr>
                  <th className="px-3 py-2">Matière</th>
                  <th className="px-3 py-2 text-right">Coef.</th>
                  <th className="px-3 py-2 text-right">Moyenne</th>
                  <th className="px-3 py-2">Appréciation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {preview.details_json.map((d) => (
                  <tr key={d.subjectId}>
                    <td className="px-3 py-2 font-medium">{d.subjectName}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{d.coefficient}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                      {d.average !== null ? `${d.average.toFixed(2)}/20` : 'Non évalué'}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{d.appreciation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-between items-center pt-2 font-semibold">
              <span>Moyenne Générale : {preview.general_average !== null ? `${preview.general_average.toFixed(2)}/20` : 'N/A'}</span>
              <span>Moyenne de classe : {preview.class_average !== null ? `${preview.class_average.toFixed(2)}/20` : 'N/A'}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
