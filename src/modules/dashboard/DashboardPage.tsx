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
  ReferenceLine,
} from 'recharts';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import type { AcademicYear, Announcement, Term } from '../../types/database';

interface ClassRow {
  id: string;
  name: string;
  student_count: number;
}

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

interface FinanceDashboard {
  today: string;
  cash: {
    collectedToday: number;
    paymentsToday: number;
    spentToday: number;
    expensesToday: number;
    balanceToday: number;
    openSession: { id: string; opened_at: string; opening_balance: number } | null;
    sessionsToday: number;
  };
  unpaidByClass: Array<{ class_name: string; unpaid: number }>;
}

interface SupervisionDashboard {
  counts: {
    absent: number;
    late: number;
    excused: number;
    pendingJustifications: number;
  };
  pendingJustifications: Array<{
    id: string;
    reason: string;
    document_path: string | null;
    created_at: string;
    first_name: string;
    last_name: string;
    matricule: string;
    class_name: string;
  }>;
  absencesByClass: Array<{ class_name: string; count: number }>;
}

interface TeachingDashboard {
  staffId: string | null;
  counts: {
    draft: number;
    submitted: number;
    validated: number;
    published: number;
    pendingGrades: number;
  };
  pendingEvaluations: Array<{
    id: string;
    title: string;
    eval_type: string;
    eval_date: string;
    status: string;
    max_score: number;
    class_name: string;
    subject_name: string;
  }>;
}

const CHART_COLORS = ['#1e3a8a', '#2563eb', '#0d9488', '#d97706'];

const FILTER_SELECT =
  'rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200';

export const DashboardPage: React.FC = () => {
  const { user, settings } = useAuth();
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');

  const { data: org } = useQuery({
    queryKey: ['organization-years'],
    queryFn: () => apiFetch<{ years: AcademicYear[]; activeYearId: string }>('/api/organization'),
  });

  const activeYearId = selectedYearId || org?.activeYearId || '';

  // Termes et classes de l'année sélectionnée (filtres trimestre / classe)
  const { data: yearOrg } = useQuery({
    queryKey: ['organization-detail', activeYearId],
    queryFn: () =>
      apiFetch<{ terms: Term[]; classes: ClassRow[] }>(`/api/organization?yearId=${encodeURIComponent(activeYearId)}`),
    enabled: Boolean(activeYearId),
  });

  const dashboardKey = [
    'dashboard',
    activeYearId,
    selectedTermId,
    selectedClassId,
  ];

  const { data, isLoading } = useQuery({
    queryKey: dashboardKey,
    queryFn: () =>
      apiFetch<DashboardData>(
        `/api/dashboard?yearId=${encodeURIComponent(activeYearId)}&termId=${encodeURIComponent(
          selectedTermId
        )}&classId=${encodeURIComponent(selectedClassId)}`
      ),
    enabled: Boolean(activeYearId),
  });

  const canFinance = hasPermission(user?.roles, 'finance.view');
  const canSupervise = hasPermission(user?.roles, 'attendance.record');
  const canTeach = hasPermission(user?.roles, 'grades.entry');
  const currency = settings?.currency || 'FCFA';

  const { data: financeDash } = useQuery({
    queryKey: ['dashboard-finance', activeYearId],
    queryFn: () => apiFetch<FinanceDashboard>(`/api/dashboard/finance?yearId=${encodeURIComponent(activeYearId)}`),
    enabled: Boolean(activeYearId) && canFinance,
  });

  const { data: supervisionDash } = useQuery({
    queryKey: ['dashboard-supervision', activeYearId],
    queryFn: () => apiFetch<SupervisionDashboard>(`/api/dashboard/supervision?yearId=${encodeURIComponent(activeYearId)}`),
    enabled: Boolean(activeYearId) && canSupervise,
  });

  const { data: teachingDash } = useQuery({
    queryKey: ['dashboard-teaching', activeYearId],
    queryFn: () => apiFetch<TeachingDashboard>(`/api/dashboard/teaching?yearId=${encodeURIComponent(activeYearId)}`),
    enabled: Boolean(activeYearId) && canTeach,
  });

  return (
    <div>
      <PageHeader
        title="Tableau de bord de l’établissement"
        description="Indicateurs temps réel issus de la base relationnelle par année, trimestre et classe."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                setSelectedTermId('');
                setSelectedClassId('');
              }}
              className={FILTER_SELECT}
              aria-label="Filtrer par année scolaire"
            >
              {org?.years.map((y) => (
                <option key={y.id} value={y.id}>
                  Année {y.label} ({y.status === 'active' ? 'Active' : y.status === 'closed' ? 'Clôturée' : 'Brouillon'})
                </option>
              ))}
            </select>
            <select
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              className={FILTER_SELECT}
              aria-label="Filtrer par période (trimestre)"
            >
              <option value="">Toutes les périodes</option>
              {(yearOrg?.terms ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className={FILTER_SELECT}
              aria-label="Filtrer par classe"
            >
              <option value="">Toutes les classes</option>
              {(yearOrg?.classes ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.student_count} élèves)
                </option>
              ))}
            </select>
          </div>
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

          {/* Performance par classe */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Moyennes par classe
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Courbe des moyennes générales par classe{selectedTermId ? ' sur le trimestre sélectionné' : ''}
              {selectedClassId ? ' — vue concentrée sur la classe sélectionnée' : ''}
            </p>
            {data.classPerformance.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                Aucune note enregistrée pour les filtres sélectionnés.
              </p>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.classPerformance}>
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 20]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => [`${v} / 20`, 'Moyenne']} />
                    <ReferenceLine y={settings?.default_passing_average ?? 10} stroke="#dc2626" strokeDasharray="5 5" />
                    <Bar dataKey="average" name="Moyenne" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <p className="text-[11px] text-slate-400 mt-2">
              Ligne rouge : seuil de passage ({settings?.default_passing_average ?? 10} / {settings?.grading_scale ?? 20})
            </p>
          </div>

          {/* Finances du jour — Comptable / Caissier */}
          {canFinance && financeDash && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Trésorerie du jour</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Vue synthétique pour Comptable / Caissier — {financeDash.today}</p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Encaissements du jour</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {financeDash.cash.collectedToday.toLocaleString('fr-FR')} {currency}
                  </p>
                  <p className="text-[11px] text-slate-400">{financeDash.cash.paymentsToday} paiement(s)</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Dépenses du jour</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {financeDash.cash.spentToday.toLocaleString('fr-FR')} {currency}
                  </p>
                  <p className="text-[11px] text-slate-400">{financeDash.cash.expensesToday} dépense(s)</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Balance du jour</p>
                  <p
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      financeDash.cash.balanceToday >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {financeDash.cash.balanceToday.toLocaleString('fr-FR')} {currency}
                  </p>
                  <p className="text-[11px] text-slate-400">{financeDash.cash.sessionsToday} session(s) ouverte(s)</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Caisse du jour</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {financeDash.cash.openSession ? 'Ouverte' : 'Aucune'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {financeDash.cash.openSession
                      ? `Solde d'ouverture : ${financeDash.cash.openSession.opening_balance.toLocaleString('fr-FR')} ${currency}`
                      : 'Ouvrir une session de caisse'}
                  </p>
                </div>
              </div>
              {financeDash.unpaidByClass.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                    Balance des impayés par classe
                  </p>
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">Classe</th>
                        <th className="px-2 py-1.5 font-medium text-right">Montant impayé</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {financeDash.unpaidByClass.map((row) => (
                        <tr key={row.class_name}>
                          <td className="px-2 py-1.5 font-medium text-slate-900 dark:text-white">{row.class_name}</td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                            {row.unpaid.toLocaleString('fr-FR')} {currency}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Supervision — Surveillant général */}
          {canSupervise && supervisionDash && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Absences à justifier</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Vue synthétique pour le Surveillant général</p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                <div className="rounded-lg bg-red-50 dark:bg-red-950/30 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Absences</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-red-700 dark:text-red-400">
                    {supervisionDash.counts.absent}
                  </p>
                </div>
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Retards</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {supervisionDash.counts.late}
                  </p>
                </div>
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Excuses</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {supervisionDash.counts.excused}
                  </p>
                </div>
                <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Justificatifs en attente</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-blue-400">
                    {supervisionDash.counts.pendingJustifications}
                  </p>
                </div>
              </div>
              {supervisionDash.pendingJustifications.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">Élève</th>
                        <th className="px-2 py-1.5 font-medium">Classe</th>
                        <th className="px-2 py-1.5 font-medium">Motif</th>
                        <th className="px-2 py-1.5 font-medium text-right">Soumis</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {supervisionDash.pendingJustifications.map((j) => (
                        <tr key={j.id}>
                          <td className="px-2 py-1.5 font-medium text-slate-900 dark:text-white">
                            {j.first_name} {j.last_name} <span className="font-mono text-slate-400">{j.matricule}</span>
                          </td>
                          <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">{j.class_name}</td>
                          <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300 max-w-[220px] truncate">{j.reason}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-slate-500">
                            {new Date(j.created_at).toLocaleDateString('fr-FR')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Pédagogie — Enseignant */}
          {canTeach && teachingDash && !('empty' in teachingDash) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Évaluations en attente</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Vue synthétique pour l’Enseignant</p>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-4">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Brouillons</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums">{teachingDash.counts.draft}</p>
                </div>
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Envoyées</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {teachingDash.counts.submitted}
                  </p>
                </div>
                <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Validées</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-blue-400">
                    {teachingDash.counts.validated}
                  </p>
                </div>
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Publiées</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {teachingDash.counts.published}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Notes à saisir</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums">{teachingDash.counts.pendingGrades}</p>
                </div>
              </div>
              {teachingDash.pendingEvaluations.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">Évaluation</th>
                        <th className="px-2 py-1.5 font-medium">Classe / Matière</th>
                        <th className="px-2 py-1.5 font-medium">Date</th>
                        <th className="px-2 py-1.5 font-medium">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {teachingDash.pendingEvaluations.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-2 py-1.5 font-medium text-slate-900 dark:text-white">{ev.title}</td>
                          <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                            {ev.class_name} · {ev.subject_name}
                          </td>
                          <td className="px-2 py-1.5 text-slate-500">{ev.eval_date}</td>
                          <td className="px-2 py-1.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                ev.status === 'submitted'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                  : 'bg-slate-200 text-slate-700 dark:bg-slate-700/50 dark:text-slate-300'
                              }`}
                            >
                              {ev.status === 'draft' ? 'Brouillon' : 'Envoyée'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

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
