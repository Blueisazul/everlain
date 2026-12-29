import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createEverlainApp } from './app.js';
import { GitHubAppBroker } from './github/githubAppBroker.js';
import { createStorageProvider, type StorageBackendKind } from './storage/storageProvider.js';

const port = Number(process.env.PORT ?? 3001);
const hostname = process.env.HOST ?? '127.0.0.1';
const dataDir = resolve(process.env.EVERLAIN_DATA_DIR ?? './data');
mkdirSync(dataDir, { recursive: true });

const authDbPath = resolve(process.env.EVERLAIN_AUTH_DB_PATH ?? resolve(dataDir, 'everlain-auth.db'));
mkdirSync(dirname(authDbPath), { recursive: true });

const syncBackend: StorageBackendKind =
  process.env.EVERLAIN_SYNC_BACKEND === 'couchdb' ? 'couchdb' : 'sqlite';

const storageProvider = createStorageProvider({
  backend: syncBackend,
  dataDir,
  couchdb:
    syncBackend === 'couchdb'
      ? {
          url: process.env.COUCHDB_URL ?? 'http://127.0.0.1:5984',
          username: process.env.COUCHDB_USER ?? '',
          password: process.env.COUCHDB_PASSWORD ?? '',
          database: process.env.COUCHDB_DATABASE ?? 'everlain_sync',
        }
      : undefined,
});

const trustedOrigins = process.env.TRUSTED_ORIGINS
  ? process.env.TRUSTED_ORIGINS.split(',').map((s) => s.trim())
  : undefined;

const githubBroker = new GitHubAppBroker({
  dbPath: resolve(dataDir, 'everlain-github-broker.db'),
});

const { app, auth } = createEverlainApp({
  authOptions: { dbPath: authDbPath },
  syncStore: storageProvider.syncStore,
  githubBroker,
  trustedOrigins,
});

// Optional same-origin static web hosting (100% OSS, zero extra dependencies)
// Allows pure ID + Password login from ANY browser without CORS, tokens, or portable codes.
const webDistDir = resolve(process.env.EVERLAIN_WEB_DIST ?? resolve(process.cwd(), '../web/dist'));
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

if (existsSync(join(webDistDir, 'index.html'))) {
  app.get('*', (c) => {
    if (c.req.path.startsWith('/api/')) {
      return c.json({ error: 'Ruta de API no encontrada.' }, 404);
    }
    const cleanRel = c.req.path.replace(/^\/+/, '');
    const candidate = resolve(webDistDir, cleanRel || 'index.html');
    const safeFile =
      candidate.startsWith(webDistDir) && existsSync(candidate) && statSync(candidate).isFile()
        ? candidate
        : join(webDistDir, 'index.html');
    const content = readFileSync(safeFile);
    const mime = MIME_TYPES[extname(safeFile).toLowerCase()] ?? 'application/octet-stream';
    return new Response(content, {
      status: 200,
      headers: {
        'Content-Type': mime,
        ...(safeFile.endsWith('index.html') ? { 'Cache-Control': 'no-cache' } : {}),
      },
    });
  });
}

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(
    `[everlain-api] Escuchando en http://${hostname}:${info.port} (storage=${storageProvider.kind}, web=${existsSync(join(webDistDir, 'index.html')) ? 'same-origin' : 'api-only'})`
  );
});

const shutdown = (signal: string) => {
  console.log(`[everlain-api] Recibida señal ${signal}, cerrando servidor y bases SQLite...`);
  server.close(() => {
    auth.close();
    storageProvider.close();
    githubBroker.close();
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
