import { describe, expect, it } from 'vitest';
import type {
  SyncEntityType,
  SyncPullResponse,
  SyncPushItem,
  SyncPushResponse,
} from '@everlain/core';
import { destroyEverlainDatabase, openEverlainDatabase } from '../db/database';
import { EverlainRepository } from '../db/repository';
import { EverlainSyncEngine, SyncHttpError, type SyncTransport } from '../sync/syncEngine';

class DisconnectableTransport implements SyncTransport {
  public online = true;
  public unauthorized = false;
  private seq = 0;
  private store = new Map<string, { seq: number; entityType: SyncEntityType; doc: any }>();

  async pull(checkpoints: Partial<Record<SyncEntityType, number>>): Promise<SyncPullResponse> {
    if (this.unauthorized) throw new SyncHttpError(401, 'Unauthorized');
    if (!this.online) throw new Error('Network disconnected');

    const pullType = (type: SyncEntityType) => {
      const since = checkpoints[type] ?? 0;
      const items = Array.from(this.store.values())
        .filter((e) => e.entityType === type && e.seq > since)
        .sort((a, b) => a.seq - b.seq);
      return {
        documents: items.map((i) => i.doc),
        checkpoint: items.length > 0 ? items[items.length - 1].seq : since,
        hasMore: false,
      };
    };

    return {
      categories: pullType('categories'),
      subcategories: pullType('subcategories'),
      notes: pullType('notes'),
      serverTime: new Date().toISOString(),
    };
  }

  async push(mutations: SyncPushItem[]): Promise<SyncPushResponse> {
    if (this.unauthorized) throw new SyncHttpError(401, 'Unauthorized');
    if (!this.online) throw new Error('Network disconnected');

    const results = mutations.map((m) => {
      const key = `${m.entityType}:${m.doc.id}`;
      const existing = this.store.get(key);
      const rev = existing ? existing.doc.revision : 0;
      if (existing && rev !== m.assumedMasterRevision) {
        return {
          clientMutationId: m.clientMutationId,
          entityType: m.entityType,
          entityId: m.doc.id,
          status: 'conflict' as const,
          serverDoc: existing.doc,
        };
      }
      this.seq += 1;
      const serverDoc = { ...m.doc, revision: rev + 1, updatedAt: new Date().toISOString() };
      this.store.set(key, { seq: this.seq, entityType: m.entityType, doc: serverDoc });
      return {
        clientMutationId: m.clientMutationId,
        entityType: m.entityType,
        entityId: serverDoc.id,
        status: 'accepted' as const,
        serverDoc,
        seq: this.seq,
      };
    });

    return { results, serverTime: new Date().toISOString() };
  }
}

describe('Bloque C — Two independent installations: disconnect, reconnect, tombstones, and 401 halt', () => {
  it('recovers cleanly after network disconnect, propagates soft-delete tombstones, and halts retries on 401', async () => {
    const transport = new DisconnectableTransport();
    const db1 = await openEverlainDatabase({ name: `inst1_${Date.now()}`, deviceMode: 'personal' });
    const db2 = await openEverlainDatabase({ name: `inst2_${Date.now()}`, deviceMode: 'personal' });

    const repo1 = new EverlainRepository(db1, 'u1');
    const repo2 = new EverlainRepository(db2, 'u1');
    const sync1 = new EverlainSyncEngine(repo1, transport, 'public');
    const sync2 = new EverlainSyncEngine(repo2, transport, 'public');

    try {
      // Offline creation on Installation 1
      transport.online = false;
      const cat = await repo1.createCategory('Trabajo');
      const sub = await repo1.createSubcategory(cat.id, 'Tareas');
      const note = await repo1.createNote({
        subcategoryId: sub.id,
        content: 'preparar RC1',
        comment: 'offline',
      });

      const offlineStatus = await sync1.syncOnce();
      expect(offlineStatus.state).toBe('error');
      expect(offlineStatus.pendingCount).toBe(3);

      // Reconnect -> push & pull to Installation 2
      transport.online = true;
      const recovered = await sync1.syncOnce();
      expect(recovered.state).toBe('idle');
      expect(recovered.pendingCount).toBe(0);

      await sync2.syncOnce();
      expect((await repo2.listNotes()).map((n) => n.content)).toEqual(['preparar RC1']);

      // Installation 2 deletes note -> tombstone propagates to Installation 1
      await repo2.deleteNote(note.id);
      await sync2.syncOnce();
      await sync1.syncOnce();
      expect(await repo1.listNotes()).toHaveLength(0);

      // 401 Unauthorized halts sync cleanly with clear error message
      transport.unauthorized = true;
      const unauthStatus = await sync1.syncOnce();
      expect(unauthStatus.state).toBe('error');
      expect(unauthStatus.lastError).toContain('Sesión expirada');
    } finally {
      sync1.dispose();
      sync2.dispose();
      await destroyEverlainDatabase(db1);
      await destroyEverlainDatabase(db2);
    }
  });
});
