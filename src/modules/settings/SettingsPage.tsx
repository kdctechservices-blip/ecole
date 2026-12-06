import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, KeyRound, Plus, Save, Shield } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { ROLE_LABELS } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { RoleCode, SchoolSettings } from '../../types/database';

interface UserRow {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  roles: RoleCode[];
}

export const SettingsPage: React.FC = () => {
  const { settings, refreshSettings } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'school' | 'users' | 'audit'>('school');
  const [form, setForm] = useState<Partial<SchoolSettings>>({});
  const [userOpen, setUserOpen] = useState(false);
  const [newUser, setNewUser] = useState({ email: '', fullName: '', password: '', roles: ['teacher'] as RoleCode[] });
  const [editRolesUser, setEditRolesUser] = useState<UserRow | null>(null);
  const [editedRoles, setEditedRoles] = useState<RoleCode[]>([]);
  const [resetPwUser, setResetPwUser] = useState<UserRow | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<{ users: UserRow[]; roles: Array<{ code: RoleCode; label: string }> }>('/api/users'),
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch<Array<{ id: string; actor_email: string; action: string; entity_type: string; created_at: string }>>('/api/audit-logs'),
    enabled: tab === 'audit',
  });

  const saveSettingsMut = useMutation({
    mutationFn: () => apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify(form) }),
    onSuccess: async () => {
      await refreshSettings();
      setSavedMsg('Paramètres de l’établissement enregistrés.');
    },
  });

  const createUserMut = useMutation({
    mutationFn: () => apiFetch('/api/users', { method: 'POST', body: JSON.stringify(newUser) }),
    onSuccess: () => {
      setUserOpen(false);
      setNewUser({ email: '', fullName: '', password: '', roles: ['teacher'] });
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });

  const toggleUserMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/users/${id}/toggle`, { method: 'PATCH' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  const updateRolesMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/users/${editRolesUser!.id}/roles`, {
        method: 'POST',
        body: JSON.stringify({ roles: editedRoles }),
      }),
    onSuccess: () => {
      setEditRolesUser(null);
      setSavedMsg('Rôles utilisateur mis à jour.');
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });

  const resetPwMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/users/${resetPwUser!.id}/password`, {
        method: 'POST',
        body: JSON.stringify({ password: resetPasswordVal }),
      }),
    onSuccess: () => {
      setResetPwUser(null);
      setResetPasswordVal('');
      setSavedMsg('Mot de passe réinitialisé avec succès.');
    },
  });

  const downloadBackup = async () => {
    const data = await apiFetch<Record<string, unknown>>('/api/backup/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `edugest_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Paramétrage, RBAC & Sauvegardes"
        description="Identité de l’établissement, règles de notation, gestion des comptes multi-rôles et audit."
        actions={
          <button type="button" onClick={() => void downloadBackup()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Sauvegarde JSON
          </button>
        }
      />

      {savedMsg && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{savedMsg}</div>}

      <div className="mb-6 flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 w-fit border border-slate-200 dark:border-slate-800">
        {[
          { id: 'school', label: 'Établissement & Notation' },
          { id: 'users', label: 'Utilisateurs & Rôles' },
          { id: 'audit', label: 'Journal d’audit' },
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

      {tab === 'school' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSettingsMut.mutate();
          }}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-w-3xl text-sm"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Nom de l’établissement</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.school_name || ''} onChange={(e) => setForm({ ...form, school_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Devise / Slogan</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.motto || ''} onChange={(e) => setForm({ ...form, motto: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Direction</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.director_name || ''} onChange={(e) => setForm({ ...form, director_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Téléphone</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Ville</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.city || ''} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Devise monétaire</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.currency || 'FCFA'} onChange={(e) => setForm({ ...form, currency: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Barème</label>
              <input type="number" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.grading_scale || 20} onChange={(e) => setForm({ ...form, grading_scale: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Seuil de réussite</label>
              <input type="number" step="0.5" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.default_passing_average || 10} onChange={(e) => setForm({ ...form, default_passing_average: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Préfixe matricule</label>
              <input className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.matricule_prefix || 'EDG'} onChange={(e) => setForm({ ...form, matricule_prefix: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer">
            <Save className="h-4 w-4" /> Enregistrer les paramètres
          </button>
        </form>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <button type="button" onClick={() => setUserOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> Créer un compte utilisateur
          </button>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Utilisateur</th>
                  <th className="px-4 py-3 font-medium">Rôles attribués</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersData?.users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{u.fullName}</p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">{u.roles.map((r) => ROLE_LABELS[r] || r).join(' · ')}</td>
                    <td className="px-4 py-3">{u.isActive ? 'Actif' : 'Désactivé'}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditRolesUser(u);
                            setEditedRoles(u.roles);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs cursor-pointer"
                          title="Modifier les rôles cumulables"
                        >
                          <Shield className="h-3 w-3" /> Rôles
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetPwUser(u);
                            setResetPasswordVal('');
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs cursor-pointer"
                          title="Réinitialiser le mot de passe"
                        >
                          <KeyRound className="h-3 w-3" /> Mot de passe
                        </button>
                        <button type="button" onClick={() => toggleUserMut.mutate(u.id)} className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs cursor-pointer">
                          {u.isActive ? 'Désactiver' : 'Activer'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Horodatage</th>
                <th className="px-4 py-3 font-medium">Acteur</th>
                <th className="px-4 py-3 font-medium">Opération</th>
                <th className="px-4 py-3 font-medium">Entité</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono tabular-nums">{l.created_at}</td>
                  <td className="px-4 py-2.5">{l.actor_email || 'Système'}</td>
                  <td className="px-4 py-2.5 font-mono">{l.action}</td>
                  <td className="px-4 py-2.5">{l.entity_type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={userOpen} onClose={() => setUserOpen(false)} title="Nouvel utilisateur multi-rôles">
        <form onSubmit={(e) => { e.preventDefault(); createUserMut.mutate(); }} className="space-y-4 text-sm">
          <input required placeholder="Nom complet" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} />
          <input type="email" required placeholder="Adresse e-mail" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
          <input type="password" required minLength={6} placeholder="Mot de passe initial" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
          <div>
            <p className="text-xs font-medium mb-2">Rôles (cumulables)</p>
            <div className="grid grid-cols-2 gap-2 text-xs max-h-44 overflow-y-auto">
              {(Object.keys(ROLE_LABELS) as RoleCode[]).map((rc) => (
                <label key={rc} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newUser.roles.includes(rc)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...newUser.roles, rc]
                        : newUser.roles.filter((x) => x !== rc);
                      setNewUser({ ...newUser, roles: next });
                    }}
                  />
                  <span>{ROLE_LABELS[rc]}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUserOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Créer le compte</button>
          </div>
        </form>
      </Modal>
      <Modal open={editRolesUser !== null} onClose={() => setEditRolesUser(null)} title="Modifier les rôles (cumulables)">
        {editRolesUser && (
          <form onSubmit={(e) => { e.preventDefault(); updateRolesMut.mutate(); }} className="space-y-4 text-sm">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Compte : <strong>{editRolesUser.fullName}</strong> ({editRolesUser.email})
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs max-h-56 overflow-y-auto">
              {(Object.keys(ROLE_LABELS) as RoleCode[]).map((rc) => (
                <label key={rc} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editedRoles.includes(rc)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...editedRoles, rc]
                        : editedRoles.filter((x) => x !== rc);
                      setEditedRoles(next);
                    }}
                  />
                  <span>{ROLE_LABELS[rc]}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditRolesUser(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
              <button type="submit" disabled={editedRoles.length === 0} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer">Enregistrer les rôles</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={resetPwUser !== null} onClose={() => setResetPwUser(null)} title="Réinitialiser le mot de passe">
        {resetPwUser && (
          <form onSubmit={(e) => { e.preventDefault(); resetPwMut.mutate(); }} className="space-y-4 text-sm">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Nouveau mot de passe pour <strong>{resetPwUser.fullName}</strong> ({resetPwUser.email})
            </p>
            <input
              type="password"
              required
              minLength={6}
              placeholder="Minimum 6 caractères"
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetPwUser(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
              <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Mettre à jour</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
