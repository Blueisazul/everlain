import type { Note, ViewMode } from './types.js';

export const SHORT_NOTE_MAX_LENGTH = 48;

export function isShortNote(note: Pick<Note, 'content' | 'comment'>): boolean {
  if (note.content.includes('\n')) return false;
  const totalLen = note.content.length + (note.comment ? note.comment.length + 3 : 0);
  return note.content.length <= SHORT_NOTE_MAX_LENGTH && totalLen <= 72;
}

export function resolveNoteRepresentation(
  note: Pick<Note, 'content' | 'comment'>,
  viewMode: ViewMode
): 'tag' | 'row' {
  if (viewMode === 'compact') return 'tag';
  if (viewMode === 'rows') return 'row';
  return isShortNote(note) ? 'tag' : 'row';
}

export function formatCommentDisplay(comment?: string | null): string | null {
  if (!comment || comment.trim().length === 0) return null;
  return `(${comment.trim()})`;
}
