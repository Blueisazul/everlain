import { describe, expect, it } from 'vitest';
import {
  buildCompositeDocument,
  editCompositeBlock,
  evaluateCompositeConflicts,
  exportCompositeDocument,
  reorderCompositeBlocks,
  type Note,
} from '../index.js';

function makeNote(partial: Partial<Note> & { id: string; content: string; sortOrder: number }): Note {
  return {
    ownerId: 'u1',
    categoryId: 'cat-1',
    subcategoryId: 'sub-1',
    comment: '',
    revision: 1,
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    _deleted: false,
    ...partial,
  };
}

describe('CompositeDocument (UX-07 + Etapa 4)', () => {
  it('projects structured and freeform notes without merging records and preserves identity', () => {
    const n1 = makeNote({
      id: 'n-free',
      content: '# Introducción\n\nTexto editorial extenso.',
      sortOrder: 0,
      blockKind: 'freeform',
      revision: 3,
    });
    const n2 = makeNote({
      id: 'n-struct',
      content: 'alina.01 blue',
      comment: 'referencia',
      sortOrder: 1,
      revision: 2,
    });

    const doc = buildCompositeDocument([n2, n1], 'Guía Everlain');
    expect(doc.blocks).toHaveLength(2);
    expect(doc.blocks[0].noteId).toBe('n-free');
    expect(doc.blocks[0].blockKind).toBe('freeform');
    expect(doc.blocks[0].revision).toBe(3);
    expect(doc.blocks[1].noteId).toBe('n-struct');
    expect(doc.blocks[1].blockKind).toBe('structured');
    expect(doc.blocks[1].comment).toBe('referencia');
  });

  it('reorders blocks producing minimal sortOrder patches while preserving note IDs', () => {
    const doc = buildCompositeDocument(
      [
        makeNote({ id: 'a', content: 'Primero', sortOrder: 0 }),
        makeNote({ id: 'b', content: 'Segundo', sortOrder: 1 }),
        makeNote({ id: 'c', content: 'Tercero', sortOrder: 2 }),
      ],
      'Orden'
    );

    const { blocks, patches } = reorderCompositeBlocks(doc.blocks, 2, 0);
    expect(blocks.map((b) => b.noteId)).toEqual(['c', 'a', 'b']);
    expect(patches).toEqual([
      { noteId: 'c', sortOrder: 0 },
      { noteId: 'a', sortOrder: 1 },
      { noteId: 'b', sortOrder: 2 },
    ]);
  });

  it('edits one block without touching neighbors and isolates per-note sync conflicts', () => {
    const nA = makeNote({ id: 'a', content: 'A local', sortOrder: 0, revision: 1 });
    const nB = makeNote({ id: 'b', content: 'B local', sortOrder: 1, revision: 1 });
    const doc = buildCompositeDocument([nA, nB], 'Sync');

    const edited = editCompositeBlock(doc.blocks, 'b', { content: 'B editado' });
    expect(edited[0].content).toBe('A local');
    expect(edited[1].content).toBe('B editado');

    // Remote updated note A to rev 2, while local only dirtied note B -> zero conflict!
    const remoteNotes = [{ ...nA, content: 'A remoto', revision: 2 }, nB];
    const cleanReport = evaluateCompositeConflicts(edited, new Set(['b']), remoteNotes);
    expect(cleanReport.conflicts).toHaveLength(0);
    expect(cleanReport.cleanBlockIds).toEqual(['a', 'b']);

    // Remote also updated note B to rev 2 -> conflict isolated strictly to note B
    const conflictReport = evaluateCompositeConflicts(
      edited,
      new Set(['b']),
      [remoteNotes[0], { ...nB, content: 'B remoto', revision: 2 }]
    );
    expect(conflictReport.conflicts).toHaveLength(1);
    expect(conflictReport.conflicts[0].noteId).toBe('b');

    const md = exportCompositeDocument({ title: 'Sync', blocks: edited }, 'markdown');
    expect(md).toContain('# Sync');
    expect(md).toContain('B editado');
  });
});
