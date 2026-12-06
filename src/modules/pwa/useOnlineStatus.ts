import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { offlineDb, type OfflineOperation } from '../../lib/offlineDb';

export function useOfflineSync() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pendingOps, setPendingOps] = useState<OfflineOperation[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<string | null>(null);

  const refreshQueue = useCallback(async () => {
    const ops = await offlineDb.operations.where('status').anyOf(['pending', 'conflict', 'error']).toArray();
    setPendingOps(ops);
  }, []);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) return;
    const ops = await offlineDb.operations.where('status').equals('pending').toArray();
    if (ops.length === 0) return;

    setIsSyncing(true);
    try {
      const res = await apiFetch<{
        results: Array<{ opId: string; status: 'synced' | 'conflict' | 'error'; message?: string }>;
      }>('/api/sync/batch', {
        method: 'POST',
        body: JSON.stringify({
          operations: ops.map((o) => ({ opId: o.opId, type: o.type, payload: o.payload })),
        }),
      });

      let syncedCount = 0;
      for (const r of res.results) {
        if (r.status === 'synced') syncedCount++;
        await offlineDb.operations.update(r.opId, {
          status: r.status,
          errorMessage: r.message,
        });
      }
      setLastSyncSummary(`${syncedCount} opération(s) synchronisée(s)`);
      await refreshQueue();
    } catch {
      setLastSyncSummary('Échec temporaire de synchronisation');
    } finally {
      setIsSyncing(false);
    }
  }, [refreshQueue]);

  useEffect(() => {
    refreshQueue();
    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshQueue, syncNow]);

  const clearResolved = async () => {
    await offlineDb.operations.where('status').anyOf(['synced', 'conflict', 'error']).delete();
    await refreshQueue();
  };

  return { isOnline, pendingOps, isSyncing, lastSyncSummary, syncNow, refreshQueue, clearResolved };
}
