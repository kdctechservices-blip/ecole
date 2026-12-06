/**
 * EDUGEST — Supabase Realtime
 *
 * Abonnements en direct sur la publication `supabase_realtime` :
 *  - notifications : compteur de notifications non lues (cloche du bandeau)
 *  - messages      : synchronisation de la messagerie interne
 *  - attendance_records : appels/présence en cours (vie scolaire)
 *
 * Lorsque Supabase n'est pas configuré (mode SQLite local), les hooks
 * renvoient des valeurs neutres : la synchronisation reste à charge de l'API
 * Express et du polling existant.
 */
import { useEffect, useRef, useState } from 'react';
import type { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabase';

export { isSupabaseConfigured };

export interface RealtimeUnread {
  notifications: number;
  messages: number;
  online: boolean;
}

/**
 * Compte les notifications et messages non lus du profil courant via Realtime.
 * Affiche un compteur qui se met à jour en temps réel (insert/update/delete).
 */
export function useRealtimeUnread(userId: string | null | undefined): RealtimeUnread {
  const [unread, setUnread] = useState<RealtimeUnread>({ notifications: 0, messages: 0, online: false });
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) {
      setUnread({ notifications: 0, messages: 0, online: false });
      return;
    }

    let mounted = true;
    const channels = client.channel('edugest-unread', { config: {} });

    const refresh = async () => {
      const [notifRes, msgRes] = await Promise.all([
        client
          .from('notifications')
          .select('id')
          .eq('user_id', userIdRef.current as string)
          .eq('is_read', false),
        client
          .from('messages')
          .select('id')
          .eq('recipient_id', userIdRef.current as string)
          .eq('is_read', false),
      ]);
      if (!mounted) return;
      setUnread({
        notifications: notifRes.data?.length ?? 0,
        messages: msgRes.data?.length ?? 0,
        online: true,
      });
    };

    channels
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, refresh)
      .subscribe((status: REALTIME_SUBSCRIBE_STATES) => {
        if (!mounted) return;
        setUnread((prev) => ({ ...prev, online: status === 'SUBSCRIBED' }));
      });

    void refresh();

    return () => {
      mounted = false;
      void client.removeChannel(channels);
    };
  }, [userId]);

  return unread;
}

export type RealtimeTable = 'messages' | 'notifications' | 'attendance_records';

export interface RealtimeEvent<T = Record<string, unknown>> {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  schema: string;
  table: string;
  record: T;
  newRecord?: T;
  oldRecord?: T;
}

/**
 * Hook générique d'abonnement Realtime sur une table de la publication.
 * Le callback reçoit les événements (par défaut INSERT/UPDATE/DELETE).
 */
export function useRealtimeChannel(
  table: RealtimeTable,
  callback: (event: RealtimeEvent) => void,
  enabled = true
): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    const client = supabase;
    if (!client || !enabled || !isSupabaseConfigured) return;

    const channel = client.channel(`edugest-${table}`, { config: {} });
    channel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          const p = payload as unknown as {
            eventType: string;
            schema: string;
            table: string;
            record?: Record<string, unknown>;
            newRecord?: Record<string, unknown>;
            oldRecord?: Record<string, unknown>;
          };
          callbackRef.current({
            eventType: p.eventType as RealtimeEvent['eventType'],
            schema: p.schema,
            table: p.table,
            record: (p.record ?? {}) as RealtimeEvent['record'],
            newRecord: p.newRecord as RealtimeEvent['newRecord'],
            oldRecord: p.oldRecord as RealtimeEvent['oldRecord'],
          });
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [table, enabled]);
}
