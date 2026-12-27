import type {
  SyncDocument,
  SyncEntityType,
  SyncPullBatch,
  SyncPushItem,
  SyncPushResult,
} from '@everlain/core';
import type { SyncStoreAdapter } from './types.js';

export interface CouchDbConfig {
  url: string;
  username: string;
  password: string;
  database: string;
}

interface CouchStoredDoc {
  _id: string;
  _rev?: string;
  docType: 'entity';
  ownerId: string;
  entityType: SyncEntityType;
  entityId: string;
  revision: number;
  seq: number;
  payload: SyncDocument;
}

interface CouchMutationDoc {
  _id: string;
  _rev?: string;
  docType: 'mutation';
  ownerId: string;
  clientMutationId: string;
  result: SyncPushResult;
  createdAt: string;
}

/**
 * Self-hosted Apache CouchDB 3.x SyncStoreAdapter.
 * Credentials are kept strictly server-side inside Everlain API; CouchDB is never exposed
 * with admin privileges to clients.
 */
export class CouchDbSyncStore implements SyncStoreAdapter {
  private readonly authHeader: string;
  private readonly baseUrl: string;
  private initialized = false;
  private lastSeq = 0;

  constructor(config: CouchDbConfig) {
    this.baseUrl = `${config.url.replace(/\/$/, '')}/${encodeURIComponent(config.database)}`;
    this.authHeader = `Basic ${Buffer.from(`${config.username}:${config.password}`).toString('base64')}`;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    return fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: this.authHeader,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  }

  async ensureDatabase(): Promise<void> {
    if (this.initialized) return;

    const createRes = await this.request('', { method: 'PUT' });
    if (!createRes.ok && createRes.status !== 412) {
      throw new Error(
        `No se pudo inicializar CouchDB (${createRes.status}): ${await createRes.text()}`
      );
    }

    // Create Mango index required by Apache CouchDB 3.x for sorted pull queries
    const indexRes = await this.request('/_index', {
      method: 'POST',
      body: JSON.stringify({
        index: {
          fields: ['docType', 'ownerId', 'entityType', 'seq'],
        },
        name: 'idx_everlain_sync_pull',
        type: 'json',
      }),
    });

    if (!indexRes.ok) {
      throw new Error(
        `No se pudo crear índice Mango en CouchDB (${indexRes.status}): ${await indexRes.text()}`
      );
    }

    this.initialized = true;
  }

  private docId(ownerId: string, entityType: SyncEntityType, entityId: string): string {
    return `entity:${ownerId}:${entityType}:${entityId}`;
  }

  private mutationDocId(ownerId: string, clientMutationId: string): string {
    return `mutation:${ownerId}:${clientMutationId}`;
  }

  private nextSeq(): number {
    const now = Date.now();
    this.lastSeq = now > this.lastSeq ? now : this.lastSeq + 1;
    return this.lastSeq;
  }

  async pull(
    ownerId: string,
    entityType: SyncEntityType,
    sinceSeq: number,
    limit: number
  ): Promise<SyncPullBatch> {
    await this.ensureDatabase();
    const safeLimit = Math.max(1, Math.min(limit, 500));
    const res = await this.request('/_find', {
      method: 'POST',
      body: JSON.stringify({
        selector: {
          docType: 'entity',
          ownerId,
          entityType,
          seq: { $gt: sinceSeq },
        },
        sort: [{ docType: 'asc' }, { ownerId: 'asc' }, { entityType: 'asc' }, { seq: 'asc' }],
        limit: safeLimit + 1,
      }),
    });

    if (!res.ok) {
      throw new Error(`Error en CouchDB pull (${res.status}): ${await res.text()}`);
    }

    const body = (await res.json()) as { docs: CouchStoredDoc[] };
    const docs = body.docs ?? [];
    const hasMore = docs.length > safeLimit;
    const slice = hasMore ? docs.slice(0, safeLimit) : docs;
    const documents = slice.map((d) => d.payload);
    const checkpoint = slice.length > 0 ? slice[slice.length - 1].seq : sinceSeq;

    return { documents, checkpoint, hasMore };
  }

  async push(ownerId: string, mutations: SyncPushItem[]): Promise<SyncPushResult[]> {
    await this.ensureDatabase();
    const results: SyncPushResult[] = [];

    for (const item of mutations) {
      // Idempotency check
      const mutId = this.mutationDocId(ownerId, item.clientMutationId);
      const mutRes = await this.request(`/${encodeURIComponent(mutId)}`, { method: 'GET' });
      if (mutRes.ok) {
        const storedMut = (await mutRes.json()) as CouchMutationDoc;
        results.push(storedMut.result);
        continue;
      }

      const id = this.docId(ownerId, item.entityType, item.doc.id);
      const getRes = await this.request(`/${encodeURIComponent(id)}`, { method: 'GET' });

      let existing: CouchStoredDoc | null = null;
      if (getRes.ok) {
        existing = (await getRes.json()) as CouchStoredDoc;
      } else if (getRes.status !== 404) {
        throw new Error(`Error leyendo documento CouchDB (${getRes.status})`);
      }

      const currentRevision = existing ? existing.revision : 0;
      if (existing && currentRevision !== item.assumedMasterRevision) {
        results.push({
          clientMutationId: item.clientMutationId,
          entityType: item.entityType,
          entityId: item.doc.id,
          status: 'conflict',
          serverDoc: existing.payload,
        });
        continue;
      }

      const nextRevision = currentRevision + 1;
      const seq = this.nextSeq();
      const serverDoc: SyncDocument = {
        ...item.doc,
        ownerId,
        revision: nextRevision,
        updatedAt: new Date().toISOString(),
      };

      const nextStored: CouchStoredDoc = {
        _id: id,
        ...(existing?._rev ? { _rev: existing._rev } : {}),
        docType: 'entity',
        ownerId,
        entityType: item.entityType,
        entityId: serverDoc.id,
        revision: nextRevision,
        seq,
        payload: serverDoc,
      };

      const putRes = await this.request(`/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(nextStored),
      });

      if (putRes.status === 409) {
        const latestRes = await this.request(`/${encodeURIComponent(id)}`, { method: 'GET' });
        const latest = (await latestRes.json()) as CouchStoredDoc;
        results.push({
          clientMutationId: item.clientMutationId,
          entityType: item.entityType,
          entityId: item.doc.id,
          status: 'conflict',
          serverDoc: latest.payload,
        });
        continue;
      }

      if (!putRes.ok) {
        throw new Error(`Error escribiendo en CouchDB (${putRes.status}): ${await putRes.text()}`);
      }

      const accepted: SyncPushResult = {
        clientMutationId: item.clientMutationId,
        entityType: item.entityType,
        entityId: serverDoc.id,
        status: 'accepted',
        serverDoc,
        seq,
      };

      // Persist idempotency record (best-effort; ignore 409 if already stored)
      const mutRecord: CouchMutationDoc = {
        _id: mutId,
        docType: 'mutation',
        ownerId,
        clientMutationId: item.clientMutationId,
        result: accepted,
        createdAt: new Date().toISOString(),
      };
      await this.request(`/${encodeURIComponent(mutId)}`, {
        method: 'PUT',
        body: JSON.stringify(mutRecord),
      });

      results.push(accepted);
    }

    return results;
  }
}
