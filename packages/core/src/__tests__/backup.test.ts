import { describe, expect, it } from 'vitest';
import {
  createBackupBundle,
  findDuplicateGroups,
  normalizeHierarchySnapshot,
  parseBackupBundle,
  previewBackupRestore,
  type Category,
  type Note,
  type Subcategory,
} from '../index.js';

const categories: Category[] = [
  {
    id: 'cat-1',
    ownerId: 'u-1',
    name: 'Diseño',
    sortOrder: 0,
    revision: 2,
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-26T11:00:00.000Z',
    _deleted: false,
  },
  {
    id: 'cat-2',
    ownerId: 'u-1',
    name: 'Ingeniería',
    sortOrder: 1,
    revision: 1,
    createdAt: '2026-12-26T10:05:00.000Z',
    updatedAt: '2026-12-26T10:05:00.000Z',
    _deleted: false,
  },
];

const subcategories: Subcategory[] = [
  {
    id: 'sub-1',
    ownerId: 'u-1',
    categoryId: 'cat-1',
    name: 'Paletas',
    sortOrder: 0,
    revision: 1,
    createdAt: '2026-12-26T10:01:00.000Z',
    updatedAt: '2026-12-26T10:01:00.000Z',
    _deleted: false,
  },
  {
    id: 'sub-2',
    ownerId: 'u-1',
    categoryId: 'cat-2',
    name: 'Comandos',
    sortOrder: 0,
    revision: 3,
    createdAt: '2026-12-26T10:06:00.000Z',
    updatedAt: '2026-12-26T12:00:00.000Z',
    _deleted: false,
  },
];

const notes: Note[] = [
  {
    id: 'n-1',
    ownerId: 'u-1',
    categoryId: 'cat-1',
    subcategoryId: 'sub-1',
    content: 'alina.01 blue',
    comment: 'primario',
    sortOrder: 0,
    revision: 4,
    createdAt: '2026-12-26T10:02:00.000Z',
    updatedAt: '2026-12-26T13:00:00.000Z',
    _deleted: false,
  },
  {
    id: 'n-2',
    ownerId: 'u-1',
    categoryId: 'cat-2',
    subcategoryId: 'sub-2',
    content: 'docker compose up -d',
    comment: 'couchdb local',
    sortOrder: 1,
    revision: 1,
    createdAt: '2026-12-26T10:07:00.000Z',
    updatedAt: '2026-12-26T10:07:00.000Z',
    _deleted: false,
  },
];

describe('TASK UX-01.2 — Structural Backup v2, Integrity, Compatibility & Preview', () => {
  it('exports v2 manifest and round-trips identical normalized structure, order, relations, and metadata', () => {
    const bundle = createBackupBundle({ categories, subcategories, notes });
    expect(bundle.version).toBe(2);
    expect(bundle.manifest.counts).toEqual({ categories: 2, subcategories: 2, notes: 2 });

    const parsed = parseBackupBundle(JSON.stringify(bundle));
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.sourceVersion).toBe(2);
    expect(parsed.backup).not.toBeNull();

    expect(normalizeHierarchySnapshot(parsed.backup!)).toEqual(
      normalizeHierarchySnapshot({ categories, subcategories, notes })
    );
  });

  it('maintains full backward compatibility with legacy v1 backup bundles', () => {
    const legacyV1 = {
      format: 'everlain-backup',
      version: 1,
      exportedAt: '2026-12-25T00:00:00.000Z',
      categories,
      subcategories,
      notes,
    };

    const parsed = parseBackupBundle(JSON.stringify(legacyV1));
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.sourceVersion).toBe(1);
    expect(parsed.backup?.version).toBe(2);
    expect(parsed.backup?.manifest.counts).toEqual({ categories: 2, subcategories: 2, notes: 2 });
    expect(normalizeHierarchySnapshot(parsed.backup!)).toEqual(
      normalizeHierarchySnapshot({ categories, subcategories, notes })
    );
  });

  it('detects notes without subcategory (orphans) and rejects broken referential integrity', () => {
    const broken = createBackupBundle({
      categories,
      subcategories,
      notes: [
        ...notes,
        {
          ...notes[0],
          id: 'n-orphan',
          subcategoryId: '',
        },
      ],
    });

    const parsed = parseBackupBundle(JSON.stringify(broken));
    expect(parsed.backup).toBeNull();
    expect(parsed.orphanNoteIds).toEqual(['n-orphan']);
    expect(parsed.errors.some((e) => e.includes('n-orphan'))).toBe(true);
  });

  it('rejects corrupt JSON files cleanly', () => {
    const parsed = parseBackupBundle('{ corrupt json');
    expect(parsed.backup).toBeNull();
    expect(parsed.errors[0]).toContain('corrupto');
  });

  it('previews restore_empty, controlled_replace, and merge modes accurately', () => {
    const bundle = createBackupBundle({ categories, subcategories, notes });
    const existing = { categories: [categories[0]], subcategories: [subcategories[0]], notes: [notes[0]] };

    const emptyPreview = previewBackupRestore(bundle, existing, 'restore_empty');
    expect(emptyPreview.canProceed).toBe(false);
    expect(emptyPreview.blockingReason).toBeTruthy();

    const mergePreview = previewBackupRestore(bundle, existing, 'merge');
    expect(mergePreview.canProceed).toBe(true);
    expect(mergePreview.notesExisting).toBe(1);
    expect(mergePreview.notesToAdd).toBe(1);

    const replacePreview = previewBackupRestore(bundle, existing, 'controlled_replace');
    expect(replacePreview.canProceed).toBe(true);
    expect(replacePreview.willReplaceExisting).toBe(true);
  });
});

describe('UX-02 — Exact and similar duplicate detection', () => {
  it('identifies exact and similar duplicates without modifying original notes', () => {
    const sample: Note[] = [
      { ...notes[0], id: 'd-1', content: 'alina.01 blue' },
      { ...notes[0], id: 'd-2', content: '  Alina.01   BLUE ' },
      { ...notes[0], id: 'd-3', content: 'alina.01 blues' },
      { ...notes[1], id: 'd-4', content: 'docker compose up -d' },
    ];

    const groups = findDuplicateGroups(sample, 0.78);
    expect(groups.some((g) => g.kind === 'exact' && g.notes.length === 2)).toBe(true);
    expect(groups.some((g) => g.kind === 'similar' && g.notes.length === 2)).toBe(true);
  });
});
