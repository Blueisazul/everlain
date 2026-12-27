import type {
  DeviceMode,
  SyncEntityType,
  SyncPullResponse,
  SyncPushItem,
  SyncPushResponse,
} from '@everlain/core';
import type { EverlainRepository } from '../db/repository';
import { EverlainApiError, parseApiJsonResponse } from '../auth/authClient';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'conflicts';

export interface SyncStatusSnapshot {
  state: SyncState;
  lastSyncedAt: string | null;
  pendingCount: number;
  conflictCount: number;
  lastError: string | null;
}

export interface SyncTransport {
  pull(checkpoints: Partial<Record<SyncEntityType, number>>): Promise<SyncPullResponse>;
  push(mutations: SyncPushItem[]): Promise<SyncPushResponse>;
}

export class SyncHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'SyncHttpError';
  }
}

export class HttpSyncTransport implements SyncTransport {
  constructor(private readonly baseUrl = '') {}

  async pull(checkpoints: Partial<Record<SyncEntityType, number>>): Promise<SyncPullResponse> {
    const endpoint = `${this.baseUrl}/api/sync/pull`;
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ checkpoints, limit: 200 }),
    });
    try {
      return await parseApiJsonResponse<SyncPullResponse>(
        res,
        endpoint,
        `Error al descargar cambios (${res.status})`
      );
    } catch (err) {
      if (err instanceof EverlainApiError) {
        throw new SyncHttpError(err.status, err.message);
      }
      throw err;
    }
  }

  async push(mutations: SyncPushItem[]): Promise<SyncPushResponse> {
    const endpoint = `${this.baseUrl}/api/sync/push`;
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ mutations }),
    });
    try {
      return await parseApiJsonResponse<SyncPushResponse>(
        res,
        endpoint,
        `Error al enviar cambios (${res.status})`
      );
    } catch (err) {
      if (err instanceof EverlainApiError) {
        throw new SyncHttpError(err.status, err.message);
      }
      throw err;
    }
  }
}

const CHECKPOINT_STORAGE_PREFIX = 'everlain_sync_checkpoints_v1';

function getCheckpointKey(ownerId: string): string {
  const safeOwner = ownerId.trim() || 'local';
  return `${CHECKPOINT_STORAGE_PREFIX}:${safeOwner}`;
}

export class EverlainSyncEngine {
  private checkpoints: Record<SyncEntityType, number> = {
    categories: 0,
    subcategories: 0,
    notes: 0,
  };
  private syncing = false;
  private retryDelayMs = 1000;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<(status: SyncStatusSnapshot) => void>();
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly repo: EverlainRepository,
    private readonly transport: SyncTransport,
    private readonly deviceMode: DeviceMode
  ) {
    if (deviceMode === 'personal' && typeof localStorage !== 'undefined') {
      try {
        const scopedKey = getCheckpointKey(this.repo.getOwnerId());
        const saved =
          localStorage.getItem(scopedKey) ??
          localStorage.getItem(CHECKPOINT_STORAGE_PREFIX);
        if (saved) {
          this.checkpoints = { ...this.checkpoints, ...(JSON.parse(saved) as Record<SyncEntityType, number>) };
        }
      } catch {
        // ignore corrupted local checkpoints
      }
    }
  }

  subscribe(listener: (status: SyncStatusSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private saveCheckpoints(): void {
    if (this.deviceMode === 'personal' && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(
          getCheckpointKey(this.repo.getOwnerId()),
          JSON.stringify(this.checkpoints)
        );
      } catch {
        // ignore quota errors
      }
    }
  }

  private async emitStatus(state: SyncState): Promise<void> {
    const [pending, conflicts] = await Promise.all([
      this.repo.listPendingMutations(),
      this.repo.listConflicts(),
    ]);
    const snapshot: SyncStatusSnapshot = {
      state: conflicts.length > 0 && state === 'idle' ? 'conflicts' : state,
      lastSyncedAt: this.lastSyncedAt,
      pendingCount: pending.length,
      conflictCount: conflicts.length,
      lastError: this.lastError,
    };
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  async syncOnce(): Promise<SyncStatusSnapshot> {
    if (this.syncing) {
      return {
        state: 'syncing',
        lastSyncedAt: this.lastSyncedAt,
        pendingCount: (await this.repo.listPendingMutations()).length,
        conflictCount: (await this.repo.listConflicts()).length,
        lastError: this.lastError,
      };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await this.emitStatus('offline');
      return {
        state: 'offline',
        lastSyncedAt: this.lastSyncedAt,
        pendingCount: (await this.repo.listPendingMutations()).length,
        conflictCount: (await this.repo.listConflicts()).length,
        lastError: null,
      };
    }

    this.syncing = true;
    this.lastError = null;
    await this.emitStatus('syncing');

    try {
      // 1. Push local pending mutations
      const pending = await this.repo.listPendingMutations();
      if (pending.length > 0) {
        const pushRes = await this.transport.push(
          pending.map((m) => ({
            clientMutationId: m.clientMutationId,
            entityType: m.entityType,
            doc: m.doc,
            assumedMasterRevision: m.assumedMasterRevision,
          }))
        );

        for (const result of pushRes.results) {
          if (result.status === 'accepted') {
            await this.repo.applyAcceptedServerDoc(result.entityType, result.serverDoc);
          } else if (result.status === 'conflict') {
            const match = pending.find((p) => p.clientMutationId === result.clientMutationId);
            if (match) {
              await this.repo.recordConflict(
                result.entityType,
                result.entityId,
                match.doc,
                result.serverDoc
              );
            }
          }
        }
      }

      // 2. Pull remote changes since last checkpoints
      let keepPulling = true;
      let rounds = 0;
      while (keepPulling && rounds < 20) {
        rounds += 1;
        const pullRes = await this.transport.pull(this.checkpoints);
        const collections: SyncEntityType[] = ['categories', 'subcategories', 'notes'];
        let anyMore = false;

        for (const col of collections) {
          const batch = pullRes[col];
          for (const remoteDoc of batch.documents) {
            await this.repo.applyRemoteDocument(col, remoteDoc);
          }
          if (batch.checkpoint > this.checkpoints[col]) {
            this.checkpoints[col] = batch.checkpoint;
          }
          if (batch.hasMore) anyMore = true;
        }

        this.saveCheckpoints();
        keepPulling = anyMore;
      }

      this.retryDelayMs = 1000;
      this.lastSyncedAt = new Date().toISOString();
      this.syncing = false;
      const conflicts = await this.repo.listConflicts();
      const finalState: SyncState = conflicts.length > 0 ? 'conflicts' : 'idle';
      await this.emitStatus(finalState);
      return {
        state: finalState,
        lastSyncedAt: this.lastSyncedAt,
        pendingCount: (await this.repo.listPendingMutations()).length,
        conflictCount: conflicts.length,
        lastError: null,
      };
    } catch (err) {
      this.syncing = false;
      const isUnauthorized = err instanceof SyncHttpError && err.status === 401;
      this.lastError = isUnauthorized
        ? 'Sesión expirada o revocada. Inicia sesión nuevamente para sincronizar.'
        : err instanceof Error
          ? err.message
          : String(err);
      await this.emitStatus('error');
      // Never loop retries infinitely when authentication is expired/revoked
      if (!isUnauthorized) {
        this.scheduleRetry();
      }
      return {
        state: 'error',
        lastSyncedAt: this.lastSyncedAt,
        pendingCount: (await this.repo.listPendingMutations()).length,
        conflictCount: (await this.repo.listConflicts()).length,
        lastError: this.lastError,
      };
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const jitter = Math.floor(Math.random() * 400);
    const delay = Math.min(this.retryDelayMs + jitter, 30_000);
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, 30_000);
    this.retryTimer = setTimeout(() => {
      void this.syncOnce();
    }, delay);
  }

  dispose(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.listeners.clear();
  }
}
