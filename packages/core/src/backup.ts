import type {
  BackupRestoreMode,
  Category,
  EverlainBackup,
  EverlainBackupManifest,
  Note,
  Subcategory,
} from './types.js';

export const EVERLAIN_BACKUP_FORMAT = 'everlain-backup' as const;
export const EVERLAIN_BACKUP_VERSION = 2 as const;
export const EVERLAIN_APP_VERSION = '0.1.0';

export interface CreateBackupOptions {
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
  includeDeleted?: boolean;
  appVersion?: string;
}

export interface BackupIntegrityResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  orphanNoteIds: string[];
}

export interface ParsedBackupResult {
  backup: (EverlainBackup & { version: 2; manifest: EverlainBackupManifest }) | null;
  sourceVersion: 1 | 2 | null;
  errors: string[];
  warnings: string[];
  orphanNoteIds: string[];
}

export interface BackupRestorePreview {
  mode: BackupRestoreMode;
  categoriesToAdd: number;
  categoriesExisting: number;
  subcategoriesToAdd: number;
  subcategoriesExisting: number;
  notesToAdd: number;
  notesExisting: number;
  willReplaceExisting: boolean;
  canProceed: boolean;
  blockingReason: string | null;
  warnings: string[];
}

export function createBackupBundle(options: CreateBackupOptions): EverlainBackup & {
  version: 2;
  manifest: EverlainBackupManifest;
} {
  const includeDeleted = options.includeDeleted ?? false;
  const exportedAt = new Date().toISOString();

  const categories = options.categories
    .filter((c) => includeDeleted || !c._deleted)
    .map((c) => ({ ...c }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  const subcategories = options.subcategories
    .filter((s) => includeDeleted || !s._deleted)
    .map((s) => ({ ...s }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  const notes = options.notes
    .filter((n) => includeDeleted || !n._deleted)
    .map((n) => ({ ...n }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  const manifest: EverlainBackupManifest = {
    format: EVERLAIN_BACKUP_FORMAT,
    version: EVERLAIN_BACKUP_VERSION,
    appVersion: options.appVersion ?? EVERLAIN_APP_VERSION,
    schemaVersion: 1,
    exportedAt,
    includesDeleted: includeDeleted,
    counts: {
      categories: categories.length,
      subcategories: subcategories.length,
      notes: notes.length,
    },
  };

  return {
    format: EVERLAIN_BACKUP_FORMAT,
    version: EVERLAIN_BACKUP_VERSION,
    exportedAt,
    manifest,
    categories,
    subcategories,
    notes,
  };
}

export function validateBackupIntegrity(backup: EverlainBackup): BackupIntegrityResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const orphanNoteIds: string[] = [];

  const catIds = new Set<string>();
  for (const cat of backup.categories) {
    if (!cat || typeof cat.id !== 'string' || !cat.id.trim()) {
      errors.push('Una categoría no tiene un identificador válido.');
      continue;
    }
    if (typeof cat.name !== 'string' || !cat.name.trim()) {
      errors.push(`La categoría "${cat.id}" no tiene nombre válido.`);
    }
    if (catIds.has(cat.id)) {
      errors.push(`Identificador de categoría duplicado: "${cat.id}".`);
    }
    catIds.add(cat.id);
  }

  const subById = new Map<string, Subcategory>();
  for (const sub of backup.subcategories) {
    if (!sub || typeof sub.id !== 'string' || !sub.id.trim()) {
      errors.push('Una subcategoría no tiene un identificador válido.');
      continue;
    }
    if (typeof sub.name !== 'string' || !sub.name.trim()) {
      errors.push(`La subcategoría "${sub.id}" no tiene nombre válido.`);
    }
    if (subById.has(sub.id)) {
      errors.push(`Identificador de subcategoría duplicado: "${sub.id}".`);
    }
    if (!sub.categoryId || !catIds.has(sub.categoryId)) {
      errors.push(
        `La subcategoría "${sub.name || sub.id}" referencia una categoría inexistente ("${sub.categoryId ?? ''}").`
      );
    }
    subById.set(sub.id, sub);
  }

  const noteIds = new Set<string>();
  for (const note of backup.notes) {
    if (!note || typeof note.id !== 'string' || !note.id.trim()) {
      errors.push('Una nota no tiene un identificador válido.');
      continue;
    }
    if (noteIds.has(note.id)) {
      errors.push(`Identificador de nota duplicado: "${note.id}".`);
    }
    noteIds.add(note.id);

    if (typeof note.content !== 'string' || note.content.trim().length === 0) {
      errors.push(`La nota "${note.id}" no tiene contenido principal válido.`);
    }
    if (!note.subcategoryId || !subById.has(note.subcategoryId)) {
      orphanNoteIds.push(note.id);
      errors.push(
        `La nota "${note.id}" no tiene una subcategoría válida ("${note.subcategoryId ?? ''}").`
      );
      continue;
    }
    const parentSub = subById.get(note.subcategoryId)!;
    if (note.categoryId && note.categoryId !== parentSub.categoryId) {
      errors.push(
        `La nota "${note.id}" tiene categoryId "${note.categoryId}" pero su subcategoría pertenece a "${parentSub.categoryId}".`
      );
    }
  }

  if (backup.manifest) {
    const c = backup.manifest.counts;
    if (
      c.categories !== backup.categories.length ||
      c.subcategories !== backup.subcategories.length ||
      c.notes !== backup.notes.length
    ) {
      warnings.push('Los contadores del manifiesto no coinciden exactamente con el número de registros.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    orphanNoteIds,
  };
}

export function parseBackupBundle(rawJson: string): ParsedBackupResult {
  try {
    const cleanedJson = rawJson.replace(/^\uFEFF/, '').trim();
    const parsed: unknown = JSON.parse(cleanedJson);
    if (!parsed || typeof parsed !== 'object') {
      return {
        backup: null,
        sourceVersion: null,
        errors: ['El archivo de respaldo no es un objeto JSON válido.'],
        warnings: [],
        orphanNoteIds: [],
      };
    }

    const obj = parsed as Partial<EverlainBackup>;
    if (obj.format !== EVERLAIN_BACKUP_FORMAT || (obj.version !== 1 && obj.version !== 2)) {
      return {
        backup: null,
        sourceVersion: null,
        errors: ['Formato o versión de respaldo no compatible (se esperaba everlain-backup v1 o v2).'],
        warnings: [],
        orphanNoteIds: [],
      };
    }

    if (
      !Array.isArray(obj.categories) ||
      !Array.isArray(obj.subcategories) ||
      !Array.isArray(obj.notes)
    ) {
      return {
        backup: null,
        sourceVersion: obj.version,
        errors: ['El respaldo debe contener arreglos de categories, subcategories y notes.'],
        warnings: [],
        orphanNoteIds: [],
      };
    }

    const sourceVersion: 1 | 2 = obj.version;
    const exportedAt =
      typeof obj.exportedAt === 'string' && obj.exportedAt
        ? obj.exportedAt
        : obj.manifest?.exportedAt ?? new Date().toISOString();

    const upgradedManifest: EverlainBackupManifest = obj.manifest ?? {
      format: EVERLAIN_BACKUP_FORMAT,
      version: 2,
      appVersion: '0.1.0-v1-compat',
      schemaVersion: 1,
      exportedAt,
      includesDeleted: false,
      counts: {
        categories: obj.categories.length,
        subcategories: obj.subcategories.length,
        notes: obj.notes.length,
      },
    };

    const normalizedBackup: EverlainBackup & { version: 2; manifest: EverlainBackupManifest } = {
      format: EVERLAIN_BACKUP_FORMAT,
      version: 2,
      exportedAt,
      manifest: upgradedManifest,
      categories: obj.categories.map((c, idx) => ({
        ...c,
        ownerId: c.ownerId ?? 'local',
        sortOrder: typeof c.sortOrder === 'number' ? c.sortOrder : idx,
        revision: typeof c.revision === 'number' ? c.revision : 0,
        createdAt: c.createdAt ?? exportedAt,
        updatedAt: c.updatedAt ?? exportedAt,
        _deleted: Boolean(c._deleted),
      })),
      subcategories: obj.subcategories.map((s, idx) => ({
        ...s,
        ownerId: s.ownerId ?? 'local',
        sortOrder: typeof s.sortOrder === 'number' ? s.sortOrder : idx,
        revision: typeof s.revision === 'number' ? s.revision : 0,
        createdAt: s.createdAt ?? exportedAt,
        updatedAt: s.updatedAt ?? exportedAt,
        _deleted: Boolean(s._deleted),
      })),
      notes: obj.notes.map((n, idx) => ({
        ...n,
        ownerId: n.ownerId ?? 'local',
        comment: typeof n.comment === 'string' ? n.comment : '',
        sortOrder: typeof n.sortOrder === 'number' ? n.sortOrder : idx,
        revision: typeof n.revision === 'number' ? n.revision : 0,
        createdAt: n.createdAt ?? exportedAt,
        updatedAt: n.updatedAt ?? exportedAt,
        _deleted: Boolean(n._deleted),
      })),
    };

    const integrity = validateBackupIntegrity(normalizedBackup);
    const warnings = [...integrity.warnings];
    if (sourceVersion === 1) {
      warnings.push('Respaldo en formato v1 detectado: convertido automáticamente a manifiesto v2.');
    }

    if (!integrity.valid) {
      return {
        backup: null,
        sourceVersion,
        errors: integrity.errors,
        warnings,
        orphanNoteIds: integrity.orphanNoteIds,
      };
    }

    return {
      backup: normalizedBackup,
      sourceVersion,
      errors: [],
      warnings,
      orphanNoteIds: [],
    };
  } catch (err) {
    return {
      backup: null,
      sourceVersion: null,
      errors: [`Archivo JSON corrupto o ilegible: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
      orphanNoteIds: [],
    };
  }
}

export function previewBackupRestore(
  backup: EverlainBackup,
  existing: {
    categories: Category[];
    subcategories: Subcategory[];
    notes: Note[];
  },
  mode: BackupRestoreMode
): BackupRestorePreview {
  const existingCatIds = new Set(existing.categories.filter((c) => !c._deleted).map((c) => c.id));
  const existingSubIds = new Set(existing.subcategories.filter((s) => !s._deleted).map((s) => s.id));
  const existingNoteIds = new Set(existing.notes.filter((n) => !n._deleted).map((n) => n.id));

  const categoriesExisting = backup.categories.filter((c) => existingCatIds.has(c.id)).length;
  const subcategoriesExisting = backup.subcategories.filter((s) => existingSubIds.has(s.id)).length;
  const notesExisting = backup.notes.filter((n) => existingNoteIds.has(n.id)).length;

  const categoriesToAdd = backup.categories.length - categoriesExisting;
  const subcategoriesToAdd = backup.subcategories.length - subcategoriesExisting;
  const notesToAdd = backup.notes.length - notesExisting;

  const hasExistingNotes = existingNoteIds.size > 0;
  const warnings: string[] = [];
  let canProceed = true;
  let blockingReason: string | null = null;

  if (mode === 'restore_empty' && hasExistingNotes) {
    canProceed = false;
    blockingReason =
      'La instalación actual ya contiene notas. Usa "Combinar" o "Restauración controlada" para evitar sobrescrituras accidentales.';
  } else if (mode === 'controlled_replace') {
    warnings.push(
      `Se reemplazará la estructura actual (${existingCatIds.size} categorías, ${existingSubIds.size} subcategorías, ${existingNoteIds.size} notas) por el contenido del respaldo.`
    );
  } else if (mode === 'merge') {
    const skipped = categoriesExisting + subcategoriesExisting + notesExisting;
    if (skipped > 0) {
      warnings.push(
        `En modo combinación se omitirán ${skipped} elementos cuyos identificadores ya existen localmente (sin sobrescribir ni duplicar).`
      );
    }
  }

  return {
    mode,
    categoriesToAdd,
    categoriesExisting,
    subcategoriesToAdd,
    subcategoriesExisting,
    notesToAdd,
    notesExisting,
    willReplaceExisting: mode === 'controlled_replace',
    canProceed,
    blockingReason,
    warnings,
  };
}

export interface NormalizedHierarchySnapshot {
  categories: Array<Omit<Category, 'ownerId'>>;
  subcategories: Array<Omit<Subcategory, 'ownerId'>>;
  notes: Array<Omit<Note, 'ownerId'>>;
}

/**
 * Produces a deterministic normalized representation of the full hierarchy
 * (categories, subcategories, notes, relations, sortOrder, and metadata)
 * for deep structural equality comparisons.
 */
export function normalizeHierarchySnapshot(data: {
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
}): NormalizedHierarchySnapshot {
  const stripOwner = <T extends { ownerId: string }>(item: T): Omit<T, 'ownerId'> => {
    const { ownerId: _ignored, ...rest } = item;
    return rest;
  };

  return {
    categories: data.categories
      .filter((c) => !c._deleted)
      .map(stripOwner)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
    subcategories: data.subcategories
      .filter((s) => !s._deleted)
      .map(stripOwner)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
    notes: data.notes
      .filter((n) => !n._deleted)
      .map(stripOwner)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
  };
}
