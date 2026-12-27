export type SyncEntityType = 'categories' | 'subcategories' | 'notes';

export type DeviceMode = 'personal' | 'public';

export type ViewMode = 'auto' | 'compact' | 'rows' | 'document';

export type NoteBlockKind = 'structured' | 'freeform';

export interface BaseEntity {
  id: string;
  ownerId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  _deleted: boolean;
}

export interface Category extends BaseEntity {
  name: string;
  sortOrder: number;
}

export interface Subcategory extends BaseEntity {
  categoryId: string;
  name: string;
  sortOrder: number;
}

export interface Note extends BaseEntity {
  categoryId: string;
  subcategoryId: string;
  content: string;
  comment: string;
  sortOrder: number;
  blockKind?: NoteBlockKind;
}

export type SyncDocument = Category | Subcategory | Note;

export interface SyncConflict {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  localDoc: SyncDocument;
  remoteDoc: SyncDocument;
  detectedAt: string;
  resolved: boolean;
}

export interface PendingMutation {
  id: string;
  clientMutationId: string;
  entityType: SyncEntityType;
  entityId: string;
  doc: SyncDocument;
  assumedMasterRevision: number;
  createdAt: string;
}

export interface SyncCheckpoint {
  seq: number;
  updatedAt: string;
}

export type CollectionCheckpoints = Record<SyncEntityType, SyncCheckpoint>;

export interface SyncPullRequest {
  checkpoints: Partial<Record<SyncEntityType, number>>;
  limit?: number;
}

export interface SyncPullBatch<T extends SyncDocument = SyncDocument> {
  documents: T[];
  checkpoint: number;
  hasMore: boolean;
}

export interface SyncPullResponse {
  categories: SyncPullBatch<Category>;
  subcategories: SyncPullBatch<Subcategory>;
  notes: SyncPullBatch<Note>;
  serverTime: string;
}

export interface SyncPushItem {
  clientMutationId: string;
  entityType: SyncEntityType;
  doc: SyncDocument;
  assumedMasterRevision: number;
}

export interface SyncPushRequest {
  mutations: SyncPushItem[];
}

export interface SyncPushAccepted {
  clientMutationId: string;
  entityType: SyncEntityType;
  entityId: string;
  status: 'accepted';
  serverDoc: SyncDocument;
  seq: number;
}

export interface SyncPushConflict {
  clientMutationId: string;
  entityType: SyncEntityType;
  entityId: string;
  status: 'conflict';
  serverDoc: SyncDocument;
}

export type SyncPushResult = SyncPushAccepted | SyncPushConflict;

export interface SyncPushResponse {
  results: SyncPushResult[];
  serverTime: string;
}

export type BackupRestoreMode = 'restore_empty' | 'controlled_replace' | 'merge';

export interface EverlainBackupManifest {
  format: 'everlain-backup';
  version: 2;
  appVersion: string;
  schemaVersion: 1;
  exportedAt: string;
  includesDeleted: boolean;
  counts: {
    categories: number;
    subcategories: number;
    notes: number;
  };
}

export interface EverlainBackup {
  format: 'everlain-backup';
  version: 1 | 2;
  exportedAt: string;
  manifest?: EverlainBackupManifest;
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
}
