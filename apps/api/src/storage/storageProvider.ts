import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CouchDbSyncStore } from '../sync/couchStore.js';
import { SqliteSyncStore } from '../sync/sqliteStore.js';
import type { SyncStoreAdapter } from '../sync/types.js';

export type StorageBackendKind = 'sqlite' | 'couchdb';

export interface StorageProviderConfig {
  backend: StorageBackendKind;
  dataDir: string;
  couchdb?: {
    url: string;
    username: string;
    password: string;
    database: string;
  };
}

/**
 * Decoupled server-side StorageProvider abstraction (EV-002).
 * Allows running Everlain's independent server on local SQLite (zero external services)
 * or self-hosted Apache CouchDB without changing API routes or client sync logic.
 */
export interface StorageProvider {
  readonly kind: StorageBackendKind;
  readonly syncStore: SyncStoreAdapter;
  readonly dataDir: string;
  close(): void;
}

export function createStorageProvider(config: StorageProviderConfig): StorageProvider {
  const resolvedDir = resolve(config.dataDir);
  mkdirSync(resolvedDir, { recursive: true });

  if (config.backend === 'couchdb') {
    if (!config.couchdb?.username || !config.couchdb?.password) {
      throw new Error(
        'EVERLAIN_SYNC_BACKEND=couchdb requiere definir COUCHDB_USER y COUCHDB_PASSWORD.'
      );
    }
    const store = new CouchDbSyncStore({
      url: config.couchdb.url,
      username: config.couchdb.username,
      password: config.couchdb.password,
      database: config.couchdb.database,
    });
    return {
      kind: 'couchdb',
      syncStore: store,
      dataDir: resolvedDir,
      close: () => {
        // HTTP client has no local file descriptor to close
      },
    };
  }

  const syncDbPath = resolve(resolvedDir, 'everlain-sync.db');
  mkdirSync(dirname(syncDbPath), { recursive: true });
  const sqliteStore = new SqliteSyncStore(syncDbPath);
  return {
    kind: 'sqlite',
    syncStore: sqliteStore,
    dataDir: resolvedDir,
    close: () => {
      sqliteStore.close();
    },
  };
}
