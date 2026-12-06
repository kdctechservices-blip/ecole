import React from 'react';
import { RefreshCw, WifiOff, AlertTriangle } from 'lucide-react';
import { useOfflineSync } from './useOnlineStatus';

export const OfflineSyncBanner: React.FC = () => {
  const { isOnline, pendingOps, isSyncing, syncNow, lastSyncSummary, clearResolved } = useOfflineSync();

  if (isOnline && pendingOps.length === 0 && !lastSyncSummary) {
    return null;
  }

  return (
    <div className="no-print border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 px-4 py-2 text-xs">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
          {!isOnline ? (
            <>
              <WifiOff className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                Mode hors ligne actif — consultation en cache et file locale ({pendingOps.length} en attente).
              </span>
            </>
          ) : pendingOps.length > 0 ? (
            <>
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                {pendingOps.length} opération(s) locale(s) en attente de synchronisation serveur.
              </span>
            </>
          ) : (
            <span className="text-emerald-700 dark:text-emerald-400">{lastSyncSummary}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isOnline && pendingOps.some((o) => o.status === 'pending') && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void syncNow()}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Synchroniser
            </button>
          )}
          {pendingOps.some((o) => o.status === 'conflict' || o.status === 'error') && (
            <button
              type="button"
              onClick={() => void clearResolved()}
              className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
            >
              Purger conflits
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
