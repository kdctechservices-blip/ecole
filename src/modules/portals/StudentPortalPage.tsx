import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileDown } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { generateReportCardPdf } from '../../lib/pdf';
import { useAuth } from '../auth/AuthContext';
import { PageHeader } from '../../components/ui/PageHeader';
import type { Announcement, ReportCard } from '../../types/database';

interface StudentPortalPayload {
  student: { id: string; matricule: string; first_name: string; last_name: string; class_name: string } | null;
  grades: Array<{ title: string; subject_name: string; score: number | null; max_score: number; is_absent: number; eval_date: string }>;
  reportCards: ReportCard[];
  attendance: Array<{ id: string; attendance_date: string; period_label: string; status: string }>;
  timetable: Array<{ id: string; day_of_week: number; start_time: string; end_time: string; subject_name: string; room_name: string }>;
  announcements: Announcement[];
}

const DAYS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export const StudentPortalPage: React.FC = () => {
  const { settings } = useAuth();
  const { data } = useQuery({
    queryKey: ['portal-student'],
    queryFn: () => apiFetch<StudentPortalPayload>('/api/portal/student'),
  });

  return (
    <div>
      <PageHeader
        title="Mon Espace Élève"
        description={data?.student ? `${data.student.first_name} ${data.student.last_name} · ${data.student.matricule} · ${data.student.class_name}` : 'Profil scolaire'}
      />

      {!data?.student ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
          Dossier élève non lié à ce compte.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Mes notes publiées</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.grades.map((g, i) => (
                  <div key={i} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-medium">{g.subject_name} · {g.title}</p>
                      <p className="text-slate-500 font-mono">{g.eval_date}</p>
                    </div>
                    <span className="font-mono font-bold tabular-nums">
                      {g.is_absent ? 'Absent' : g.score !== null ? `${g.score}/${g.max_score}` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Mes bulletins</h2>
              {data.reportCards.length === 0 ? (
                <p className="text-xs text-slate-500">Aucun bulletin publié pour le moment.</p>
              ) : (
                data.reportCards.map((rc) => (
                  <div key={rc.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
                    <span>{rc.term_name} · Moyenne {rc.general_average?.toFixed(2) ?? 'N/A'}/20</span>
                    {settings && (
                      <button type="button" onClick={() => generateReportCardPdf(rc, settings)} className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-white cursor-pointer">
                        <FileDown className="h-3.5 w-3.5" /> PDF
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Mon emploi du temps</h2>
              <div className="space-y-2 text-xs">
                {data.timetable.map((sl) => (
                  <div key={sl.id} className="flex justify-between py-1 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                    <span>{DAYS[sl.day_of_week]} {sl.start_time}–{sl.end_time}</span>
                    <span className="font-medium">{sl.subject_name} ({sl.room_name})</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Mes annonces</h2>
              <div className="space-y-3 text-xs">
                {data.announcements.map((a) => (
                  <div key={a.id} className="pb-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                    <p className="font-semibold">{a.title}</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{a.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
