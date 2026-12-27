import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEverlainApp } from '../app.js';
import { CouchDbSyncStore } from '../sync/couchStore.js';

/**
 * Faithful in-process HTTP mock of Apache CouchDB 3.x REST API
 * (PUT /db, POST /db/_index, GET/PUT /db/:id with _rev 409 check, POST /db/_find enforcing Mango index).
 * Used to verify CouchDbSyncStore protocol behavior when Docker/CouchDB is unavailable on the host.
 */
class MockCouchDbServer {
  private server = createServer((req, res) => void this.handle(req, res));
  private dbs = new Map<string, Map<string, Record<string, unknown>>>();
  private indexes = new Map<string, Set<string>>();
  public url = '';
  public lastAuthHeader = '';

  async start(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.server.listen(0, '127.0.0.1', () => {
        const addr = this.server.address() as AddressInfo;
        this.url = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  private async readBody(req: IncomingMessage): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  private sendJson(res: ServerResponse, status: number, body: unknown): void {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const auth = req.headers.authorization ?? '';
    this.lastAuthHeader = auth;
    const expected = `Basic ${Buffer.from('admin:secret_test').toString('base64')}`;
    if (auth !== expected) {
      return this.sendJson(res, 401, { error: 'unauthorized' });
    }

    const urlObj = new URL(req.url ?? '/', this.url);
    const segments = urlObj.pathname.split('/').filter(Boolean);
    const dbName = decodeURIComponent(segments[0] ?? '');

    if (segments.length === 1 && req.method === 'PUT') {
      if (this.dbs.has(dbName)) {
        return this.sendJson(res, 412, { error: 'file_exists' });
      }
      this.dbs.set(dbName, new Map());
      this.indexes.set(dbName, new Set());
      return this.sendJson(res, 201, { ok: true });
    }

    const db = this.dbs.get(dbName);
    if (!db) {
      return this.sendJson(res, 404, { error: 'not_found' });
    }

    if (segments[1] === '_index' && req.method === 'POST') {
      const body = JSON.parse(await this.readBody(req)) as {
        index: { fields: string[] };
        name: string;
      };
      this.indexes.get(dbName)!.add(body.index.fields.join(','));
      return this.sendJson(res, 200, { result: 'created', name: body.name });
    }

    if (segments[1] === '_find' && req.method === 'POST') {
      const body = JSON.parse(await this.readBody(req)) as {
        selector: { docType: string; ownerId: string; entityType: string; seq: { $gt: number } };
        limit?: number;
      };
      // Enforce that Mango index was created before allowing sorted _find (CouchDB 3.x behavior)
      if (!this.indexes.get(dbName)?.has('docType,ownerId,entityType,seq')) {
        return this.sendJson(res, 400, { error: 'no_usable_index' });
      }
      const docs = Array.from(db.values())
        .filter(
          (d) =>
            d.docType === body.selector.docType &&
            d.ownerId === body.selector.ownerId &&
            d.entityType === body.selector.entityType &&
            Number(d.seq) > body.selector.seq.$gt
        )
        .sort((a, b) => Number(a.seq) - Number(b.seq))
        .slice(0, body.limit ?? 200);
      return this.sendJson(res, 200, { docs });
    }

    const docId = decodeURIComponent(segments.slice(1).join('/'));
    if (req.method === 'GET') {
      const existing = db.get(docId);
      if (!existing) return this.sendJson(res, 404, { error: 'not_found' });
      return this.sendJson(res, 200, existing);
    }

    if (req.method === 'PUT') {
      const body = JSON.parse(await this.readBody(req)) as Record<string, unknown>;
      const existing = db.get(docId);
      if (existing && body._rev !== existing._rev) {
        return this.sendJson(res, 409, { error: 'conflict' });
      }
      const revNum = existing ? Number(String(existing._rev).split('-')[0]) + 1 : 1;
      const nextRev = `${revNum}-mock`;
      db.set(docId, { ...body, _id: docId, _rev: nextRev });
      return this.sendJson(res, 201, { ok: true, id: docId, rev: nextRev });
    }

    return this.sendJson(res, 405, { error: 'method_not_allowed' });
  }
}

function extractCookie(res: Response): string {
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

describe('Bloque C — CouchDbSyncStore protocol, Mango index, conflicts & user isolation', () => {
  const couch = new MockCouchDbServer();

  beforeAll(async () => {
    await couch.start();
  });

  afterAll(async () => {
    await couch.stop();
  });

  it('initializes DB + Mango index, syncs two instances, detects conflicts, and isolates users without leaking CouchDB credentials', async () => {
    const store = new CouchDbSyncStore({
      url: couch.url,
      username: 'admin',
      password: 'secret_test',
      database: 'everlain_sync_test',
    });

    const { app } = createEverlainApp({ syncStore: store });

    const regA = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        email: 'a@couch.local',
        password: 'StrongPassword123',
        name: 'User A',
        deviceMode: 'personal',
      }),
    });
    const cookieA = extractCookie(regA);

    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        email: 'b@couch.local',
        password: 'StrongPassword123',
        name: 'User B',
        deviceMode: 'personal',
      }),
    });
    const cookieB = extractCookie(regB);

    const baseNote = {
      id: 'n-couch-1',
      ownerId: 'local',
      categoryId: 'c-1',
      subcategoryId: 's-1',
      content: 'alina.01 blue',
      comment: 'couchdb',
      sortOrder: 0,
      revision: 0,
      createdAt: '2026-12-26T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
      _deleted: false,
    };

    // Push initial note
    const push1 = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'cm-1',
            entityType: 'notes',
            doc: baseNote,
            assumedMasterRevision: 0,
          },
        ],
      }),
    });
    const push1Text = await push1.text();
    expect(push1.status).toBe(200);
    // CouchDB credentials must never leak to client
    expect(push1Text).not.toContain('secret_test');
    const push1Body = JSON.parse(push1Text) as {
      results: Array<{ status: string; serverDoc: { revision: number } }>;
    };
    expect(push1Body.results[0].status).toBe('accepted');
    expect(push1Body.results[0].serverDoc.revision).toBe(1);

    // Idempotent retry returns accepted rev 1
    const retry1 = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'cm-1',
            entityType: 'notes',
            doc: baseNote,
            assumedMasterRevision: 0,
          },
        ],
      }),
    });
    const retryBody = (await retry1.json()) as {
      results: Array<{ status: string; serverDoc: { revision: number } }>;
    };
    expect(retryBody.results[0].status).toBe('accepted');
    expect(retryBody.results[0].serverDoc.revision).toBe(1);

    // Pull for User A succeeds via Mango index
    const pullA = await app.request('/api/sync/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({ checkpoints: { notes: 0 } }),
    });
    const pullABody = (await pullA.json()) as { notes: { documents: Array<{ content: string }> } };
    expect(pullABody.notes.documents).toHaveLength(1);
    expect(pullABody.notes.documents[0].content).toBe('alina.01 blue');

    // User B is strictly isolated
    const pullB = await app.request('/api/sync/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieB },
      body: JSON.stringify({ checkpoints: { notes: 0 } }),
    });
    const pullBBody = (await pullB.json()) as { notes: { documents: unknown[] } };
    expect(pullBBody.notes.documents).toHaveLength(0);

    // Concurrent edit conflict detection
    await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'cm-2',
            entityType: 'notes',
            doc: { ...baseNote, content: 'edit A' },
            assumedMasterRevision: 1,
          },
        ],
      }),
    });

    const conflictPush = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'cm-3',
            entityType: 'notes',
            doc: { ...baseNote, content: 'edit B stale' },
            assumedMasterRevision: 1,
          },
        ],
      }),
    });
    const conflictBody = (await conflictPush.json()) as {
      results: Array<{ status: string; serverDoc: { content: string; revision: number } }>;
    };
    expect(conflictBody.results[0].status).toBe('conflict');
    expect(conflictBody.results[0].serverDoc.content).toBe('edit A');
    expect(conflictBody.results[0].serverDoc.revision).toBe(2);
  });
});
