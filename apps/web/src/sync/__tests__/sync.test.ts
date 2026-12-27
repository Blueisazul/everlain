import { describe, expect, it } from 'vitest';
import type {
  Category,
  Note,
  Subcategory,
  SyncDocument,
  SyncEntityType,
  SyncPullResponse,
  SyncPushItem,
  SyncPushResponse,
  SyncPushResult,
} from '@everlain/core';
import { destroyEverlainDatabase, openEverlainDatabase } from '../../db/database';
import { EverlainRepository } from '../../db/repository';
import { EverlainSyncEngine, type SyncTransport } from '../syncEngine';

class InMemoryServerTransport implements SyncTransport {
  private seq = 0;
  private store: Record<SyncEntityType, Map<string, { seq: number; doc: SyncDocument }>> = {
    categories: new Map(),
    subcategories: new Map(),
    notes: new Map(),
  };

  async pull(checkpoints: Partial<Record<SyncEntityType, number>>): Promise<SyncPullResponse> {
    const pullCol = <T extends SyncDocument>(col: SyncEntityType) => {
      const since = checkpoints[col] ?? 0;
      const entries = Array.from(this.store[col].values())
        .filter((e) => e.seq > since)
        .sort((a, b) => a.seq - b.seq);
      return {
        documents: entries.map((e) => e.doc as T),
        checkpoint: entries.length > 0 ? entries[entries.length - 1].seq : since,
        hasMore: false,
      };
    };

    return {
      categories: pullCol<Category>('categories'),
      subcategories: pullCol<Subcategory>('subcategories'),
      notes: pullCol<Note>('notes'),
      serverTime: new Date().toISOString(),
    };
  }

  async push(mutations: SyncPushItem[]): Promise<SyncPushResponse> {
    const results: SyncPushResult[] = [];
    for (const m of mutations) {
      const col = this.store[m.entityType];
      const existing = col.get(m.doc.id);
      const currentRev = existing ? existing.doc.revision : 0;

      if (existing && currentRev !== m.assumedMasterRevision) {
        results.push({
          clientMutationId: m.clientMutationId,
          entityType: m.entityType,
          entityId: m.doc.id,
          status: 'conflict',
          serverDoc: existing.doc,
        });
        continue;
      }

      this.seq += 1;
      const serverDoc: SyncDocument = {
        ...m.doc,
        revision: currentRev + 1,
        updatedAt: new Date().toISOString(),
      };
      col.set(serverDoc.id, { seq: this.seq, doc: serverDoc });
      results.push({
        clientMutationId: m.clientMutationId,
        entityType: m.entityType,
        entityId: serverDoc.id,
        status: 'accepted',
        serverDoc,
        seq: this.seq,
      });
    }
    return { results, serverTime: new Date().toISOString() };
  }
}

describe('Phase 3 PoC — Two-instance bidirectional sync & conflict resolution', () => {
  it('syncs two independent RxDB instances, detects concurrent offline edits as conflict, and resolves via merge', async () => {
    const transport = new InMemoryServerTransport();

    const dbA = await openEverlainDatabase({ name: `sync_a_${Date.now()}`, deviceMode: 'personal' });
    const dbB = await openEverlainDatabase({ name: `sync_b_${Date.now()}`, deviceMode: 'personal' });

    const repoA = new EverlainRepository(dbA, 'user-1');
    const repoB = new EverlainRepository(dbB, 'user-1');

    const syncA = new EverlainSyncEngine(repoA, transport, 'public');
    const syncB = new EverlainSyncEngine(repoB, transport, 'public');

    // Instance A creates hierarchy + note and syncs
    const cat = await repoA.createCategory('Proyecto');
    const sub = await repoA.createSubcategory(cat.id, 'Ideas');
    const note = await repoA.createNote({
      subcategoryId: sub.id,
      content: 'alina.01 blue',
      comment: 'base',
    });
    await syncA.syncOnce();

    // Instance B pulls initial state
    await syncB.syncOnce();
    const notesBInitial = await repoB.listNotes();
    expect(notesBInitial).toHaveLength(1);
    expect(notesBInitial[0].content).toBe('alina.01 blue');

    // Both instances go offline and edit the SAME note concurrently
    await repoA.updateNote(note.id, { content: 'alina.01 blue (dispositivo A)' });
    await repoB.updateNote(note.id, { content: 'alina.01 blue (dispositivo B)' });

    // Instance A reconnects first -> accepted
    await syncA.syncOnce();

    // Instance B reconnects -> conflict detected, NO silent overwrite!
    const statusB = await syncB.syncOnce();
    expect(statusB.state).toBe('conflicts');
    expect(statusB.conflictCount).toBe(1);

    const conflicts = await repoB.listConflicts();
    expect(conflicts).toHaveLength(1);
    expect((conflicts[0].localDoc as Note).content).toBe('alina.01 blue (dispositivo B)');
    expect((conflicts[0].remoteDoc as Note).content).toBe('alina.01 blue (dispositivo A)');

    // User resolves conflict by merging both versions
    await repoB.resolveConflict(conflicts[0].id, 'merge', {
      content: 'alina.01 blue (fusionado A + B)',
      comment: 'resuelto',
    });

    // Sync B -> pushes resolved revision; Sync A -> pulls resolved version
    await syncB.syncOnce();
    await syncA.syncOnce();

    const finalA = await repoA.listNotes();
    const finalB = await repoB.listNotes();
    expect(finalA[0].content).toBe('alina.01 blue (fusionado A + B)');
    expect(finalB[0].content).toBe('alina.01 blue (fusionado A + B)');
    expect(await repoB.listConflicts()).toHaveLength(0);

    await destroyEverlainDatabase(dbA);
    await destroyEverlainDatabase(dbB);
  });
});
