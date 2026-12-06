import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileDown, Printer } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { exportToCsv, generateCertificatePdf, generateStudentStatementPdf } from '../../lib/pdf';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import type { AcademicYear, PaymentRecord, StaffMember, Student } from '../../types/database';

export const DocumentsPage: React.FC = () => {
  const { user, settings } = useAuth();
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const canFinance = hasPermission(user?.roles, 'finance.view');
  const canStaff = hasPermission(user?.roles, 'staff.view');

  const { data: org } = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<{ years: AcademicYear[]; activeYearId: string }>('/api/organization'),
  });

  const { data: students = [] } = useQuery({
    queryKey: ['students-all'],
    queryFn: () => apiFetch<Student[]>('/api/students'),
  });

  const { data: fin } = useQuery({
    queryKey: ['finance-docs', org?.activeYearId],
    queryFn: () => apiFetch<{ payments: PaymentRecord[] }>(`/api/finance/summary?yearId=${org?.activeYearId}`),
    enabled: Boolean(org?.activeYearId && canFinance),
  });

  const { data: staff = [] } = useQuery({
    queryKey: ['staff-docs'],
    queryFn: () => apiFetch<StaffMember[]>('/api/staff'),
    enabled: canStaff,
  });

  const activeYearLabel = org?.years.find((y) => y.id === org.activeYearId)?.label || '2025-2026';
  const student = students.find((s) => s.id === selectedStudentId) || students[0];

  const downloadStatement = async () => {
    if (!student || !settings) return;
    const detail = await apiFetch<{
      fees: Array<{ label: string; gross_amount: number; discount_amount: number; due_date?: string; status: string }>;
      payments: Array<{ receipt_number?: string | null; amount: number; payment_method: string; paid_at: string; status: string }>;
    }>(`/api/students/${student.id}/detail`);
    generateStudentStatementPdf(student, detail.fees, detail.payments, settings, activeYearLabel);
  };

  return (
    <div>
      <PageHeader
        title="Centre Documentaire & Rapports"
        description="Génération de certificats de scolarité PDF, relevés financiers individuels, registres CSV et impressions."
        actions={
          <button type="button" onClick={() => window.print()} className="no-print inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium cursor-pointer">
            <Printer className="h-3.5 w-3.5" /> Imprimer
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Documents individuels Élève (PDF)</h2>
          <p className="text-xs text-slate-500">
            Sélectionnez un élève inscrit pour générer son certificat officiel ou son relevé financier détaillé.
          </p>
          <select
            value={student?.id || ''}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.first_name} {s.last_name} ({s.matricule} · {s.class_name || 'N/A'})
              </option>
            ))}
          </select>
          {student && settings && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => generateCertificatePdf(student, settings, activeYearLabel)}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                Certificat de scolarité (PDF)
              </button>
              <button
                type="button"
                onClick={() => void downloadStatement()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                Relevé financier (PDF)
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Exports Administratifs & Listes (CSV)</h2>
          <p className="text-xs text-slate-500">
            Téléchargez les registres complets au format tableur CSV compatible Excel et LibreOffice.
          </p>
          <div className="flex flex-col items-start gap-2.5">
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  `registre_eleves_${activeYearLabel}.csv`,
                  ['Matricule', 'Nom', 'Prénom', 'Classe', 'Cycle', 'Solde dû'],
                  students.map((s) => [s.matricule, s.last_name, s.first_name, s.class_name, s.cycle_name, s.balance_due ?? 0])
                )
              }
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              Registre complet des élèves (CSV)
            </button>
            {canFinance && fin?.payments && (
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `journal_paiements_${activeYearLabel}.csv`,
                    ['N° Reçu', 'Date', 'Matricule', 'Élève', 'Mode', 'Montant', 'Statut'],
                    fin.payments.map((p) => [p.receipt_number, p.paid_at, p.matricule, p.student_name, p.payment_method, p.amount, p.status])
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                Journal des encaissements (CSV)
              </button>
            )}
            {canStaff && staff.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `registre_personnel_${activeYearLabel}.csv`,
                    ['Code', 'Nom complet', 'Catégorie', 'Fonction', 'Contrat', 'Salaire base', 'Statut'],
                    staff.map((m) => [m.employee_code, m.full_name, m.staff_type, m.function_title, m.contract_type, m.base_salary, m.status])
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                Registre du personnel (CSV)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
