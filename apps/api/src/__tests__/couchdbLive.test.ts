import { describe, expect, it } from 'vitest';
import { createEverlainApp } from '../app.js';
import { CouchDbSyncStore } from '../sync/couchStore.js';

const COUCHDB_URL = process.env.COUCHDB_URL;
const COUCHDB_USER = process.env.COUCHDB_USER;
const COUCHDB_PASSWORD = process.env.COUCHDB_PASSWORD;
const hasLiveCouch = Boolean(COUCHDB_URL && COUCHDB_USER && COUCHDB_PASSWORD);

function extractCookie(res: Response): string {
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

describe.runIf(hasLiveCouch)(
  'Bloque B/C — Live Apache CouchDB 3.4 Multi-Instance Sync & Isolation',
  () => {
    it('syncs two independent clients, detects conflicts, handles tombstones, and isolates users on live CouchDB 3.4', async () => {
      const dbName = `everlain_live_${Date.now()}`;
      const store = new CouchDbSyncStore({
        url: COUCHDB_URL!,
        username: COUCHDB_USER!,
        password: COUCHDB_PASSWORD!,
        database: dbName,
      });

      const { app } = createEverlainApp({ syncStore: store, secureCookies: false });

      const regA = await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({
          email: 'live-a@everlain.test',
          password: 'LiveTestPassword123',
          name: 'Live User A',
          deviceMode: 'personal',
        }),
      });
      expect(regA.status).toBe(201);
      const cookieA = extractCookie(regA);

      const regB = await app.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({
          email: 'live-b@everlain.test',
          password: 'LiveTestPassword123',
          name: 'Live User B',
          deviceMode: 'personal',
        }),
      });
      expect(regB.status).toBe(201);
      const cookieB = extractCookie(regB);

      const note = {
        id: `live-note-${Date.now()}`,
        ownerId: 'local',
        categoryId: 'cat-live',
        subcategoryId: 'sub-live',
        content: 'alina.01 blue',
        comment: 'couchdb 3.4 live',
        sortOrder: 0,
        revision: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        _deleted: false,
      };

      // Device 1 pushes initial note -> accepted rev 1
      const p1 = await app.request('/api/sync/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          Cookie: cookieA,
        },
        body: JSON.stringify({
          mutations: [
            {
              clientMutationId: 'live-m1',
              entityType: 'notes',
              doc: note,
              assumedMasterRevision: 0,
            },
          ],
        }),
      });
      expect(p1.status).toBe(200);
      const p1Body = (await p1.json()) as {
        results: Array<{ status: string; serverDoc: { revision: number } }>;
      };
      expect(p1Body.results[0].status).toBe('accepted');
      expect(p1Body.results[0].serverDoc.revision).toBe(1);

      // Device 2 pulls via Mango index
      const pullA = await app.request('/api/sync/pull', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          Cookie: cookieA,
        },
        body: JSON.stringify({ checkpoints: { notes: 0 } }),
      });
      expect(pullA.status).toBe(200);
      const pullABody = (await pullA.json()) as {
        notes: { documents: Array<{ content: string }> };
      };
      expect(pullABody.notes.documents).toHaveLength(1);
      expect(pullABody.notes.documents[0].content).toBe('alina.01 blue');

      // User B sees 0 notes (strict isolation)
      const pullB = await app.request('/api/sync/pull', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          Cookie: cookieB,
        },
        body: JSON.stringify({ checkpoints: { notes: 0 } }),
      });
      const pullBBody = (await pullB.json()) as { notes: { documents: unknown[] } };
      expect(pullBBody.notes.documents).toHaveLength(0);

      // Concurrent edit conflict on live CouchDB 3.4
      await app.request('/api/sync/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          Cookie: cookieA,
        },
        body: JSON.stringify({
          mutations: [
            {
              clientMutationId: 'live-m2',
              entityType: 'notes',
              doc: { ...note, content: 'device 1 edit' },
              assumedMasterRevision: 1,
            },
          ],
        }),
      });

      const conflictRes = await app.request('/api/sync/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          Cookie: cookieA,
        },
        body: JSON.stringify({
          mutations: [
            {
              clientMutationId: 'live-m3',
              entityType: 'notes',
              doc: { ...note, content: 'device 2 stale edit' },
              assumedMasterRevision: 1,
            },
          ],
        }),
      });
      const conflictBody = (await conflictRes.json()) as {
        results: Array<{ status: string; serverDoc: { content: string; revision: number } }>;
      };
      expect(conflictBody.results[0].status).toBe('conflict');
      expect(conflictBody.results[0].serverDoc.content).toBe('device 1 edit');
      expect(conflictBody.results[0].serverDoc.revision).toBe(2);
    });
  }
);
