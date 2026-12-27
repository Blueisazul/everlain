import type { Note, NoteBlockKind } from './types.js';

export interface CompositeBlock {
  noteId: string;
  categoryId: string;
  subcategoryId: string;
  revision: number;
  sortOrder: number;
  content: string;
  comment: string;
  blockKind: NoteBlockKind;
  createdAt: string;
  updatedAt: string;
}

export interface CompositeDocument {
  title: string;
  blocks: CompositeBlock[];
}

export interface BlockOrderPatch {
  noteId: string;
  sortOrder: number;
}

export interface PerNoteConflictReport {
  cleanBlockIds: string[];
  conflicts: Array<{
    noteId: string;
    localBlock: CompositeBlock;
    remoteNote: Note;
  }>;
}

/**
 * Projects independent Note records into a continuous composite document
 * without physically merging or mutating the underlying entities.
 */
export function buildCompositeDocument(notes: Note[], title: string): CompositeDocument {
  const blocks: CompositeBlock[] = notes
    .filter((n) => !n._deleted)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt))
    .map((n) => ({
      noteId: n.id,
      categoryId: n.categoryId,
      subcategoryId: n.subcategoryId,
      revision: n.revision,
      sortOrder: n.sortOrder,
      content: n.content,
      comment: n.comment,
      blockKind: n.blockKind === 'freeform' ? 'freeform' : 'structured',
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    }));

  return { title, blocks };
}

/**
 * Reorders a single block and returns updated blocks plus minimal sortOrder patches
 * so each note keeps its own ID, revision, and metadata.
 */
export function reorderCompositeBlocks(
  blocks: CompositeBlock[],
  fromIndex: number,
  toIndex: number
): { blocks: CompositeBlock[]; patches: BlockOrderPatch[] } {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= blocks.length ||
    toIndex >= blocks.length ||
    fromIndex === toIndex
  ) {
    return { blocks: [...blocks], patches: [] };
  }

  const next = [...blocks];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);

  const patches: BlockOrderPatch[] = [];
  const updated = next.map((block, idx) => {
    if (block.sortOrder !== idx) {
      patches.push({ noteId: block.noteId, sortOrder: idx });
      return { ...block, sortOrder: idx };
    }
    return block;
  });

  return { blocks: updated, patches };
}

export function editCompositeBlock(
  blocks: CompositeBlock[],
  noteId: string,
  patch: { content?: string; comment?: string; blockKind?: NoteBlockKind }
): CompositeBlock[] {
  return blocks.map((b) =>
    b.noteId === noteId
      ? {
          ...b,
          content: patch.content !== undefined ? patch.content : b.content,
          comment: patch.comment !== undefined ? patch.comment : b.comment,
          blockKind: patch.blockKind !== undefined ? patch.blockKind : b.blockKind,
          updatedAt: new Date().toISOString(),
        }
      : b
  );
}

export function exportCompositeDocument(
  doc: CompositeDocument,
  format: 'markdown' | 'text'
): string {
  if (format === 'text') {
    const lines = [doc.title, '='.repeat(Math.max(3, doc.title.length)), ''];
    for (const block of doc.blocks) {
      lines.push(block.comment ? `${block.content} (${block.comment})` : block.content);
    }
    return lines.join('\n');
  }

  const md = [`# ${doc.title}`, ''];
  for (const block of doc.blocks) {
    md.push(block.content);
    if (block.comment.trim()) {
      md.push(`> *${block.comment.trim()}*`);
    }
    md.push('');
  }
  return md.join('\n').trimEnd() + '\n';
}

/**
 * Evaluates synchronization conflicts independently per noteId so editing Note B
 * in a composite document never conflicts with a remote edit on Note A.
 */
export function evaluateCompositeConflicts(
  editedBlocks: CompositeBlock[],
  dirtyNoteIds: Set<string>,
  remoteNotes: Note[]
): PerNoteConflictReport {
  const remoteById = new Map(remoteNotes.map((n) => [n.id, n]));
  const cleanBlockIds: string[] = [];
  const conflicts: PerNoteConflictReport['conflicts'] = [];

  for (const block of editedBlocks) {
    if (!dirtyNoteIds.has(block.noteId)) {
      cleanBlockIds.push(block.noteId);
      continue;
    }
    const remote = remoteById.get(block.noteId);
    if (remote && remote.revision !== block.revision) {
      conflicts.push({ noteId: block.noteId, localBlock: block, remoteNote: remote });
    } else {
      cleanBlockIds.push(block.noteId);
    }
  }

  return { cleanBlockIds, conflicts };
}
