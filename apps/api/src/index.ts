import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createEverlainApp } from './app.js';
import { CouchDbSyncStore } from './sync/couchStore.js';
import { SqliteSyncStore } from './sync/sqliteStore.js';

const port = Number(process.env.PORT ?? 3001);
const hostname = process.env.HOST ?? '127.0.0.1';
const dataDir = resolve(process.env.EVERLAIN_DATA_DIR ?? './data');
mkdirSync(dataDir, { recursive: true });

const authDbPath = resolve(process.env.EVERLAIN_AUTH_DB_PATH ?? resolve(dataDir, 'everlain-auth.db'));
mkdirSync(dirname(authDbPath), { recursive: true });

const syncBackend = process.env.EVERLAIN_SYNC_BACKEND ?? 'sqlite';
let syncStore;
if (syncBackend === 'couchdb') {
  const username = process.env.COUCHDB_USER;
  const password = process.env.COUCHDB_PASSWORD;
  if (!username || !password) {
    throw new Error(
      'EVERLAIN_SYNC_BACKEND=couchdb requiere definir COUCHDB_USER y COUCHDB_PASSWORD.'
    );
  }
  syncStore = new CouchDbSyncStore({
    url: process.env.COUCHDB_URL ?? 'http://127.0.0.1:5984',
    username,
    password,
    database: process.env.COUCHDB_DATABASE ?? 'everlain_sync',
  });
} else {
  syncStore = new SqliteSyncStore(resolve(dataDir, 'everlain-sync.db'));
}

const trustedOrigins = process.env.TRUSTED_ORIGINS
  ? process.env.TRUSTED_ORIGINS.split(',').map((s) => s.trim())
  : undefined;

const { app } = createEverlainApp({
  authOptions: { dbPath: authDbPath },
  syncStore,
  trustedOrigins,
});

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(
    `[everlain-api] Escuchando en http://${hostname}:${info.port} (sync=${syncBackend})`
  );
});
