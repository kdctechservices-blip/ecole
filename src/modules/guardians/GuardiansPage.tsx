import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Link2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { Guardian, Student } from '../../types/database';

export const GuardiansPage: React.FC = () => {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [linkGuardian, setLinkGuardian] = useState<Guardian | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [form, setForm] = useState({ full_name: '', relationship: 'Père', phone: '', email: '', profession: '', address: '', student_id: '' });

  const { data: guardians = [] } = useQuery({
    queryKey: ['guardians'],
    queryFn: () => apiFetch<Guardian[]>('/api/guardians'),
  });

  const { data: students = [] } = useQuery({
    queryKey: ['students-all'],
    queryFn: () => apiFetch<Student[]>('/api/students'),
  });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/guardians', { method: 'POST', body: JSON.stringify({ ...form, is_emergency_contact: true }) }),
    onSuccess: () => {
      setCreateOpen(false);
      setForm({ full_name: '', relationship: 'Père', phone: '', email: '', profession: '', address: '', student_id: '' });
      void qc.invalidateQueries({ queryKey: ['guardians'] });
    },
  });

  const linkMut = useMutation({
    mutationFn: ({ guardianId, studentId }: { guardianId: string; studentId: string }) =>
      apiFetch(`/api/guardians/${guardianId}/link`, { method: 'POST', body: JSON.stringify({ student_id: studentId, is_primary_legal: true }) }),
    onSuccess: () => {
      setLinkGuardian(null);
      setSelectedStudentId('');
      void qc.invalidateQueries({ queryKey: ['guardians'] });
    },
  });

  return (
    <div>
      <PageHeader
        title="Parents & Tuteurs"
        description="Gestion des responsables légaux, contacts d’urgence et rattachement sécurisé multi-enfants."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau responsable
          </button>
        }
      />

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Responsable</th>
                <th className="px-5 py-3 font-medium">Lien</th>
                <th className="px-5 py-3 font-medium">Téléphone / E-mail</th>
                <th className="px-5 py-3 font-medium">Enfants rattachés</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {guardians.map((g) => (
                <tr key={g.id}>
                  <td className="px-5 py-3">
                    <p className="font-semibold text-slate-900 dark:text-white">{g.full_name}</p>
                    <p className="text-[11px] text-slate-500">{g.profession || '—'}</p>
                  </td>
                  <td className="px-5 py-3">{g.relationship}</td>
                  <td className="px-5 py-3">
                    <p className="font-mono tabular-nums">{g.phone}</p>
                    <p className="text-[11px] text-slate-500">{g.email || '—'}</p>
                  </td>
                  <td className="px-5 py-3 text-slate-700 dark:text-slate-300">
                    {(g.children_names && g.children_names.length > 0) ? g.children_names.join(' · ') : 'Aucun enfant lié'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setLinkGuardian(g)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Rattacher élève
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Ajouter un parent / tuteur">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-4 text-sm"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nom complet</label>
              <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Lien de parenté</label>
              <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })}>
                <option value="Père">Père</option>
                <option value="Mère">Mère</option>
                <option value="Tuteur légal">Tuteur légal</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Téléphone</label>
              <input required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">E-mail</label>
              <input type="email" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Rattacher immédiatement à un élève (optionnel)</label>
            <select className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })}>
              <option value="">Aucun pour le moment</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.matricule})</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Enregistrer</button>
          </div>
        </form>
      </Modal>

      <Modal open={linkGuardian !== null} onClose={() => setLinkGuardian(null)} title="Associer un élève">
        {linkGuardian && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">Responsable : <strong>{linkGuardian.full_name}</strong></p>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="">Sélectionner un élève…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.matricule})</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLinkGuardian(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
              <button
                type="button"
                disabled={!selectedStudentId}
                onClick={() => linkMut.mutate({ guardianId: linkGuardian.id, studentId: selectedStudentId })}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                Associer
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
