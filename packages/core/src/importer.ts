export type ImportFormat = 'delimited' | 'lines' | 'txt' | 'csv' | 'json';

export interface ImportOptions {
  format: ImportFormat;
  delimiter?: string;
  escapeChar?: string;
  skipEmpty?: boolean;
  detectDuplicates?: boolean;
  trimOuterWhitespace?: boolean;
}

export interface ParsedImportItem {
  index: number;
  content: string;
  comment: string;
  isDuplicateOfExisting: boolean;
  isDuplicateInBatch: boolean;
}

export interface ImportPreviewResult {
  items: ParsedImportItem[];
  skippedEmptyCount: number;
  duplicateCount: number;
  errors: string[];
}

/**
 * Splits a string by a delimiter while honoring escaped delimiters (e.g. `\|`).
 * Never splits on spaces unless space itself is explicitly configured as the delimiter.
 */
export function splitWithEscapes(
  input: string,
  delimiter: string,
  escapeChar = '\\'
): string[] {
  if (!delimiter) {
    return [input];
  }
  const results: string[] = [];
  let current = '';
  let i = 0;

  while (i < input.length) {
    if (escapeChar && input.startsWith(escapeChar, i)) {
      const nextPos = i + escapeChar.length;
      if (input.startsWith(delimiter, nextPos)) {
        current += delimiter;
        i = nextPos + delimiter.length;
        continue;
      }
      if (input.startsWith(escapeChar, nextPos)) {
        current += escapeChar;
        i = nextPos + escapeChar.length;
        continue;
      }
    }

    if (input.startsWith(delimiter, i)) {
      results.push(current);
      current = '';
      i += delimiter.length;
      continue;
    }

    current += input[i];
    i += 1;
  }

  results.push(current);
  return results;
}

function parseCsvRows(input: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let i = 0;
  const text = input.replace(/\r\n/g, '\n');

  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
      i += 1;
      continue;
    }

    if (text.startsWith(delimiter, i)) {
      row.push(cell);
      cell = '';
      i += delimiter.length;
      continue;
    }

    if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
      continue;
    }

    cell += ch;
    i += 1;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

/**
 * Parses raw text into previewable note candidates.
 * Never removes duplicates automatically: duplicates are only flagged when `detectDuplicates` is enabled.
 */
export function parseImportInput(
  rawInput: string,
  options: ImportOptions,
  existingContents: string[] = []
): ImportPreviewResult {
  const {
    format,
    delimiter = '|',
    escapeChar = '\\',
    skipEmpty = true,
    detectDuplicates = true,
    trimOuterWhitespace = true,
  } = options;

  const errors: string[] = [];
  const rawPairs: Array<{ content: string; comment: string }> = [];

  if (format === 'delimited') {
    const parts = splitWithEscapes(rawInput.replace(/\r\n/g, '\n'), delimiter, escapeChar);
    for (const part of parts) {
      rawPairs.push({ content: part, comment: '' });
    }
  } else if (format === 'lines' || format === 'txt') {
    const lines = rawInput.replace(/\r\n/g, '\n').split('\n');
    for (const line of lines) {
      rawPairs.push({ content: line, comment: '' });
    }
  } else if (format === 'csv') {
    const csvDelim = delimiter && delimiter !== '|' ? delimiter : ',';
    const rows = parseCsvRows(rawInput, csvDelim);
    if (rows.length > 0) {
      const firstRowLower = rows[0].map((c) => c.trim().toLowerCase());
      const hasHeader =
        firstRowLower[0] === 'content' ||
        firstRowLower[0] === 'contenido' ||
        firstRowLower[0] === 'note' ||
        firstRowLower[0] === 'nota';
      const dataRows = hasHeader ? rows.slice(1) : rows;
      for (const r of dataRows) {
        rawPairs.push({
          content: r[0] ?? '',
          comment: r[1] ?? '',
        });
      }
    }
  } else if (format === 'json') {
    try {
      const cleanedJson = rawInput.replace(/^\uFEFF/, '').trim();
      const parsed: unknown = JSON.parse(cleanedJson);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { notes?: unknown[] }).notes)
          ? (parsed as { notes: unknown[] }).notes
          : null;

      if (!list) {
        errors.push('El JSON debe ser un arreglo de textos/objetos o un objeto con la propiedad "notes".');
      } else {
        for (const entry of list) {
          if (typeof entry === 'string') {
            rawPairs.push({ content: entry, comment: '' });
          } else if (entry && typeof entry === 'object') {
            const obj = entry as Record<string, unknown>;
            const content =
              typeof obj.content === 'string'
                ? obj.content
                : typeof obj.contenido === 'string'
                  ? obj.contenido
                  : '';
            const comment =
              typeof obj.comment === 'string'
                ? obj.comment
                : typeof obj.comentario === 'string'
                  ? obj.comentario
                  : '';
            rawPairs.push({ content, comment });
          }
        }
      }
    } catch (err) {
      errors.push(`JSON inválido: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const existingSet = new Set(existingContents.map((c) => c.trim().toLowerCase()));
  const seenInBatch = new Set<string>();

  const items: ParsedImportItem[] = [];
  let skippedEmptyCount = 0;
  let duplicateCount = 0;

  for (const pair of rawPairs) {
    const content = trimOuterWhitespace ? pair.content.trim() : pair.content;
    const comment = trimOuterWhitespace ? pair.comment.trim() : pair.comment;

    if (content.trim().length === 0) {
      if (skipEmpty) {
        skippedEmptyCount += 1;
        continue;
      }
    }

    const key = content.trim().toLowerCase();
    const isDuplicateOfExisting = detectDuplicates && key.length > 0 && existingSet.has(key);
    const isDuplicateInBatch = detectDuplicates && key.length > 0 && seenInBatch.has(key);

    if (isDuplicateOfExisting || isDuplicateInBatch) {
      duplicateCount += 1;
    }

    if (key.length > 0) {
      seenInBatch.add(key);
    }

    items.push({
      index: items.length,
      content,
      comment,
      isDuplicateOfExisting,
      isDuplicateInBatch,
    });
  }

  return {
    items,
    skippedEmptyCount,
    duplicateCount,
    errors,
  };
}
