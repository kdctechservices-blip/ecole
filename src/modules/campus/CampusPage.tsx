import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { Student } from '../../types/database';

type ModalKind =
  | 'book'
  | 'loan'
  | 'vehicle'
  | 'route'
  | 'transport_assign'
  | 'menu'
  | 'canteen_sub'
  | 'medical'
  | 'stock_item'
  | 'stock'
  | null;

export const CampusPage: React.FC = () => {
  const { user, settings } = useAuth();
  const qc = useQueryClient();
  const canMedical = hasPermission(user?.roles, 'medical.view');
  const canLibrary = hasPermission(user?.roles, 'library.manage');
  const canTransport = hasPermission(user?.roles, 'transport.manage');
  const canCanteen = hasPermission(user?.roles, 'canteen.manage');
  const canInventory = hasPermission(user?.roles, 'inventory.manage');
  const currency = settings?.currency || 'FCFA';

  const [tab, setTab] = useState<'library' | 'transport' | 'canteen' | 'medical' | 'inventory'>('library');
  const [modal, setModal] = useState<ModalKind>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const { data: students = [] } = useQuery({
    queryKey: ['students-all'],
    queryFn: () => apiFetch<Student[]>('/api/students'),
  });

  const { data: library } = useQuery({
    queryKey: ['campus-library'],
    queryFn: () => apiFetch<{ books: Array<Record<string, unknown>>; copies: Array<Record<string, unknown>>; loans: Array<Record<string, unknown>> }>('/api/campus/library'),
  });

  const { data: transport } = useQuery({
    queryKey: ['campus-transport'],
    queryFn: () => apiFetch<{ vehicles: Array<Record<string, unknown>>; routes: Array<Record<string, unknown>>; assignments: Array<Record<string, unknown>> }>('/api/campus/transport'),
  });

  const { data: canteen } = useQuery({
    queryKey: ['campus-canteen'],
    queryFn: () => apiFetch<{ menus: Array<Record<string, unknown>>; subscriptions: Array<Record<string, unknown>> }>('/api/campus/canteen'),
  });

  const { data: medical = [] } = useQuery({
    queryKey: ['campus-medical'],
    queryFn: () => apiFetch<Array<Record<string, unknown>>>('/api/campus/medical'),
    enabled: canMedical,
  });

  const { data: inventory } = useQuery({
    queryKey: ['campus-inventory'],
    queryFn: () => apiFetch<{ items: Array<Record<string, unknown>>; movements: Array<Record<string, unknown>> }>('/api/campus/inventory'),
  });

  const mut = useMutation({
    mutationFn: ({ url, body }: { url: string; body?: Record<string, unknown> }) =>
      apiFetch(url, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
    onSuccess: () => {
      setModal(null);
      setForm({});
      setError(null);
      void qc.invalidateQueries({ queryKey: ['campus-library'] });
      void qc.invalidateQueries({ queryKey: ['campus-transport'] });
      void qc.invalidateQueries({ queryKey: ['campus-canteen'] });
      void qc.invalidateQueries({ queryKey: ['campus-medical'] });
      void qc.invalidateQueries({ queryKey: ['campus-inventory'] });
    },
    onError: (err) => setError((err as Error).message),
  });

  const openModal = (kind: ModalKind, defaults: Record<string, string> = {}) => {
    setError(null);
    setForm(defaults);
    setModal(kind);
  };

  return (
    <div>
      <PageHeader
        title="Services du Campus"
        description="Bibliothèque, transport scolaire, cantine, infirmerie confidentielle et gestion des stocks."
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{error}</div>
      )}

      <div className="mb-6 flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 w-fit border border-slate-200 dark:border-slate-800">
        {[
          { id: 'library', label: 'Bibliothèque' },
          { id: 'transport', label: 'Transport' },
          { id: 'canteen', label: 'Cantine' },
          { id: 'inventory', label: 'Stocks & Équipements' },
          ...(canMedical ? [{ id: 'medical', label: 'Infirmerie (Confidentiel)' }] : []),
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

      {tab === 'library' && (
        <div className="space-y-6">
          {canLibrary && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => openModal('book')} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Ajouter un livre
              </button>
              <button type="button" onClick={() => openModal('loan')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer">
                Nouvel emprunt
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Catalogue</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {library?.books.map((b) => (
                  <div key={String(b.id)} className="py-2.5 flex justify-between">
                    <div>
                      <p className="font-semibold">{String(b.title)}</p>
                      <p className="text-slate-500">{String(b.author)} · {String(b.category)}</p>
                    </div>
                    <span className="font-mono tabular-nums">{String(b.available_copies)}/{String(b.total_copies)} disp.</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Emprunts en cours & retours</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {library?.loans.map((l) => (
                  <div key={String(l.id)} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{String(l.book_title)} ({String(l.barcode)})</p>
                      <p className="text-slate-500">{String(l.student_name)} · Retour prévu {String(l.due_date)}</p>
                    </div>
                    {canLibrary && l.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => mut.mutate({ url: `/api/campus/library/loans/${String(l.id)}/return` })}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" /> Retour
                      </button>
                    ) : (
                      <span className="text-emerald-700">Retourné</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'transport' && (
        <div className="space-y-4">
          {canTransport && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => openModal('vehicle')} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Nouveau véhicule
              </button>
              <button type="button" onClick={() => openModal('route')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Nouveau circuit
              </button>
              <button type="button" onClick={() => openModal('transport_assign')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Affecter un élève
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Circuits & Véhicules</h2>
              {transport?.routes.map((r) => (
                <div key={String(r.id)} className="py-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <p className="font-semibold">{String(r.name)}</p>
                  <p className="text-slate-500">
                    Véhicule {String(r.plate_number || 'Non affecté')} · Chauffeur {String(r.driver_name || '—')} · {Number(r.monthly_fee).toLocaleString('fr-FR')} {currency}/mois
                  </p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Élèves affectés ({transport?.assignments.length || 0})</h2>
              {transport?.assignments.map((a) => (
                <div key={String(a.id)} className="py-2.5 flex justify-between border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <span className="font-medium">{String(a.student_name)} ({String(a.matricule)})</span>
                  <span className="text-slate-500">{String(a.route_name)} · Arrêt {String(a.stop_name)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'canteen' && (
        <div className="space-y-4">
          {canCanteen && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => openModal('menu')} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Ajouter un menu
              </button>
              <button type="button" onClick={() => openModal('canteen_sub', { plan_type: 'Mensuel', monthly_fee: '25000' })} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Abonner un élève
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Menus planifiés</h2>
              {canteen?.menus.map((m) => (
                <div key={String(m.id)} className="py-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <p className="font-mono text-slate-500">{String(m.menu_date)}</p>
                  <p className="font-semibold text-slate-900 dark:text-white">{String(m.meal_name)}</p>
                  <p className="text-slate-600 dark:text-slate-400">{String(m.description || '')}</p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold mb-3">Abonnements cantine ({canteen?.subscriptions.length || 0})</h2>
              {canteen?.subscriptions.map((s) => (
                <div key={String(s.id)} className="py-2.5 flex justify-between border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <span className="font-medium">{String(s.student_name)}</span>
                  <span className="font-mono tabular-nums">{String(s.plan_type)} · {Number(s.monthly_fee).toLocaleString('fr-FR')} {currency}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'medical' && canMedical && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Accès strictement réservé au personnel médical habilité et à la direction.</span>
            </div>
            <button type="button" onClick={() => openModal('medical')} className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
              + Passage infirmerie
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Élève</th>
                  <th className="px-4 py-3 font-medium">Symptômes & Soins</th>
                  <th className="px-4 py-3 font-medium">Parent contacté</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {medical.map((m) => (
                  <tr key={String(m.id)}>
                    <td className="px-4 py-3 font-mono tabular-nums">{String(m.visit_date).slice(0, 16)}</td>
                    <td className="px-4 py-3 font-medium">{String(m.student_name)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{String(m.symptoms)}</p>
                      <p className="text-slate-500">{String(m.treatment_given || '')}</p>
                    </td>
                    <td className="px-4 py-3">{m.parent_contacted ? 'Oui' : 'Non'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4">
          {canInventory && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => openModal('stock_item', { unit: 'unité', min_threshold: '5', quantity: '0' })} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Nouvel article
              </button>
              <button type="button" onClick={() => openModal('stock', { movement_type: 'in' })} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Mouvement de stock
              </button>
            </div>
          )}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Désignation</th>
                  <th className="px-4 py-3 font-medium">Catégorie</th>
                  <th className="px-4 py-3 font-medium text-right">Stock actuel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inventory?.items.map((it) => (
                  <tr key={String(it.id)}>
                    <td className="px-4 py-3 font-mono">{String(it.sku)}</td>
                    <td className="px-4 py-3 font-medium">{String(it.name)}</td>
                    <td className="px-4 py-3">{String(it.category)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {String(it.quantity)} {String(it.unit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modal !== null} onClose={() => setModal(null)} title="Nouvel enregistrement campus">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (modal === 'book') mut.mutate({ url: '/api/campus/library/books', body: form });
            if (modal === 'loan') mut.mutate({ url: '/api/campus/library/loans', body: form });
            if (modal === 'vehicle') mut.mutate({ url: '/api/campus/transport/vehicles', body: form });
            if (modal === 'route') mut.mutate({ url: '/api/campus/transport/routes', body: form });
            if (modal === 'transport_assign') mut.mutate({ url: '/api/campus/transport/assignments', body: form });
            if (modal === 'menu') mut.mutate({ url: '/api/campus/canteen/menus', body: form });
            if (modal === 'canteen_sub') mut.mutate({ url: '/api/campus/canteen/subscriptions', body: form });
            if (modal === 'medical') mut.mutate({ url: '/api/campus/medical', body: { ...form, parent_contacted: true } });
            if (modal === 'stock_item') mut.mutate({ url: '/api/campus/inventory/items', body: form });
            if (modal === 'stock') mut.mutate({ url: '/api/campus/inventory/movements', body: form });
          }}
          className="space-y-4 text-sm"
        >
          {modal === 'book' && (
            <>
              <input required placeholder="Titre du livre" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <input required placeholder="Auteur" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, author: e.target.value })} />
              <input placeholder="Catégorie" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, category: e.target.value })} />
            </>
          )}
          {modal === 'loan' && (
            <>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, copy_id: e.target.value })}>
                <option value="">Exemplaire disponible…</option>
                {library?.copies.filter((c) => c.status === 'available').map((c) => (
                  <option key={String(c.id)} value={String(c.id)}>{String(c.title)} ({String(c.barcode)})</option>
                ))}
              </select>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, student_id: e.target.value })}>
                <option value="">Élève…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
              </select>
              <input type="date" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
            </>
          )}
          {modal === 'vehicle' && (
            <>
              <input required placeholder="Immatriculation (ex. DK-1234-AB)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, plate_number: e.target.value })} />
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="Modèle (ex. Minibus 30 pl.)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, model: e.target.value })} />
                <input type="number" required min={4} placeholder="Capacité" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
              </div>
              <input required placeholder="Nom du chauffeur" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, driver_name: e.target.value })} />
            </>
          )}
          {modal === 'route' && (
            <>
              <input required placeholder="Nom du circuit (ex. Circuit Almadies)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}>
                <option value="">Véhicule affecté…</option>
                {transport?.vehicles.map((v) => <option key={String(v.id)} value={String(v.id)}>{String(v.plate_number)} · {String(v.driver_name)}</option>)}
              </select>
              <input type="number" required min={0} placeholder={`Tarif mensuel (${currency})`} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, monthly_fee: e.target.value })} />
            </>
          )}
          {modal === 'transport_assign' && (
            <>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, student_id: e.target.value })}>
                <option value="">Élève…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
              </select>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, route_id: e.target.value })}>
                <option value="">Circuit…</option>
                {transport?.routes.map((r) => <option key={String(r.id)} value={String(r.id)}>{String(r.name)}</option>)}
              </select>
              <input required placeholder="Point d’arrêt" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, stop_name: e.target.value })} />
            </>
          )}
          {modal === 'menu' && (
            <>
              <input type="date" required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, menu_date: e.target.value })} />
              <input required placeholder="Plat du jour" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, meal_name: e.target.value })} />
              <input placeholder="Description" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </>
          )}
          {modal === 'canteen_sub' && (
            <>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, student_id: e.target.value })}>
                <option value="">Élève…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={form.plan_type || 'Mensuel'} onChange={(e) => setForm({ ...form, plan_type: e.target.value })}>
                  <option value="Mensuel">Mensuel</option>
                  <option value="Trimestriel">Trimestriel</option>
                  <option value="Annuel">Annuel</option>
                </select>
                <input type="number" required min={0} placeholder="Montant mensuel" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.monthly_fee || '25000'} onChange={(e) => setForm({ ...form, monthly_fee: e.target.value })} />
              </div>
            </>
          )}
          {modal === 'medical' && (
            <>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, student_id: e.target.value })}>
                <option value="">Élève…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
              </select>
              <input required placeholder="Symptômes / Motif" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, symptoms: e.target.value })} />
              <input placeholder="Soins administrés" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, treatment_given: e.target.value })} />
            </>
          )}
          {modal === 'stock_item' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="Code SKU (ex. PAP-A4)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, sku: e.target.value })} />
                <input required placeholder="Catégorie" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </div>
              <input required placeholder="Désignation de l’article" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <div className="grid grid-cols-3 gap-3">
                <input type="number" min={0} placeholder="Qté init." className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.quantity || '0'} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                <input type="number" min={0} placeholder="Seuil min." className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.min_threshold || '5'} onChange={(e) => setForm({ ...form, min_threshold: e.target.value })} />
                <input placeholder="Unité" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.unit || 'unité'} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </div>
            </>
          )}
          {modal === 'stock' && (
            <>
              <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, item_id: e.target.value })}>
                <option value="">Article…</option>
                {inventory?.items.map((i) => <option key={String(i.id)} value={String(i.id)}>{String(i.name)} ({String(i.quantity)} en stock)</option>)}
              </select>
              <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={form.movement_type || 'in'} onChange={(e) => setForm({ ...form, movement_type: e.target.value })}>
                <option value="in">Entrée (+)</option>
                <option value="out">Sortie (-)</option>
              </select>
              <input type="number" required min={1} placeholder="Quantité" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
              <input required placeholder="Motif" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Enregistrer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
