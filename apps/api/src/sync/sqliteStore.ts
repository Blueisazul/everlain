import { DatabaseSync } from 'node:sqlite';
import type {
  SyncDocument,
  SyncEntityType,
  SyncPullBatch,
  SyncPushItem,
  SyncPushResult,
} from '@everlain/core';
import type { SyncStoreAdapter } from './types.js';

interface StoredRow {
  owner_id: string;
  entity_type: string;
  entity_id: string;
  revision: number;
  seq: number;
  doc_json: string;
}

interface MutationRow {
  result_json: string;
}

/**
 * Zero-Docker, zero-cost SQLite SyncStoreAdapter built on Node.js native `node:sqlite`.
 * Provides full optimistic concurrency control, idempotent mutations, tombstones,
 * and strict per-owner isolation.
 */
export class SqliteSyncStore implements SyncStoreAdapter {
  private db: DatabaseSync;

  constructor(dbPath = ':memory:') {
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sync_documents (
        owner_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        doc_json TEXT NOT NULL,
        PRIMARY KEY (owner_id, entity_type, entity_id)
      );
      CREATE INDEX IF NOT EXISTS idx_sync_docs_seq
        ON sync_documents (owner_id, entity_type, seq);

      CREATE TABLE IF NOT EXISTS sync_sequences (
        owner_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        last_seq INTEGER NOT NULL,
        PRIMARY KEY (owner_id, entity_type)
      );

      CREATE TABLE IF NOT EXISTS sync_mutations (
        owner_id TEXT NOT NULL,
        client_mutation_id TEXT NOT NULL,
        result_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (owner_id, client_mutation_id)
      );
    `);
  }

  private nextSeq(ownerId: string, entityType: SyncEntityType): number {
    const row = this.db
      .prepare(
        'SELECT last_seq FROM sync_sequences WHERE owner_id = ? AND entity_type = ?'
      )
      .get(ownerId, entityType) as { last_seq: number } | undefined;

    const next = (row?.last_seq ?? 0) + 1;
    this.db
      .prepare(
        `INSERT INTO sync_sequences (owner_id, entity_type, last_seq)
         VALUES (?, ?, ?)
         ON CONFLICT(owner_id, entity_type) DO UPDATE SET last_seq = excluded.last_seq`
      )
      .run(ownerId, entityType, next);
    return next;
  }

  async pull(
    ownerId: string,
    entityType: SyncEntityType,
    sinceSeq: number,
    limit: number
  ): Promise<SyncPullBatch> {
    const safeLimit = Math.max(1, Math.min(limit, 500));
    const rows = this.db
      .prepare(
        `SELECT owner_id, entity_type, entity_id, revision, seq, doc_json
         FROM sync_documents
         WHERE owner_id = ? AND entity_type = ? AND seq > ?
         ORDER BY seq ASC
         LIMIT ?`
      )
      .all(ownerId, entityType, sinceSeq, safeLimit + 1) as unknown as StoredRow[];

    const hasMore = rows.length > safeLimit;
    const slice = hasMore ? rows.slice(0, safeLimit) : rows;
    const documents = slice.map((r) => JSON.parse(r.doc_json) as SyncDocument);
    const checkpoint = slice.length > 0 ? slice[slice.length - 1].seq : sinceSeq;

    return {
      documents,
      checkpoint,
      hasMore,
    };
  }

  async push(ownerId: string, mutations: SyncPushItem[]): Promise<SyncPushResult[]> {
    const results: SyncPushResult[] = [];

    for (const item of mutations) {
      // Idempotency check: return cached result if client retries the exact same mutation
      const existingMutation = this.db
        .prepare(
          'SELECT result_json FROM sync_mutations WHERE owner_id = ? AND client_mutation_id = ?'
        )
        .get(ownerId, item.clientMutationId) as unknown as MutationRow | undefined;

      if (existingMutation) {
        results.push(JSON.parse(existingMutation.result_json) as SyncPushResult);
        continue;
      }

      const currentRow = this.db
        .prepare(
          `SELECT owner_id, entity_type, entity_id, revision, seq, doc_json
           FROM sync_documents
           WHERE owner_id = ? AND entity_type = ? AND entity_id = ?`
        )
        .get(ownerId, item.entityType, item.doc.id) as unknown as StoredRow | undefined;

      const currentRevision = currentRow ? currentRow.revision : 0;

      if (currentRevision !== item.assumedMasterRevision && currentRow) {
        // Concurrent edit detected: reject without silent overwrite
        const conflictResult: SyncPushResult = {
          clientMutationId: item.clientMutationId,
          entityType: item.entityType,
          entityId: item.doc.id,
          status: 'conflict',
          serverDoc: JSON.parse(currentRow.doc_json) as SyncDocument,
        };
        results.push(conflictResult);
        continue;
      }

      const newRevision = currentRevision + 1;
      const newSeq = this.nextSeq(ownerId, item.entityType);
      const serverDoc: SyncDocument = {
        ...item.doc,
        ownerId,
        revision: newRevision,
        updatedAt: new Date().toISOString(),
      };

      this.db
        .prepare(
          `INSERT INTO sync_documents (owner_id, entity_type, entity_id, revision, seq, doc_json)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(owner_id, entity_type, entity_id)
           DO UPDATE SET revision = excluded.revision, seq = excluded.seq, doc_json = excluded.doc_json`
        )
        .run(
          ownerId,
          item.entityType,
          serverDoc.id,
          newRevision,
          newSeq,
          JSON.stringify(serverDoc)
        );

      const acceptedResult: SyncPushResult = {
        clientMutationId: item.clientMutationId,
        entityType: item.entityType,
        entityId: serverDoc.id,
        status: 'accepted',
        serverDoc,
        seq: newSeq,
      };

      this.db
        .prepare(
          `INSERT INTO sync_mutations (owner_id, client_mutation_id, result_json, created_at)
           VALUES (?, ?, ?, ?)`
        )
        .run(ownerId, item.clientMutationId, JSON.stringify(acceptedResult), new Date().toISOString());

      results.push(acceptedResult);
    }

    return results;
  }

  close(): void {
    this.db.close();
  }
}
