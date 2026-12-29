import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { describe, expect, it } from 'vitest';
import { createEverlainApp } from '../app.js';
import { createStorageProvider } from '../storage/storageProvider.js';
import { GitHubAppBroker } from '../github/githubAppBroker.js';

interface RunningServer {
  baseUrl: string;
  close: () => Promise<void>;
}

async function startIndependentServer(dataDir: string, port = 39411): Promise<RunningServer> {
  const storage = createStorageProvider({ backend: 'sqlite', dataDir });
  const broker = new GitHubAppBroker({ dbPath: join(dataDir, 'everlain-github-broker.db') });
  const expectedOrigin = `http://127.0.0.1:${port}`;
  const { app, auth } = createEverlainApp({
    authOptions: { dbPath: join(dataDir, 'everlain-auth.db') },
    syncStore: storage.syncStore,
    githubBroker: broker,
    allowSelfRegistration: false,
    secureCookies: false,
    trustedOrigins: [expectedOrigin],
  });

  // Provision personal user Santi and a second user for isolation verification
  auth.bootstrapUser({
    identifier: 'Santi',
    password: 'ServerE2EPassword#2026',
    name: 'Santi',
  });
  auth.bootstrapUser({
    identifier: 'otro_usuario',
    password: 'OtherUserPassword#2026',
    name: 'Otro',
  });

  return await new Promise<RunningServer>((resolvePromise) => {
    const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, (info) => {
      const baseUrl = `http://127.0.0.1:${info.port}`;
      resolvePromise({
        baseUrl,
        close: async () => {
          await new Promise<void>((done) => server.close(() => done()));
          auth.close();
          storage.close();
          broker.close();
        },
      });
    });
  });
}

describe('EV-002 — Real Independent Server Two-Device Sync, Restart Recovery & User Isolation E2E', () => {
  it('syncs Device A -> Device B using ONLY ID+Password, survives full server restart, and isolates users', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'everlain-ev002-'));
    let server = await startIndependentServer(dataDir);

    try {
      const originHeader = server.baseUrl;

      // 1. Device A logs in with ONLY ID + Password (no GitHub token, no portable code)
      const loginA = await fetch(`${server.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: originHeader },
        body: JSON.stringify({
          identifier: 'Santi',
          password: 'ServerE2EPassword#2026',
          deviceMode: 'personal',
        }),
      });
      expect(loginA.status).toBe(200);
      const cookieA = loginA.headers.get('set-cookie')!.split(';')[0];

      // 2. Device A creates a category, subcategory, and note, then pushes to independent server
      const now = '2026-12-29T14:00:00.000Z';
      const pushA = await fetch(`${server.baseUrl}/api/sync/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: originHeader, Cookie: cookieA },
        body: JSON.stringify({
          mutations: [
            {
              clientMutationId: 'mut-cat-1',
              entityType: 'categories',
              assumedMasterRevision: 0,
              doc: {
                id: 'cat-work',
                ownerId: 'local',
                name: 'Trabajo',
                sortOrder: 0,
                revision: 0,
                createdAt: now,
                updatedAt: now,
                _deleted: false,
              },
            },
            {
              clientMutationId: 'mut-sub-1',
              entityType: 'subcategories',
              assumedMasterRevision: 0,
              doc: {
                id: 'sub-ideas',
                ownerId: 'local',
                categoryId: 'cat-work',
                name: 'Ideas',
                sortOrder: 0,
                revision: 0,
                createdAt: now,
                updatedAt: now,
                _deleted: false,
              },
            },
            {
              clientMutationId: 'mut-note-1',
              entityType: 'notes',
              assumedMasterRevision: 0,
              doc: {
                id: 'note-1',
                ownerId: 'local',
                categoryId: 'cat-work',
                subcategoryId: 'sub-ideas',
                content: 'Nota creada desde Dispositivo A',
                comment: 'primer dispositivo',
                sortOrder: 0,
                revision: 0,
                createdAt: now,
                updatedAt: now,
                _deleted: false,
              },
            },
          ],
        }),
      });
      expect(pushA.status).toBe(200);

      // 3. Brand-new Device B logs in with ONLY ID + Password and pulls all data automatically
      const loginB = await fetch(`${server.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: originHeader },
        body: JSON.stringify({
          identifier: 'Santi',
          password: 'ServerE2EPassword#2026',
          deviceMode: 'personal',
        }),
      });
      expect(loginB.status).toBe(200);
      const cookieB = loginB.headers.get('set-cookie')!.split(';')[0];

      const pullB = await fetch(`${server.baseUrl}/api/sync/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: originHeader, Cookie: cookieB },
        body: JSON.stringify({ checkpoints: { categories: 0, subcategories: 0, notes: 0 } }),
      });
      expect(pullB.status).toBe(200);
      const pullBJson = (await pullB.json()) as {
        categories: { documents: Array<{ id: string; name: string }> };
        notes: { documents: Array<{ id: string; content: string; revision: number }> };
      };
      expect(pullBJson.categories.documents).toHaveLength(1);
      expect(pullBJson.notes.documents).toHaveLength(1);
      expect(pullBJson.notes.documents[0].content).toBe('Nota creada desde Dispositivo A');

      // 4. Device B edits the note and pushes rev 2
      const pushB = await fetch(`${server.baseUrl}/api/sync/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: originHeader, Cookie: cookieB },
        body: JSON.stringify({
          mutations: [
            {
              clientMutationId: 'mut-note-2',
              entityType: 'notes',
              assumedMasterRevision: pullBJson.notes.documents[0].revision,
              doc: {
                id: 'note-1',
                ownerId: 'local',
                categoryId: 'cat-work',
                subcategoryId: 'sub-ideas',
                content: 'Nota editada desde Dispositivo B',
                comment: 'actualizada',
                sortOrder: 0,
                revision: pullBJson.notes.documents[0].revision,
                createdAt: now,
                updatedAt: '2026-12-29T14:05:00.000Z',
                _deleted: false,
              },
            },
          ],
        }),
      });
      expect(pushB.status).toBe(200);

      // 5. FULL INDEPENDENT SERVER RESTART (close all SQLite DBs & boot fresh server on same dataDir)
      await server.close();
      server = await startIndependentServer(dataDir, 39412);

      // 6. Device A re-authenticates after server restart and receives Device B's edit!
      const reloginA = await fetch(`${server.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: server.baseUrl },
        body: JSON.stringify({
          identifier: 'Santi',
          password: 'ServerE2EPassword#2026',
          deviceMode: 'personal',
        }),
      });
      expect(reloginA.status).toBe(200);
      const cookieA2 = reloginA.headers.get('set-cookie')!.split(';')[0];

      const pullAfterRestart = await fetch(`${server.baseUrl}/api/sync/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: server.baseUrl, Cookie: cookieA2 },
        body: JSON.stringify({ checkpoints: { categories: 0, subcategories: 0, notes: 0 } }),
      });
      expect(pullAfterRestart.status).toBe(200);
      const afterRestartJson = (await pullAfterRestart.json()) as {
        notes: { documents: Array<{ id: string; content: string }> };
      };
      expect(afterRestartJson.notes.documents).toHaveLength(1);
      expect(afterRestartJson.notes.documents[0].content).toBe('Nota editada desde Dispositivo B');

      // 7. Strict user isolation: otro_usuario sees ZERO of Santi's notes
      const loginOther = await fetch(`${server.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: server.baseUrl },
        body: JSON.stringify({
          identifier: 'otro_usuario',
          password: 'OtherUserPassword#2026',
          deviceMode: 'personal',
        }),
      });
      const cookieOther = loginOther.headers.get('set-cookie')!.split(';')[0];
      const pullOther = await fetch(`${server.baseUrl}/api/sync/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: server.baseUrl, Cookie: cookieOther },
        body: JSON.stringify({ checkpoints: { categories: 0, subcategories: 0, notes: 0 } }),
      });
      const otherJson = (await pullOther.json()) as {
        categories: { documents: unknown[] };
        notes: { documents: unknown[] };
      };
      expect(otherJson.categories.documents).toHaveLength(0);
      expect(otherJson.notes.documents).toHaveLength(0);
    } finally {
      await server.close();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
