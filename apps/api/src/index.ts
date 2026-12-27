import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createEverlainApp } from './app.js';
import { CouchDbSyncStore } from './sync/couchStore.js';
import { SqliteSyncStore } from './sync/sqliteStore.js';

const port = Number(process.env.PORT ?? 3001);
const dataDir = resolve(process.env.EVERLAIN_DATA_DIR ?? './data');
mkdirSync(dataDir, { recursive: true });

const authDbPath = resolve(dataDir, 'everlain-auth.db');
mkdirSync(dirname(authDbPath), { recursive: true });

const syncBackend = process.env.EVERLAIN_SYNC_BACKEND ?? 'sqlite';
const syncStore =
  syncBackend === 'couchdb'
    ? new CouchDbSyncStore({
        url: process.env.COUCHDB_URL ?? 'http://127.0.0.1:5984',
        username: process.env.COUCHDB_USER ?? 'everlain_admin',
        password: process.env.COUCHDB_PASSWORD ?? 'change_me_local_only',
        database: process.env.COUCHDB_DATABASE ?? 'everlain_sync',
      })
    : new SqliteSyncStore(resolve(dataDir, 'everlain-sync.db'));

const trustedOrigins = process.env.TRUSTED_ORIGINS
  ? process.env.TRUSTED_ORIGINS.split(',').map((s) => s.trim())
  : undefined;

const { app } = createEverlainApp({
  authOptions: { dbPath: authDbPath },
  syncStore,
  trustedOrigins,
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `[everlain-api] Escuchando en http://127.0.0.1:${info.port} (sync=${syncBackend})`
  );
});
