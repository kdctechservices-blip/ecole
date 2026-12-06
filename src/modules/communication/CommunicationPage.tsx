import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Plus, Send, Trash2, CheckCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../../shared/rbac';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import type { Announcement, InternalMessage } from '../../types/database';

export const CommunicationPage: React.FC = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canPublish = hasPermission(user?.roles, 'communication.manage');
  const [tab, setTab] = useState<'announcements' | 'messages'>('announcements');
  const [open, setOpen] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const [form, setForm] = useState({ title: '', body: '', audience: 'all', category: 'Circulaire', event_date: '' });
  const [msgForm, setMsgForm] = useState({ recipient_id: '', subject: '', body: '' });

  const { data: items = [] } = useQuery({
    queryKey: ['announcements'],
    queryFn: () => apiFetch<Announcement[]>('/api/announcements'),
  });

  const { data: messages = [] } = useQuery({
    queryKey: ['messages'],
    queryFn: () => apiFetch<InternalMessage[]>('/api/messages'),
  });

  const { data: recipients = [] } = useQuery({
    queryKey: ['message-recipients'],
    queryFn: () => apiFetch<Array<{ id: string; full_name: string; email: string }>>('/api/messages/recipients'),
    enabled: msgOpen,
  });

  const mut = useMutation({
    mutationFn: () => apiFetch('/api/announcements', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      setOpen(false);
      setForm({ title: '', body: '', audience: 'all', category: 'Circulaire', event_date: '' });
      void qc.invalidateQueries({ queryKey: ['announcements'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const deleteAnnouncementMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/announcements/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['announcements'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const sendMsgMut = useMutation({
    mutationFn: () => apiFetch('/api/messages', { method: 'POST', body: JSON.stringify(msgForm) }),
    onSuccess: () => {
      setMsgOpen(false);
      setMsgForm({ recipient_id: '', subject: '', body: '' });
      void qc.invalidateQueries({ queryKey: ['messages'] });
    },
  });

  const markReadMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/messages/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['messages'] }),
  });

  const unreadCount = messages.filter((m) => m.recipient_id === user?.id && !m.is_read).length;

  return (
    <div>
      <PageHeader
        title="Communication & Messagerie"
        description="Annonces officielles, circulaires, événements scolaires et messagerie interne sécurisée."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMsgOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <Mail className="h-3.5 w-3.5" />
              Nouveau message
            </button>
            {canPublish && (
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Publier une annonce
              </button>
            )}
          </div>
        }
      />

      <div className="mb-6 flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 w-fit border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('announcements')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'announcements' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Annonces & Circulaires ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('messages')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'messages' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Messagerie directe {unreadCount > 0 ? `(${unreadCount} non lu${unreadCount > 1 ? 's' : ''})` : ''}
        </button>
      </div>

      {tab === 'announcements' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-slate-500">
                  {a.category} · Public : {a.audience} {a.event_date ? `· Événement le ${a.event_date}` : ''}
                </p>
                {canPublish && (
                  <button
                    type="button"
                    onClick={() => deleteAnnouncementMut.mutate(a.id)}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                    title="Supprimer l’annonce"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">{a.title}</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{a.body}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'messages' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {messages.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">Aucun message échangé pour le moment.</p>
          ) : (
            messages.map((m) => {
              const incoming = m.recipient_id === user?.id;
              return (
                <div key={m.id} className={`p-4 text-xs ${incoming && !m.is_read ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {m.subject}{' '}
                      <span className="font-normal text-slate-500">
                        · {incoming ? `De ${m.sender_name}` : `À ${m.recipient_name}`}
                      </span>
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-500">{m.created_at.slice(0, 16)}</span>
                      {incoming && !m.is_read && (
                        <button
                          type="button"
                          onClick={() => markReadMut.mutate(m.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] cursor-pointer"
                        >
                          <CheckCheck className="h-3 w-3" /> Marquer lu
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">{m.body}</p>
                </div>
              );
            })
          )}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Nouvelle annonce / circulaire">
        <form onSubmit={(e) => { e.preventDefault(); mut.mutate(); }} className="space-y-4 text-sm">
          <input required placeholder="Titre" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-3 gap-3">
            <select className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
              <option value="all">Tout l’établissement</option>
              <option value="parents">Parents</option>
              <option value="students">Élèves</option>
              <option value="staff">Personnel</option>
            </select>
            <input placeholder="Catégorie" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <input type="date" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} />
          </div>
          <textarea required rows={4} placeholder="Contenu du message…" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">Publier</button>
          </div>
        </form>
      </Modal>

      <Modal open={msgOpen} onClose={() => setMsgOpen(false)} title="Envoyer un message interne">
        <form onSubmit={(e) => { e.preventDefault(); sendMsgMut.mutate(); }} className="space-y-4 text-sm">
          <select required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" value={msgForm.recipient_id} onChange={(e) => setMsgForm({ ...msgForm, recipient_id: e.target.value })}>
            <option value="">Sélectionner un destinataire…</option>
            {recipients.map((r) => (
              <option key={r.id} value={r.id}>{r.full_name} ({r.email})</option>
            ))}
          </select>
          <input required placeholder="Objet" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} />
          <textarea required rows={4} placeholder="Message…" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMsgOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs cursor-pointer">Annuler</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
              <Send className="h-3.5 w-3.5" /> Envoyer
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
