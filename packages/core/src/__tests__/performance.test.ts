import { describe, expect, it } from 'vitest';
import {
  createBackupBundle,
  EverlainSearchIndex,
  parseBackupBundle,
  parseImportInput,
  type Note,
} from '../index.js';

describe('Bloque E — Performance benchmark with 5,000 notes', () => {
  it('imports, indexes, searches, and backs up 5,000 notes within strict latency bounds', () => {
    const count = 5_000;
    const rawLines = Array.from(
      { length: count },
      (_, i) => `item.${String(i).padStart(4, '0')} blue | tag-${i}`
    ).join('\n');

    const tImportStart = performance.now();
    const preview = parseImportInput(rawLines, {
      format: 'lines',
      skipEmpty: true,
      detectDuplicates: true,
    });
    const importMs = performance.now() - tImportStart;

    expect(preview.items).toHaveLength(count);
    expect(importMs).toBeLessThan(2000);

    const now = '2026-12-26T00:00:00.000Z';
    const notes: Note[] = preview.items.map((item, i) => ({
      id: `note-${i}`,
      ownerId: 'local',
      categoryId: `cat-${i % 10}`,
      subcategoryId: `sub-${i % 50}`,
      content: item.content,
      comment: i === 4321 ? 'aguja en el pajar' : `nota #${i}`,
      sortOrder: i,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      _deleted: false,
    }));

    const index = new EverlainSearchIndex();
    const tIndexStart = performance.now();
    index.rebuild(notes);
    const indexMs = performance.now() - tIndexStart;
    expect(indexMs).toBeLessThan(3000);

    const tSearchStart = performance.now();
    const found = index.search('aguja', { categoryId: 'cat-1' });
    const searchMs = performance.now() - tSearchStart;

    expect(found).toHaveLength(1);
    expect(found[0].id).toBe('note-4321');
    expect(searchMs).toBeLessThan(250);

    const categories = Array.from({ length: 10 }, (_, i) => ({
      id: `cat-${i}`,
      ownerId: 'local',
      name: `Categoría ${i}`,
      sortOrder: i,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      _deleted: false,
    }));
    const subcategories = Array.from({ length: 50 }, (_, i) => ({
      id: `sub-${i}`,
      ownerId: 'local',
      categoryId: `cat-${i % 10}`,
      name: `Subcategoría ${i}`,
      sortOrder: i,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      _deleted: false,
    }));

    const bundle = createBackupBundle({ categories, subcategories, notes });
    const parsed = parseBackupBundle(JSON.stringify(bundle));
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.backup?.notes).toHaveLength(count);
  });
});
