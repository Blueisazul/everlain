import MiniSearch from 'minisearch';
import type { Note } from './types.js';

export interface SearchFilter {
  categoryId?: string | null;
  subcategoryId?: string | null;
}

export class EverlainSearchIndex {
  private miniSearch: MiniSearch<Note>;
  private notesById = new Map<string, Note>();

  constructor() {
    this.miniSearch = new MiniSearch<Note>({
      fields: ['content', 'comment'],
      storeFields: ['id', 'categoryId', 'subcategoryId', 'content', 'comment'],
      searchOptions: {
        boost: { content: 2, comment: 1 },
        prefix: true,
        fuzzy: 0.2,
      },
    });
  }

  rebuild(notes: Note[]): void {
    this.miniSearch.removeAll();
    this.notesById.clear();
    const active = notes.filter((n) => !n._deleted);
    for (const note of active) {
      this.notesById.set(note.id, note);
    }
    if (active.length > 0) {
      this.miniSearch.addAll(active);
    }
  }

  search(query: string, filter: SearchFilter = {}): Note[] {
    const trimmed = query.trim();
    const matchesFilter = (note: Note): boolean => {
      if (note._deleted) return false;
      if (filter.subcategoryId && note.subcategoryId !== filter.subcategoryId) return false;
      if (filter.categoryId && note.categoryId !== filter.categoryId) return false;
      return true;
    };

    if (!trimmed) {
      return Array.from(this.notesById.values()).filter(matchesFilter);
    }

    const msResults = this.miniSearch.search(trimmed);
    const orderedIds = new Set<string>();
    const results: Note[] = [];

    for (const res of msResults) {
      const note = this.notesById.get(String(res.id));
      if (note && matchesFilter(note)) {
        orderedIds.add(note.id);
        results.push(note);
      }
    }

    // Substring fallback for punctuation/symbols/short tokens (e.g., "alina.01")
    const lower = trimmed.toLowerCase();
    for (const note of this.notesById.values()) {
      if (orderedIds.has(note.id) || !matchesFilter(note)) continue;
      if (
        note.content.toLowerCase().includes(lower) ||
        note.comment.toLowerCase().includes(lower)
      ) {
        orderedIds.add(note.id);
        results.push(note);
      }
    }

    return results;
  }
}
