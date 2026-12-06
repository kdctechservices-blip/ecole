import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, FileDown, XCircle, Wallet } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { generateReceiptPdf } from '../../lib/pdf';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { CashSession, ExpenseRecord, PaymentRecord, Student, StudentFee } from '../../types/database';

interface FinanceSummary {
  feeTypes: Array<{ id: string; code: string; name: string; default_amount: number }>;
  fees: StudentFee[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  cashSessions: CashSession[];
}

export const FinancePage: React.FC = () => {
  const { user, settings } = useAuth();
  const qc = useQueryClient();
  const canCollect = hasPermission(user?.roles, 'finance.collect');
  const canManage = hasPermission(user?.roles, 'finance.manage');
  const currency = settings?.currency || 'FCFA';

  const [tab, setTab] = useState<'fees' | 'payments' | 'expenses' | 'cash'>('fees');
  const [payTarget, setPayTarget] = useState<StudentFee | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('especes');
  const [payRef, setPayRef] = useState('');
  const [cancelTarget, setCancelTarget] = useState<PaymentRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [expOpen, setExpOpen] = useState(false);
  const [expForm, setExpForm] = useState({ category: 'Fournitures', description: '', amount: '', expense_date: new Date().toISOString().slice(0, 10) });
  const [feeOpen, setFeeOpen] = useState(false);
  const [feeForm, setFeeForm] = useState({ student_id: '', fee_type_id: '', label: '', gross_amount: '', discount_amount: '0', due_date: new Date().toISOString().slice(0, 10) });
  const [error, setError] = useState<string | null>(null);

  const { data: org } = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiFetch<{ activeYearId: string }>('/api/organization'),
  });

  const { data: students = [] } = useQuery({
    queryKey: ['students-all'],
    queryFn: () => apiFetch<Student[]>('/api/students'),
  });

  const { data: fin } = useQuery({
    queryKey: ['finance', org?.activeYearId],
    queryFn: () => apiFetch<FinanceSummary>(`/api/finance/summary?yearId=${org?.activeYearId}`),
    enabled: Boolean(org?.activeYearId),
  });

  const payMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          academic_year_id: org?.activeYearId,
          student_id: payTarget!.student_id,
          student_fee_id: payTarget!.id,
          amount: Number(payAmount),
          payment_method: payMethod,
          external_reference: payRef || null,
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: () => {
      setPayTarget(null);
      setPayRef('');
      setError(null);
      void qc.invalidateQueries({ queryKey: ['finance'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => setError((err as Error).message),
  });

  const cancelMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/finance/payments/${cancelTarget!.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      }),
    onSuccess: () => {
      setCancelTarget(null);
      setCancelReason('');
      void qc.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => setError((err as Error).message),
  });

  const expMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...expForm, academic_year_id: org?.activeYearId }),
      }),
    onSuccess: () => {
      setExpOpen(false);
      void qc.invalidateQueries({ queryKey: ['finance'] });
    },
  });

  const feeMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/finance/student-fees', {
        method: 'POST',
        body: JSON.stringify({ ...feeForm, academic_year_id: org?.activeYearId }),
      }),
    onSuccess: () => {
      setFeeOpen(false);
      void qc.invalidateQueries({ queryKey: ['finance'] });
    },
  });

  const openSessionMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/finance/cash-sessions', { method: 'POST', body: JSON.stringify({ opening_balance: 0, notes: 'Ouverture journalière' }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['finance'] }),
  });

  const closeSessionMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/finance/cash-sessions/${id}/close`, { method: 'POST', body: JSON.stringify({ closing_balance: totalCollected }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['finance'] }),
  });

  const totalCollected = (fin?.payments || []).filter((p) => p.status === 'confirmed').reduce((s, p) => s + p.amount, 0);
  const totalUnpaid = (fin?.fees || []).reduce((s, f) => s + f.remaining_amount, 0);
  const totalExpenses = (fin?.expenses || []).reduce((s, e) => s + e.amount, 0);

  return (
    <div>
      <PageHeader
        title="Finances, Caisse & Scolarité"
        description="Frais, remises, encaissements transactionnels anti-doublon, reçus PDF, caisse et dépenses."
        actions={
          <div className="flex flex-wrap gap-2">
            {canManage && (
              <>
                <button type="button" onClick={() => setFeeOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer">
                  <Plus className="h-3.5 w-3.5" /> Assigner frais
                </button>
                <button type="button" onClick={() => setExpOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white cursor-pointer">
                  <Plus className="h-3.5 w-3.5" /> Dépense
                </button>
              </>
            )}
          </div>
        }
      />

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Total encaissé (confirmé)</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {totalCollected.toLocaleString('fr-FR')} {currency}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Impayés restants</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {totalUnpaid.toLocaleString('fr-FR')} {currency}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Dépenses enregistrées</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {totalExpenses.toLocaleString('fr-FR')} {currency}
          </p>
        </div>
      </div>

      <div className="mb-5 flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 w-fit border border-slate-200 dark:border-slate-800">
        {[
          { id: 'fees', label: 'Échéanciers & Soldes' },
          { id: 'payments', label: 'Encaissements & Reçus' },
          { id: 'expenses', label: 'Dépenses' },
          { id: 'cash', label: 'Sessions de caisse' },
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

      {tab === 'fees' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Élève</th>
                  <th className="px-4 py-3 font-medium">Frais</th>
                  <th className="px-4 py-3 font-medium text-right">Net dû</th>
                  <th className="px-4 py-3 font-medium text-right">Payé</th>
                  <th className="px-4 py-3 font-medium text-right">Reste</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fin?.fees.map((f) => (
                  <tr key={f.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{f.student_name}</p>
                      <p className="font-mono text-[11px] text-slate-500">{f.matricule}</p>
                    </td>
                    <td className="px-4 py-3">{f.label} · éch. {f.due_date}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{(f.gross_amount - f.discount_amount).toLocaleString('fr-FR')}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{f.paid_amount.toLocaleString('fr-FR')}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{f.remaining_amount.toLocaleString('fr-FR')}</td>
                    <td className="px-4 py-3 text-right">
                      {canCollect && f.remaining_amount > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(f);
                            setPayAmount(String(f.remaining_amount));
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          Encaisser
                        </button>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">Soldé</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'payments' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Reçu</th>
                  <th className="px-4 py-3 font-medium">Élève</th>
                  <th className="px-4 py-3 font-medium">Mode / Réf.</th>
                  <th className="px-4 py-3 font-medium text-right">Montant</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fin?.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono tabular-nums">{p.receipt_number || p.id.slice(0, 8)}</td>
                    <td className="px-4 py-3 font-medium">{p.student_name}</td>
                    <td className="px-4 py-3 uppercase">{p.payment_method} {p.external_reference ? `· ${p.external_reference}` : ''}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{p.amount.toLocaleString('fr-FR')} {currency}</td>
                    <td className="px-4 py-3">
                      {p.status === 'confirmed' ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">Confirmé</span>
                      ) : (
                        <span className="text-red-700 dark:text-red-400">Annulé ({p.cancelled_reason})</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {settings && (
                          <button
                            type="button"
                            onClick={() => generateReceiptPdf(p, settings)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs cursor-pointer"
                          >
                            <FileDown className="h-3.5 w-3.5" /> Reçu
                          </button>
                        )}
                        {canManage && p.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(p)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 text-red-700 px-2 py-1 text-xs cursor-pointer"
                            title="Annuler avec traçabilité"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Catégorie</th>
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 font-medium text-right">Montant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {fin?.expenses.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3 font-mono tabular-nums">{ex.expense_date}</td>
                  <td className="px-4 py-3 font-medium">{ex.category}</td>
                  <td className="px-4 py-3">{ex.description}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{ex.amount.toLocaleString('fr-FR')} {currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'cash' && (
        <div className="space-y-4">
          {canCollect && (
            <button type="button" onClick={() => openSessionMut.mutate()} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
              Ouvrir une session de caisse
            </button>
          )}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Caissier</th>
                  <th className="px-4 py-3 font-medium">Ouverture</th>
                  <th className="px-4 py-3 font-medium">Clôture</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fin?.cashSessions.map((cs) => (
                  <tr key={cs.id}>
                    <td className="px-4 py-3 font-medium">{cs.cashier_name}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{cs.opened_at.slice(0, 16)}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{cs.closed_at ? cs.closed_at.slice(0, 16) : 'En cours'}</td>
                    <td className="px-4 py-3">{cs.status === 'open' ? 'Ouverte' : 'Clôturée'}</td>
                    <td className="px-4 py-3 text-right">
                      {cs.status === 'open' && (
                        <button type="button" onClick={() => closeSessionMut.mutate(cs.id)} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs cursor-pointer">
                          Clôturer la caisse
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

      {/* Payment Modal */}
      <Modal open={payTarget !== null} onClose={() => setPayTarget(null)} title="Enregistrer un encaissement">
        {payTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payMut.mutate();
            }}
            className="space-y-4 text-sm"
          >
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {payTarget.student_name} · {payTarget.label} · Reste dû : <strong className="font-mono">{payTarget.remaining_amount.toLocaleString('fr-FR')} {currency}</strong>
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Montant encaissé</label>
                <input type="number" required min={1} max={payTarget.remaining_amount} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm font-mono" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mode de paiement</label>
                <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  <option value="especes">Espèces</option>
                  <option value="virement">Virement bancaire</option>
                  <option value="cheque">Chèque</option>
                  <option value="wave">Wave (référence vérifiée)</option>
                  <option value="orange_money">Orange Money (référence vérifiée)</option>
                </select>
              </div>
            </div>
            {(payMethod === 'wave' || payMethod === 'orange_money' || payMethod === 'virement' || payMethod === 'cheque') && (
              <div>
                <label className="block text-xs font-medium mb-1">Référence de transaction vérifiée</label>
                <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" placeholder="N° reçu prestataire / bordereau" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
                <p className="mt-1 text-[11px] text-slate-500">
                  Saisissez uniquement une référence effectivement confirmée par le prestataire ou la banque.
                </p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
              <button type="submit" disabled={payMut.isPending} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                {payMut.isPending ? 'Validation…' : 'Confirmer l’encaissement'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Cancel Payment Modal */}
      <Modal open={cancelTarget !== null} onClose={() => setCancelTarget(null)} title="Annuler une transaction (traçable)">
        {cancelTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              cancelMut.mutate();
            }}
            className="space-y-4 text-sm"
          >
            <p className="text-xs text-slate-600">
              Reçu <strong>{cancelTarget.receipt_number}</strong> · {cancelTarget.amount.toLocaleString('fr-FR')} {currency}. Les écritures financières ne sont jamais supprimées : elles sont annulées avec motif dans le journal d’audit.
            </p>
            <input required minLength={3} placeholder="Motif obligatoire de l’annulation…" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Fermer</button>
              <button type="submit" className="rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Confirmer l’annulation</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Expense Modal */}
      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Enregistrer une dépense">
        <form onSubmit={(e) => { e.preventDefault(); expMut.mutate(); }} className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Catégorie" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} />
            <input type="date" required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} />
          </div>
          <input required placeholder="Description" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} />
          <input type="number" required placeholder="Montant" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm font-mono" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExpOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Enregistrer</button>
          </div>
        </form>
      </Modal>

      {/* Assign Student Fee Modal */}
      <Modal open={feeOpen} onClose={() => setFeeOpen(false)} title="Assigner un frais scolaire">
        <form onSubmit={(e) => { e.preventDefault(); feeMut.mutate(); }} className="space-y-4 text-sm">
          <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={feeForm.student_id} onChange={(e) => setFeeForm({ ...feeForm, student_id: e.target.value })}>
            <option value="">Élève…</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.matricule})</option>)}
          </select>
          <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={feeForm.fee_type_id} onChange={(e) => {
            const ft = fin?.feeTypes.find((x) => x.id === e.target.value);
            setFeeForm({ ...feeForm, fee_type_id: e.target.value, label: ft?.name || '', gross_amount: ft ? String(ft.default_amount) : '' });
          }}>
            <option value="">Type de frais…</option>
            {fin?.feeTypes.map((ft) => <option key={ft.id} value={ft.id}>{ft.name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-3">
            <input type="number" required placeholder="Montant brut" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={feeForm.gross_amount} onChange={(e) => setFeeForm({ ...feeForm, gross_amount: e.target.value })} />
            <input type="number" placeholder="Remise/Bourse" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={feeForm.discount_amount} onChange={(e) => setFeeForm({ ...feeForm, discount_amount: e.target.value })} />
            <input type="date" required className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={feeForm.due_date} onChange={(e) => setFeeForm({ ...feeForm, due_date: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFeeOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Assigner</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
