import { describe, expect, it } from 'vitest';
import {
  closeEverlainDatabase,
  destroyEverlainDatabase,
  openEverlainDatabase,
} from '../database';
import { EverlainRepository } from '../repository';

describe('Phase 1 PoC — RxDB + Dexie offline persistence & Public memory mode', () => {
  it('persists categories, subcategories, and notes across database close and reopen (personal mode)', async () => {
    const dbName = `everlain_poc1_${Date.now()}`;

    // Session 1: Create hierarchical data
    const db1 = await openEverlainDatabase({ name: dbName, deviceMode: 'personal' });
    const repo1 = new EverlainRepository(db1);

    const cat = await repo1.createCategory('Paletas');
    const sub = await repo1.createSubcategory(cat.id, 'Referencias');
    const note = await repo1.createNote({
      subcategoryId: sub.id,
      content: 'alina.01 blue',
      comment: 'tono frío principal',
    });

    expect(note.categoryId).toBe(cat.id);
    expect(note.subcategoryId).toBe(sub.id);

    // Close DB cleanly (simulates closing the app / browser tab)
    await closeEverlainDatabase(db1);

    // Session 2: Reopen DB against same IndexedDB storage
    const db2 = await openEverlainDatabase({ name: dbName, deviceMode: 'personal' });
    const repo2 = new EverlainRepository(db2);

    const cats = await repo2.listCategories();
    const subs = await repo2.listSubcategories();
    const notes = await repo2.listNotes();

    expect(cats).toHaveLength(1);
    expect(cats[0].name).toBe('Paletas');
    expect(subs).toHaveLength(1);
    expect(subs[0].categoryId).toBe(cat.id);
    expect(notes).toHaveLength(1);
    expect(notes[0].content).toBe('alina.01 blue');
    expect(notes[0].comment).toBe('tono frío principal');

    await destroyEverlainDatabase(db2);
  });

  it('enforces hierarchical integrity and cascades soft-deletes', async () => {
    const db = await openEverlainDatabase({ deviceMode: 'public' });
    const repo = new EverlainRepository(db);

    await expect(
      repo.createNote({ subcategoryId: 'non-existent', content: 'orphan' })
    ).rejects.toThrow();

    const cat = await repo.createCategory('Temporal');
    const sub = await repo.createSubcategory(cat.id, 'Sub');
    await repo.createNote({ subcategoryId: sub.id, content: 'nota hija' });

    await repo.deleteCategory(cat.id);

    expect(await repo.listCategories()).toHaveLength(0);
    expect(await repo.listSubcategories()).toHaveLength(0);
    expect(await repo.listNotes()).toHaveLength(0);
    // Tombstones remain for sync
    expect(await repo.listNotes(true)).toHaveLength(1);

    await destroyEverlainDatabase(db);
  });

  it('does not persist private notes across sessions in public/shared device mode', async () => {
    const db1 = await openEverlainDatabase({ name: 'everlain_public_check', deviceMode: 'public' });
    const repo1 = new EverlainRepository(db1);

    const cat = await repo1.createCategory('Privado');
    const sub = await repo1.createSubcategory(cat.id, 'Temporal');
    await repo1.createNote({ subcategoryId: sub.id, content: 'dato sensible' });

    await destroyEverlainDatabase(db1);

    const db2 = await openEverlainDatabase({ name: 'everlain_public_check', deviceMode: 'public' });
    const repo2 = new EverlainRepository(db2);
    expect(await repo2.listNotes()).toHaveLength(0);
    await destroyEverlainDatabase(db2);
  });
});
