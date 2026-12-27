import type { Category, EverlainBackup, Note, Subcategory } from './types.js';

export function createBackupBundle(data: {
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
}): EverlainBackup {
  return {
    format: 'everlain-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    categories: data.categories.filter((c) => !c._deleted),
    subcategories: data.subcategories.filter((s) => !s._deleted),
    notes: data.notes.filter((n) => !n._deleted),
  };
}

export function parseBackupBundle(rawJson: string): {
  backup: EverlainBackup | null;
  errors: string[];
} {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') {
      return { backup: null, errors: ['El archivo de respaldo no es un objeto JSON válido.'] };
    }
    const obj = parsed as Partial<EverlainBackup>;
    if (obj.format !== 'everlain-backup' || obj.version !== 1) {
      return { backup: null, errors: ['Formato o versión de respaldo no compatible.'] };
    }
    if (!Array.isArray(obj.categories) || !Array.isArray(obj.subcategories) || !Array.isArray(obj.notes)) {
      return { backup: null, errors: ['El respaldo debe contener arreglos de categories, subcategories y notes.'] };
    }
    return {
      backup: obj as EverlainBackup,
      errors: [],
    };
  } catch (err) {
    return {
      backup: null,
      errors: [`Error al analizar JSON: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}
