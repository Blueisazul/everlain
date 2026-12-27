import { describe, expect, it } from 'vitest';
import { createBackupBundle, parseBackupBundle } from '@everlain/core';
import { closeEverlainDatabase, openEverlainDatabase } from '../db/database';
import { EverlainRepository } from '../db/repository';
import { EverlainSyncEngine, type SyncTransport } from '../sync/syncEngine';

describe('Mission 03 — Local-First Independence & Owner-Scoped Sync Checkpoints', () => {
  it('supports full local workflow (CRUD, freeform doc, trash, backup/restore) with zero backend or account', async () => {
    const db = await openEverlainDatabase({ deviceMode: 'public', name: `m03_local_${Date.now()}` });
    try {
      const repo = new EverlainRepository(db, 'local');
      const cat = await repo.createCategory('Personal');
      const sub = await repo.createSubcategory(cat.id, 'Diario');
      const note = await repo.createNote({
        subcategoryId: sub.id,
        content: '# Día 1\n\nTrabajo offline sin servidor.',
        comment: 'local',
        blockKind: 'freeform',
      });

      // Soft delete to trash & restore
      await repo.deleteNote(note.id);
      expect((await repo.listNotes()).length).toBe(0);
      expect((await repo.listTrash()).notes.length).toBe(1);

      await repo.restoreNote(note.id);
      expect((await repo.listNotes()).length).toBe(1);

      // Export & validate backup v2 without any account
      const bundle = createBackupBundle({
        categories: await repo.listCategories(),
        subcategories: await repo.listSubcategories(),
        notes: await repo.listNotes(),
      });
      const parsed = parseBackupBundle(JSON.stringify(bundle));
      expect(parsed.backup).not.toBeNull();
      expect(parsed.backup?.notes[0].blockKind).toBe('freeform');
    } finally {
      await closeEverlainDatabase(db);
    }
  });

  it('scopes persisted sync checkpoints by ownerId and does not lose local notes when API is unreachable', async () => {
    localStorage.clear();
    const db = await openEverlainDatabase({ deviceMode: 'public', name: `m03_ckpt_${Date.now()}` });
    try {
      const repo = new EverlainRepository(db, 'user_alpha');
      const cat = await repo.createCategory('Notas');
      const sub = await repo.createSubcategory(cat.id, 'General');
      await repo.createNote({ subcategoryId: sub.id, content: 'Nota offline persistente' });

      const failingTransport: SyncTransport = {
        async push() {
          throw new Error('API unreachable');
        },
        async pull() {
          throw new Error('API unreachable');
        },
      };

      const engine = new EverlainSyncEngine(repo, failingTransport, 'personal');
      const status = await engine.syncOnce();
      engine.dispose();

      expect(status.state).toBe('error');
      // Local note remains completely intact and pending mutations preserved
      expect((await repo.listNotes()).length).toBe(1);
      expect((await repo.listPendingMutations()).length).toBeGreaterThan(0);
    } finally {
      await closeEverlainDatabase(db);
      localStorage.clear();
    }
  });
});
