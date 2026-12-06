import Dexie, { type Table } from 'dexie';

export type SyncOpStatus = 'pending' | 'synced' | 'conflict' | 'error';

export interface OfflineOperation {
  opId: string;
  type: 'attendance' | 'draft_grade';
  label: string;
  payload: Record<string, unknown>;
  status: SyncOpStatus;
  errorMessage?: string;
  createdAt: string;
}

export interface CachedDataset {
  key: string;
  data: unknown;
  updatedAt: string;
}

class EdugestOfflineDB extends Dexie {
  operations!: Table<OfflineOperation, string>;
  cache!: Table<CachedDataset, string>;

  constructor() {
    super('edugest_offline_db');
    this.version(1).stores({
      operations: 'opId, type, status, createdAt',
      cache: 'key, updatedAt',
    });
  }
}

export const offlineDb = new EdugestOfflineDB();

export async function enqueueOfflineOperation(
  type: OfflineOperation['type'],
  label: string,
  payload: Record<string, unknown>
): Promise<OfflineOperation> {
  const op: OfflineOperation = {
    opId: crypto.randomUUID(),
    type,
    label,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  await offlineDb.operations.put(op);
  return op;
}

export async function cacheSnapshot(key: string, data: unknown): Promise<void> {
  try {
    await offlineDb.cache.put({
      key,
      data,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore quota errors on read cache
  }
}

export async function readCachedSnapshot<T>(key: string): Promise<T | null> {
  try {
    const row = await offlineDb.cache.get(key);
    return row ? (row.data as T) : null;
  } catch {
    return null;
  }
}
