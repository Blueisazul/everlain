import {
  addRxPlugin,
  createRxDatabase,
  type RxCollection,
  type RxDatabase,
} from 'rxdb';
import { RxDBUpdatePlugin } from 'rxdb/plugins/update';
import { RxDBMigrationSchemaPlugin } from 'rxdb/plugins/migration-schema';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import type { DeviceMode } from '@everlain/core';
import {
  categorySchema,
  conflictSchema,
  noteSchema,
  pendingMutationSchema,
  subcategorySchema,
  type RxCategoryDoc,
  type RxConflictDoc,
  type RxNoteDoc,
  type RxPendingMutationDoc,
  type RxSubcategoryDoc,
} from './schemas';

addRxPlugin(RxDBUpdatePlugin);
addRxPlugin(RxDBMigrationSchemaPlugin);

export type EverlainCollections = {
  categories: RxCollection<RxCategoryDoc>;
  subcategories: RxCollection<RxSubcategoryDoc>;
  notes: RxCollection<RxNoteDoc>;
  conflicts: RxCollection<RxConflictDoc>;
  pending_mutations: RxCollection<RxPendingMutationDoc>;
};

export type EverlainDatabase = RxDatabase<EverlainCollections>;

export interface OpenDatabaseOptions {
  name?: string;
  deviceMode: DeviceMode;
}

/**
 * Opens an Everlain RxDB instance.
 * - `personal` mode uses `getRxStorageDexie()` (Apache-2.0, persistent IndexedDB).
 * - `public` mode uses `getRxStorageMemory()` (Apache-2.0, ephemeral RAM only — zero private persistence).
 */
export async function openEverlainDatabase(
  options: OpenDatabaseOptions
): Promise<EverlainDatabase> {
  const dbName =
    options.name ??
    (options.deviceMode === 'public'
      ? `everlain_public_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      : 'everlain_personal_v1');

  const storage =
    options.deviceMode === 'public' ? getRxStorageMemory() : getRxStorageDexie();

  const db = await createRxDatabase<EverlainCollections>({
    name: dbName,
    storage,
    multiInstance: false,
    closeDuplicates: true,
  });

  await db.addCollections({
    categories: { schema: categorySchema },
    subcategories: { schema: subcategorySchema },
    notes: {
      schema: noteSchema,
      migrationStrategies: {
        // Non-destructive migration from v0 (pre-Etapa 4 without optional blockKind) -> v1
        1: (oldDoc: RxNoteDoc) => oldDoc,
      },
    },
    conflicts: { schema: conflictSchema },
    pending_mutations: { schema: pendingMutationSchema },
  });

  return db;
}

export async function closeEverlainDatabase(db: EverlainDatabase): Promise<void> {
  if (!db.closed) {
    await db.close();
  }
}

export async function destroyEverlainDatabase(db: EverlainDatabase): Promise<void> {
  if (!db.closed) {
    await db.remove();
  }
}
