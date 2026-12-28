import { describe, expect, it } from 'vitest';
import {
  createBackupBundle,
  normalizeHierarchySnapshot,
  parseBackupBundle,
} from '@everlain/core';
import { destroyEverlainDatabase, openEverlainDatabase } from '../database';
import { EverlainRepository } from '../repository';

describe('TASK UX-01.2 — Structural Backup/Restore in RxDB (empty, merge, replace, rollback, trash)', () => {
  it('exports full hierarchy and reconstructs identical normalized categories, subcategories, notes, relations, order, and metadata in a clean DB', async () => {
    const dbSource = await openEverlainDatabase({
      name: `backup_src_${Date.now()}`,
      deviceMode: 'public',
    });
    const dbTarget = await openEverlainDatabase({
      name: `backup_dst_${Date.now()}`,
      deviceMode: 'public',
    });

    try {
      const repoSrc = new EverlainRepository(dbSource, 'owner-src');
      const repoDst = new EverlainRepository(dbTarget, 'owner-dst');

      const c1 = await repoSrc.createCategory('Diseño');
      const c2 = await repoSrc.createCategory('Operaciones');
      const s1 = await repoSrc.createSubcategory(c1.id, 'Paletas');
      const s2 = await repoSrc.createSubcategory(c1.id, 'Tipografía');
      const s3 = await repoSrc.createSubcategory(c2.id, 'Scripts');

      await repoSrc.createNote({ subcategoryId: s1.id, content: 'alina.01 blue', comment: 'base' });
      await repoSrc.createNote({ subcategoryId: s1.id, content: 'red', comment: 'acento' });
      await repoSrc.createNote({ subcategoryId: s2.id, content: 'Inter / JetBrains Mono', comment: '' });
      await repoSrc.createNote({ subcategoryId: s3.id, content: 'docker compose up -d', comment: 'local' });

      const srcState = {
        categories: await repoSrc.listCategories(),
        subcategories: await repoSrc.listSubcategories(),
        notes: await repoSrc.listNotes(),
      };

      const bundle = createBackupBundle(srcState);
      const parsed = parseBackupBundle(JSON.stringify(bundle));
      expect(parsed.errors).toHaveLength(0);

      // Restore into clean installation
      const summary = await repoDst.restoreBackup(parsed.backup!, { mode: 'restore_empty' });
      expect(summary).toEqual({
        addedCategories: 2,
        addedSubcategories: 3,
        addedNotes: 4,
        skippedExisting: 0,
      });

      const dstState = {
        categories: await repoDst.listCategories(),
        subcategories: await repoDst.listSubcategories(),
        notes: await repoDst.listNotes(),
      };

      // Deep normalized structural comparison (not just counts!)
      expect(normalizeHierarchySnapshot(dstState)).toEqual(normalizeHierarchySnapshot(srcState));

      // Duplicate import in merge mode skips existing IDs without duplicating
      const dupMerge = await repoDst.restoreBackup(parsed.backup!, { mode: 'merge' });
      expect(dupMerge.addedNotes).toBe(0);
      expect(dupMerge.skippedExisting).toBe(9);
      expect(await repoDst.listNotes()).toHaveLength(4);
    } finally {
      await destroyEverlainDatabase(dbSource);
      await destroyEverlainDatabase(dbTarget);
    }
  });

  it('rolls back completely to pre-import snapshot if an error occurs mid-restore', async () => {
    const db = await openEverlainDatabase({
      name: `backup_rb_${Date.now()}`,
      deviceMode: 'public',
    });

    try {
      const repo = new EverlainRepository(db, 'owner-1');
      const existingCat = await repo.createCategory('Existente');
      const existingSub = await repo.createSubcategory(existingCat.id, 'Original');
      await repo.createNote({ subcategoryId: existingSub.id, content: 'dato original intacto' });

      const beforeSnapshot = normalizeHierarchySnapshot({
        categories: await repo.listCategories(),
        subcategories: await repo.listSubcategories(),
        notes: await repo.listNotes(),
      });

      const incoming = createBackupBundle({
        categories: [
          {
            id: 'new-cat',
            ownerId: 'x',
            name: 'Nueva',
            sortOrder: 0,
            revision: 1,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-27T00:00:00.000Z',
            _deleted: false,
          },
        ],
        subcategories: [
          {
            id: 'new-sub',
            ownerId: 'x',
            categoryId: 'new-cat',
            name: 'SubNueva',
            sortOrder: 0,
            revision: 1,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-27T00:00:00.000Z',
            _deleted: false,
          },
        ],
        notes: [
          {
            id: 'new-n1',
            ownerId: 'x',
            categoryId: 'new-cat',
            subcategoryId: 'new-sub',
            content: 'nota 1',
            comment: '',
            sortOrder: 0,
            revision: 1,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-27T00:00:00.000Z',
            _deleted: false,
          },
          {
            id: 'new-n2',
            ownerId: 'x',
            categoryId: 'new-cat',
            subcategoryId: 'new-sub',
            content: 'nota 2',
            comment: '',
            sortOrder: 1,
            revision: 1,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-27T00:00:00.000Z',
            _deleted: false,
          },
        ],
      });

      // Controlled replace without confirmReplace must fail
      await expect(
        repo.restoreBackup(incoming, { mode: 'controlled_replace', confirmReplace: false })
      ).rejects.toThrow(/confirmación explícita/i);

      // Simulate mid-write failure on note index 1 -> must roll back completely!
      await expect(
        repo.restoreBackup(incoming, {
          mode: 'controlled_replace',
          confirmReplace: true,
          _failAtNoteIndex: 1,
        })
      ).rejects.toThrow(/Error simulado/);

      const afterSnapshot = normalizeHierarchySnapshot({
        categories: await repo.listCategories(),
        subcategories: await repo.listSubcategories(),
        notes: await repo.listNotes(),
      });
      expect(afterSnapshot).toEqual(beforeSnapshot);
    } finally {
      await destroyEverlainDatabase(db);
    }
  });

  it('supports UX-01 trash, delete impact counts, and hierarchical restore', async () => {
    const db = await openEverlainDatabase({
      name: `trash_${Date.now()}`,
      deviceMode: 'public',
    });

    try {
      const repo = new EverlainRepository(db, 'owner-1');
      const cat = await repo.createCategory('Archivo');
      const sub = await repo.createSubcategory(cat.id, 'Temporal');
      const note = await repo.createNote({ subcategoryId: sub.id, content: 'recuperable' });

      const impact = await repo.getDeleteImpact('category', cat.id);
      expect(impact).toEqual({ subcategoriesAffected: 1, notesAffected: 1 });

      await repo.deleteCategory(cat.id);
      expect(await repo.listCategories()).toHaveLength(0);
      expect((await repo.listTrash()).notes).toHaveLength(1);

      // Restoring the note automatically restores its parent subcategory & category
      await repo.restoreNote(note.id);
      expect(await repo.listCategories()).toHaveLength(1);
      expect(await repo.listSubcategories()).toHaveLength(1);
      expect(await repo.listNotes()).toHaveLength(1);
    } finally {
      await destroyEverlainDatabase(db);
    }
  });

  it('deduplicates empty seeded categories and applies newer remote edits when preferNewerByTimestamp is true', async () => {
    const db = await openEverlainDatabase({
      name: `sync_merge_${Date.now()}`,
      deviceMode: 'public',
    });

    try {
      const repo = new EverlainRepository(db, 'santi');
      // Seed an empty local "General" category with a different UUID
      const localSeedCat = await repo.createCategory('General');
      await repo.createSubcategory(localSeedCat.id, 'Inbox');

      const remoteBackup = createBackupBundle({
        categories: [
          {
            id: 'remote-cat-general',
            ownerId: 'santi',
            name: 'General',
            sortOrder: 0,
            revision: 2,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-28T01:00:00.000Z',
            _deleted: false,
          },
        ],
        subcategories: [
          {
            id: 'remote-sub-inbox',
            ownerId: 'santi',
            categoryId: 'remote-cat-general',
            name: 'Inbox',
            sortOrder: 0,
            revision: 2,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-28T01:00:00.000Z',
            _deleted: false,
          },
        ],
        notes: [
          {
            id: 'remote-note-1',
            ownerId: 'santi',
            categoryId: 'remote-cat-general',
            subcategoryId: 'remote-sub-inbox',
            content: 'Versión inicial',
            comment: '',
            sortOrder: 0,
            revision: 1,
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-28T01:00:00.000Z',
            _deleted: false,
          },
        ],
      });

      await repo.restoreBackup(remoteBackup, {
        mode: 'merge',
        confirmReplace: false,
        preferNewerByTimestamp: true,
      });

      // Empty local seed "General" was deduplicated -> only 1 "General" category exists!
      const catsAfterPull1 = await repo.listCategories();
      expect(catsAfterPull1).toHaveLength(1);
      expect(catsAfterPull1[0].id).toBe('remote-cat-general');

      // Now a newer remote update arrives for the same note ID
      const newerRemoteBackup = createBackupBundle({
        categories: remoteBackup.categories,
        subcategories: remoteBackup.subcategories,
        notes: [
          {
            ...remoteBackup.notes[0],
            content: 'Versión actualizada más reciente',
            updatedAt: '2026-12-28T05:00:00.000Z',
          },
        ],
      });

      await repo.restoreBackup(newerRemoteBackup, {
        mode: 'merge',
        confirmReplace: false,
        preferNewerByTimestamp: true,
      });

      const notesAfterPull2 = await repo.listNotes();
      expect(notesAfterPull2).toHaveLength(1);
      expect(notesAfterPull2[0].content).toBe('Versión actualizada más reciente');
    } finally {
      await destroyEverlainDatabase(db);
    }
  });
});
