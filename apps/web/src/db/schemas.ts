import type { RxJsonSchema } from 'rxdb';

export interface RxCategoryDoc {
  id: string;
  ownerId: string;
  name: string;
  sortOrder: number;
  syncRevision: number;
  createdAt: string;
  updatedAt: string;
  isDeleted: boolean;
}

export interface RxSubcategoryDoc {
  id: string;
  ownerId: string;
  categoryId: string;
  name: string;
  sortOrder: number;
  syncRevision: number;
  createdAt: string;
  updatedAt: string;
  isDeleted: boolean;
}

export interface RxNoteDoc {
  id: string;
  ownerId: string;
  categoryId: string;
  subcategoryId: string;
  content: string;
  comment: string;
  sortOrder: number;
  blockKind?: 'structured' | 'freeform';
  syncRevision: number;
  createdAt: string;
  updatedAt: string;
  isDeleted: boolean;
}

export interface RxConflictDoc {
  id: string;
  entityType: 'categories' | 'subcategories' | 'notes';
  entityId: string;
  localDocJson: string;
  remoteDocJson: string;
  detectedAt: string;
  resolved: boolean;
}

export interface RxPendingMutationDoc {
  id: string;
  clientMutationId: string;
  entityType: 'categories' | 'subcategories' | 'notes';
  entityId: string;
  docJson: string;
  assumedMasterRevision: number;
  createdAt: string;
}

export const categorySchema: RxJsonSchema<RxCategoryDoc> = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
    ownerId: { type: 'string', maxLength: 100 },
    name: { type: 'string' },
    sortOrder: { type: 'number' },
    syncRevision: { type: 'number' },
    createdAt: { type: 'string', maxLength: 40 },
    updatedAt: { type: 'string', maxLength: 40 },
    isDeleted: { type: 'boolean' },
  },
  required: ['id', 'ownerId', 'name', 'sortOrder', 'syncRevision', 'createdAt', 'updatedAt', 'isDeleted'],
  indexes: ['updatedAt'],
};

export const subcategorySchema: RxJsonSchema<RxSubcategoryDoc> = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
    ownerId: { type: 'string', maxLength: 100 },
    categoryId: { type: 'string', maxLength: 100 },
    name: { type: 'string' },
    sortOrder: { type: 'number' },
    syncRevision: { type: 'number' },
    createdAt: { type: 'string', maxLength: 40 },
    updatedAt: { type: 'string', maxLength: 40 },
    isDeleted: { type: 'boolean' },
  },
  required: ['id', 'ownerId', 'categoryId', 'name', 'sortOrder', 'syncRevision', 'createdAt', 'updatedAt', 'isDeleted'],
  indexes: ['categoryId', 'updatedAt'],
};

export const noteSchema: RxJsonSchema<RxNoteDoc> = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
    ownerId: { type: 'string', maxLength: 100 },
    categoryId: { type: 'string', maxLength: 100 },
    subcategoryId: { type: 'string', maxLength: 100 },
    content: { type: 'string' },
    comment: { type: 'string' },
    sortOrder: { type: 'number' },
    blockKind: { type: 'string', maxLength: 24 },
    syncRevision: { type: 'number' },
    createdAt: { type: 'string', maxLength: 40 },
    updatedAt: { type: 'string', maxLength: 40 },
    isDeleted: { type: 'boolean' },
  },
  required: [
    'id',
    'ownerId',
    'categoryId',
    'subcategoryId',
    'content',
    'comment',
    'sortOrder',
    'syncRevision',
    'createdAt',
    'updatedAt',
    'isDeleted',
  ],
  indexes: ['categoryId', 'subcategoryId', 'updatedAt'],
};

export const conflictSchema: RxJsonSchema<RxConflictDoc> = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
    entityType: { type: 'string', maxLength: 32 },
    entityId: { type: 'string', maxLength: 100 },
    localDocJson: { type: 'string' },
    remoteDocJson: { type: 'string' },
    detectedAt: { type: 'string', maxLength: 40 },
    resolved: { type: 'boolean' },
  },
  required: ['id', 'entityType', 'entityId', 'localDocJson', 'remoteDocJson', 'detectedAt', 'resolved'],
};

export const pendingMutationSchema: RxJsonSchema<RxPendingMutationDoc> = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
    clientMutationId: { type: 'string', maxLength: 100 },
    entityType: { type: 'string', maxLength: 32 },
    entityId: { type: 'string', maxLength: 100 },
    docJson: { type: 'string' },
    assumedMasterRevision: { type: 'number' },
    createdAt: { type: 'string', maxLength: 40 },
  },
  required: ['id', 'clientMutationId', 'entityType', 'entityId', 'docJson', 'assumedMasterRevision', 'createdAt'],
  indexes: ['createdAt'],
};
