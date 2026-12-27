import { describe, expect, it } from 'vitest';
import {
  createBackupBundle,
  EverlainSearchIndex,
  formatCommentDisplay,
  parseBackupBundle,
  parseImportInput,
  resolveNoteRepresentation,
  splitWithEscapes,
  validateCategoryInput,
  validateNoteInput,
  validateSubcategoryInput,
  type Category,
  type Note,
  type Subcategory,
} from '../index.js';

const baseMeta = {
  ownerId: 'local',
  revision: 1,
  createdAt: '2026-12-26T00:00:00.000Z',
  updatedAt: '2026-12-26T00:00:00.000Z',
  _deleted: false,
};

describe('@everlain/core — hierarchy validation', () => {
  const categories: Category[] = [
    { ...baseMeta, id: 'cat-1', name: 'Referencias', sortOrder: 0 },
  ];
  const subcategories: Subcategory[] = [
    { ...baseMeta, id: 'sub-1', categoryId: 'cat-1', name: 'Colores', sortOrder: 0 },
  ];

  it('rejects empty category names', () => {
    expect(validateCategoryInput('   ').valid).toBe(false);
    expect(validateCategoryInput('General').valid).toBe(true);
  });

  it('enforces subcategory belongs to an existing category', () => {
    expect(validateSubcategoryInput('Sub', 'missing', categories).valid).toBe(false);
    expect(validateSubcategoryInput('Sub', 'cat-1', categories).valid).toBe(true);
  });

  it('enforces note requires content, existing subcategory, and matching category', () => {
    expect(
      validateNoteInput(
        { content: '', categoryId: 'cat-1', subcategoryId: 'sub-1' },
        categories,
        subcategories
      ).valid
    ).toBe(false);

    expect(
      validateNoteInput(
        { content: 'alina.01 blue', categoryId: 'cat-1', subcategoryId: 'missing' },
        categories,
        subcategories
      ).valid
    ).toBe(false);

    expect(
      validateNoteInput(
        { content: 'alina.01 blue', categoryId: 'wrong-cat', subcategoryId: 'sub-1' },
        categories,
        subcategories
      ).valid
    ).toBe(false);

    expect(
      validateNoteInput(
        { content: 'alina.01 blue', comment: 'primario', categoryId: 'cat-1', subcategoryId: 'sub-1' },
        categories,
        subcategories
      ).valid
    ).toBe(true);
  });
});

describe('@everlain/core — bulk importer', () => {
  it('splits the required example into 5 exact notes preserving spaces', () => {
    const input = 'rizaga | miyoshi | marset | alina.01 blue | red';
    const preview = parseImportInput(input, {
      format: 'delimited',
      delimiter: '|',
      skipEmpty: true,
      detectDuplicates: true,
    });

    expect(preview.errors).toHaveLength(0);
    expect(preview.items.map((i) => i.content)).toEqual([
      'rizaga',
      'miyoshi',
      'marset',
      'alina.01 blue',
      'red',
    ]);
  });

  it('supports escaped delimiters without splitting', () => {
    const parts = splitWithEscapes('alpha \\| beta | gamma', '|', '\\');
    expect(parts).toEqual(['alpha | beta ', ' gamma']);
  });

  it('skips empty items and flags duplicates without auto-deleting them', () => {
    const preview = parseImportInput(
      'rizaga |  | miyoshi | rizaga | red',
      { format: 'delimited', delimiter: '|', skipEmpty: true, detectDuplicates: true },
      ['red']
    );

    expect(preview.skippedEmptyCount).toBe(1);
    expect(preview.items).toHaveLength(4); // never auto-deletes duplicates
    expect(preview.items[2].isDuplicateInBatch).toBe(true);
    expect(preview.items[3].isDuplicateOfExisting).toBe(true);
    expect(preview.duplicateCount).toBe(2);
  });

  it('imports CSV with content and optional comment columns', () => {
    const csv = 'content,comment\n"alina.01 blue","tono principal"\n"red","acento"';
    const preview = parseImportInput(csv, { format: 'csv' });
    expect(preview.items).toHaveLength(2);
    expect(preview.items[0]).toMatchObject({ content: 'alina.01 blue', comment: 'tono principal' });
    expect(preview.items[1]).toMatchObject({ content: 'red', comment: 'acento' });
  });

  it('imports JSON arrays of strings and objects', () => {
    const json = JSON.stringify(['rizaga', { content: 'alina.01 blue', comment: 'nota' }]);
    const preview = parseImportInput(json, { format: 'json' });
    expect(preview.errors).toHaveLength(0);
    expect(preview.items).toHaveLength(2);
    expect(preview.items[1]).toMatchObject({ content: 'alina.01 blue', comment: 'nota' });
  });
});

describe('@everlain/core — search, display and backup', () => {
  const notes: Note[] = [
    {
      ...baseMeta,
      id: 'n-1',
      categoryId: 'cat-1',
      subcategoryId: 'sub-1',
      content: 'alina.01 blue',
      comment: 'paleta fría',
      sortOrder: 0,
    },
    {
      ...baseMeta,
      id: 'n-2',
      categoryId: 'cat-2',
      subcategoryId: 'sub-2',
      content: 'Nota extensa que supera ampliamente los cuarenta y ocho caracteres para probar visualización en filas',
      comment: 'revisión técnica',
      sortOrder: 1,
    },
  ];

  it('searches by content and comment while respecting category/subcategory filters', () => {
    const idx = new EverlainSearchIndex();
    idx.rebuild(notes);

    expect(idx.search('paleta')).toHaveLength(1);
    expect(idx.search('alina.01')[0]?.id).toBe('n-1');
    expect(idx.search('alina.01', { categoryId: 'cat-2' })).toHaveLength(0);
    expect(idx.search('técnica', { subcategoryId: 'sub-2' })).toHaveLength(1);
  });

  it('classifies short vs long notes and formats comments in parentheses', () => {
    expect(resolveNoteRepresentation(notes[0], 'auto')).toBe('tag');
    expect(resolveNoteRepresentation(notes[1], 'auto')).toBe('row');
    expect(resolveNoteRepresentation(notes[1], 'compact')).toBe('tag');
    expect(resolveNoteRepresentation(notes[0], 'rows')).toBe('row');
    expect(formatCommentDisplay('paleta fría')).toBe('(paleta fría)');
    expect(formatCommentDisplay('   ')).toBeNull();
  });

  it('creates and parses backup bundles cleanly', () => {
    const bundle = createBackupBundle({
      categories: [
        { ...baseMeta, id: 'cat-1', name: 'A', sortOrder: 0 },
        { ...baseMeta, id: 'cat-2', name: 'B', sortOrder: 1 },
      ],
      subcategories: [
        { ...baseMeta, id: 'sub-1', categoryId: 'cat-1', name: 'Sub A', sortOrder: 0 },
        { ...baseMeta, id: 'sub-2', categoryId: 'cat-2', name: 'Sub B', sortOrder: 0 },
      ],
      notes,
    });
    const parsed = parseBackupBundle(JSON.stringify(bundle));
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.backup?.notes).toHaveLength(2);
  });
});
