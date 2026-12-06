import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { StaffMember } from '../../types/database';

const EMPTY_FORM = {
  full_name: '',
  staff_type: 'teacher' as StaffMember['staff_type'],
  function_title: '',
  contract_type: 'CDI',
  hire_date: new Date().toISOString().slice(0, 10),
  base_salary: '350000',
  phone: '',
  email: '',
};

export const StaffPage: React.FC = () => {
  const { user, settings } = useAuth();
  const qc = useQueryClient();
  const canManage = hasPermission(user?.roles, 'staff.manage');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);

  const { data: staff = [] } = useQuery({
    queryKey: ['staff-list'],
    queryFn: () => apiFetch<StaffMember[]>('/api/staff'),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiFetch(`/api/staff/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) })
        : apiFetch('/api/staff', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      setOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      void qc.invalidateQueries({ queryKey: ['staff-list'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: StaffMember['status'] }) =>
      apiFetch(`/api/staff/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['staff-list'] }),
  });

  const filtered = staff.filter((m) => {
    const matchesSearch =
      !search.trim() ||
      `${m.employee_code} ${m.full_name} ${m.function_title}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesType = !typeFilter || m.staff_type === typeFilter;
    return matchesSearch && matchesType;
  });

  return (
    <div>
      <PageHeader
        title="Personnel & Enseignants"
        description="Dossiers professionnels, contrats, fonctions, rémunérations et affectations."
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setForm(EMPTY_FORM);
                setOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter un employé
            </button>
          )
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom, matricule ou fonction…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        >
          <option value="">Toutes catégories</option>
          <option value="teacher">Enseignants</option>
          <option value="admin">Administration</option>
          <option value="support">Soutien / Vie scolaire</option>
          <option value="medical">Personnel médical</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Matricule</th>
                <th className="px-5 py-3 font-medium">Nom complet</th>
                <th className="px-5 py-3 font-medium">Fonction & Catégorie</th>
                <th className="px-5 py-3 font-medium">Contrat / Statut</th>
                <th className="px-5 py-3 font-medium text-right">Salaire de base</th>
                {canManage && <th className="px-5 py-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">{m.employee_code}</td>
                  <td className="px-5 py-3">
                    <p className="font-semibold text-slate-900 dark:text-white">{m.full_name}</p>
                    <p className="text-[11px] text-slate-500">{m.email || m.phone || '—'}</p>
                  </td>
                  <td className="px-5 py-3">{m.function_title}</td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                    {m.contract_type} · {m.hire_date} ·{' '}
                    <span className={m.status === 'active' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400'}>
                      {m.status === 'active' ? 'Actif' : m.status === 'on_leave' ? 'En congé' : 'Terminé'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums font-medium">
                    {m.base_salary.toLocaleString('fr-FR')} {settings?.currency || 'FCFA'}
                  </td>
                  {canManage && (
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(m);
                            setForm({
                              full_name: m.full_name,
                              staff_type: m.staff_type,
                              function_title: m.function_title,
                              contract_type: m.contract_type,
                              hire_date: m.hire_date,
                              base_salary: String(m.base_salary),
                              phone: m.phone || '',
                              email: m.email || '',
                            });
                            setOpen(true);
                          }}
                          className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Modifier le dossier"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <select
                          value={m.status}
                          onChange={(e) => statusMut.mutate({ id: m.id, status: e.target.value as StaffMember['status'] })}
                          className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                        >
                          <option value="active">Actif</option>
                          <option value="on_leave">Congé</option>
                          <option value="terminated">Archivé</option>
                        </select>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Modifier le dossier personnel' : 'Nouveau dossier personnel'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="space-y-4 text-sm"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nom complet</label>
              <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Catégorie</label>
              <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={form.staff_type} onChange={(e) => setForm({ ...form, staff_type: e.target.value as StaffMember['staff_type'] })}>
                <option value="teacher">Enseignant</option>
                <option value="admin">Administration</option>
                <option value="support">Soutien / Vie scolaire</option>
                <option value="medical">Personnel médical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Fonction / Poste</label>
            <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.function_title} onChange={(e) => setForm({ ...form, function_title: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Téléphone</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">E-mail</label>
              <input type="email" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Contrat</label>
              <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={form.contract_type} onChange={(e) => setForm({ ...form, contract_type: e.target.value })}>
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="Vacation">Vacation</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Embauche</label>
              <input type="date" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.hire_date} onChange={(e) => setForm({ ...form, hire_date: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Salaire</label>
              <input type="number" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.base_salary} onChange={(e) => setForm({ ...form, base_salary: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Enregistrer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
