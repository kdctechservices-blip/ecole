import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import type { AcademicYear, Announcement } from '../../types/database';

interface DashboardData {
  totalStudents: number;
  totalStaff: number;
  attendanceRate: number;
  attendanceStats: {
    total: number;
    present_count: number;
    absent_count: number;
    late_count: number;
  };
  byCycle: Array<{ name: string; value: number }>;
  byClass: Array<{ name: string; capacity: number; enrolled: number }>;
  classPerformance: Array<{ name: string; average: number }>;
  finance: {
    totalBilled: number;
    totalCollected: number;
    totalUnpaid: number;
    totalExpenses: number;
  };
  recentStudents: Array<{
    id: string;
    matricule: string;
    first_name: string;
    last_name: string;
    class_name: string;
    enrollment_date: string;
  }>;
  announcements: Announcement[];
  alerts: Array<{ id: string; name: string; quantity: number; min_threshold: number }>;
}

const CHART_COLORS = ['#1e3a8a', '#2563eb', '#0d9488', '#d97706'];

export const DashboardPage: React.FC = () => {
  const { user, settings } = useAuth();
  const [selectedYearId, setSelectedYearId] = useState<string>('');

  const { data: org } = useQuery({
    queryKey: ['organization-years'],
    queryFn: () => apiFetch<{ years: AcademicYear[]; activeYearId: string }>('/api/organization'),
  });

  const activeYearId = selectedYearId || org?.activeYearId || '';

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', activeYearId],
    queryFn: () => apiFetch<DashboardData>(`/api/dashboard?yearId=${encodeURIComponent(activeYearId)}`),
    enabled: Boolean(activeYearId),
  });

  const canFinance = hasPermission(user?.roles, 'finance.view');
  const currency = settings?.currency || 'FCFA';

  return (
    <div>
      <PageHeader
        title="Tableau de bord de l’établissement"
        description="Indicateurs temps réel issus de la base relationnelle par année scolaire."
        actions={
          org?.years && (
            <select
              value={activeYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
              aria-label="Filtrer par année scolaire"
            >
              {org.years.map((y) => (
                <option key={y.id} value={y.id}>
                  Année {y.label} ({y.status === 'active' ? 'Active' : y.status === 'closed' ? 'Clôturée' : 'Brouillon'})
                </option>
              ))}
            </select>
          )
        }
      />

      {isLoading || !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse p-5" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Élèves inscrits</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {data.totalStudents}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Maternelle · Primaire · Collège · Lycée
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Personnel actif</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {data.totalStaff}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Enseignants · Administration · Santé
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Taux de présence</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {data.attendanceRate}%
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {data.attendanceStats.absent_count} absence(s) · {data.attendanceStats.late_count} retard(s)
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {canFinance ? 'Recettes encaissées' : 'Alertes inventaire'}
              </p>
              {canFinance ? (
                <>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-blue-900 dark:text-blue-400">
                    {data.finance.totalCollected.toLocaleString('fr-FR')} {currency}
                  </p>
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-400 tabular-nums">
                    Impayés : {data.finance.totalUnpaid.toLocaleString('fr-FR')} {currency}
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {data.alerts.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Articles sous seuil minimum</p>
                </>
              )}
            </div>
          </div>

          {/* Interactive Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Effectifs et capacités par classe
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Comparaison des élèves inscrits face à la capacité d’accueil
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byClass}>
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="enrolled" name="Inscrits" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="capacity" name="Capacité" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Répartition par cycle
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Distribution des effectifs actifs
              </p>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.byCycle} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={80} paddingAngle={3}>
                      {data.byCycle.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                {data.byCycle.map((c, idx) => (
                  <span key={c.name} className="inline-flex items-center gap-1.5 tabular-nums">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
                    {c.name} : <strong>{c.value}</strong>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Enrollments & Announcements */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Inscriptions récentes</h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">Derniers dossiers</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Matricule</th>
                      <th className="px-5 py-2.5 font-medium">Élève</th>
                      <th className="px-5 py-2.5 font-medium">Classe</th>
                      <th className="px-5 py-2.5 font-medium text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.recentStudents.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="px-5 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {st.matricule}
                        </td>
                        <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-white">
                          {st.first_name} {st.last_name}
                        </td>
                        <td className="px-5 py-2.5 text-slate-600 dark:text-slate-300">{st.class_name}</td>
                        <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          {st.enrollment_date}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                Annonces & Événements récents
              </h2>
              <div className="space-y-4">
                {data.announcements.map((a) => (
                  <div key={a.id} className="pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {a.category} · {a.event_date || a.created_at.slice(0, 10)}
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{a.title}</p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{a.body}</p>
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
