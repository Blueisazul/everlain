import type { Note } from './types.js';

export type DuplicateKind = 'exact' | 'similar';

export interface DuplicateGroup {
  id: string;
  kind: DuplicateKind;
  similarity: number;
  notes: Note[];
}

function normalizeForExact(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

function tokenize(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}._-]+/gu, ' ')
    .trim();
  if (!cleaned) return new Set();
  return new Set(cleaned.split(/\s+/).filter(Boolean));
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function levenshteinSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  if (Math.abs(a.length - b.length) / maxLen > 0.35) return 0;

  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return 1 - dp[b.length] / maxLen;
}

/**
 * Detects exact duplicate groups and potential similar duplicate pairs without
 * ever modifying or deleting any notes automatically.
 */
export function findDuplicateGroups(
  notes: Note[],
  similarityThreshold = 0.78
): DuplicateGroup[] {
  const active = notes.filter((n) => !n._deleted);
  const groups: DuplicateGroup[] = [];

  // 1. Exact duplicates
  const exactMap = new Map<string, Note[]>();
  for (const note of active) {
    const key = normalizeForExact(note.content);
    if (!key) continue;
    const list = exactMap.get(key) ?? [];
    list.push(note);
    exactMap.set(key, list);
  }

  for (const [key, list] of exactMap.entries()) {
    if (list.length > 1) {
      groups.push({
        id: `exact:${key.slice(0, 32)}:${list[0].id}`,
        kind: 'exact',
        similarity: 1,
        notes: list,
      });
    }
  }

  // 2. Similar (non-exact) duplicates — compare unique representative per normalized key
  const representatives = Array.from(exactMap.entries()).map(([key, list]) => ({
    key,
    tokens: tokenize(key),
    note: list[0],
  }));

  const pairedKeys = new Set<string>();
  for (let i = 0; i < representatives.length; i += 1) {
    for (let j = i + 1; j < representatives.length; j += 1) {
      const a = representatives[i];
      const b = representatives[j];
      const pairKey = `${a.note.id}:${b.note.id}`;
      if (pairedKeys.has(pairKey)) continue;

      const jaccard = jaccardSimilarity(a.tokens, b.tokens);
      const editSim =
        a.key.length <= 160 && b.key.length <= 160
          ? levenshteinSimilarity(a.key, b.key)
          : 0;
      const sim = Math.max(jaccard, editSim);

      if (sim >= similarityThreshold && sim < 1) {
        pairedKeys.add(pairKey);
        groups.push({
          id: `similar:${a.note.id}:${b.note.id}`,
          kind: 'similar',
          similarity: Number(sim.toFixed(2)),
          notes: [a.note, b.note],
        });
      }
    }
  }

  return groups;
}
