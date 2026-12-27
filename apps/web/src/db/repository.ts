import {
  validateCategoryInput,
  validateNoteInput,
  validateSubcategoryInput,
  type Category,
  type EverlainBackup,
  type Note,
  type PendingMutation,
  type Subcategory,
  type SyncConflict,
  type SyncDocument,
  type SyncEntityType,
} from '@everlain/core';
import type { EverlainDatabase } from './database';
import type {
  RxCategoryDoc,
  RxConflictDoc,
  RxNoteDoc,
  RxPendingMutationDoc,
  RxSubcategoryDoc,
} from './schemas';

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toCategory(doc: RxCategoryDoc): Category {
  return {
    id: doc.id,
    ownerId: doc.ownerId,
    name: doc.name,
    sortOrder: doc.sortOrder,
    revision: doc.syncRevision,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    _deleted: doc.isDeleted,
  };
}

function toSubcategory(doc: RxSubcategoryDoc): Subcategory {
  return {
    id: doc.id,
    ownerId: doc.ownerId,
    categoryId: doc.categoryId,
    name: doc.name,
    sortOrder: doc.sortOrder,
    revision: doc.syncRevision,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    _deleted: doc.isDeleted,
  };
}

function toNote(doc: RxNoteDoc): Note {
  return {
    id: doc.id,
    ownerId: doc.ownerId,
    categoryId: doc.categoryId,
    subcategoryId: doc.subcategoryId,
    content: doc.content,
    comment: doc.comment,
    sortOrder: doc.sortOrder,
    revision: doc.syncRevision,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    _deleted: doc.isDeleted,
  };
}

function toConflict(doc: RxConflictDoc): SyncConflict {
  return {
    id: doc.id,
    entityType: doc.entityType,
    entityId: doc.entityId,
    localDoc: JSON.parse(doc.localDocJson) as SyncDocument,
    remoteDoc: JSON.parse(doc.remoteDocJson) as SyncDocument,
    detectedAt: doc.detectedAt,
    resolved: doc.resolved,
  };
}

function toPendingMutation(doc: RxPendingMutationDoc): PendingMutation {
  return {
    id: doc.id,
    clientMutationId: doc.clientMutationId,
    entityType: doc.entityType,
    entityId: doc.entityId,
    doc: JSON.parse(doc.docJson) as SyncDocument,
    assumedMasterRevision: doc.assumedMasterRevision,
    createdAt: doc.createdAt,
  };
}

export class EverlainRepository {
  constructor(
    public readonly db: EverlainDatabase,
    private ownerId = 'local'
  ) {}

  setOwnerId(ownerId: string): void {
    this.ownerId = ownerId;
  }

  getOwnerId(): string {
    return this.ownerId;
  }

  async listCategories(includeDeleted = false): Promise<Category[]> {
    const docs = await this.db.categories.find().exec();
    return docs
      .map((d) => toCategory(d.toJSON()))
      .filter((c) => includeDeleted || !c._deleted)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  async listSubcategories(includeDeleted = false): Promise<Subcategory[]> {
    const docs = await this.db.subcategories.find().exec();
    return docs
      .map((d) => toSubcategory(d.toJSON()))
      .filter((s) => includeDeleted || !s._deleted)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  async listNotes(includeDeleted = false): Promise<Note[]> {
    const docs = await this.db.notes.find().exec();
    return docs
      .map((d) => toNote(d.toJSON()))
      .filter((n) => includeDeleted || !n._deleted)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }

  async listConflicts(includeResolved = false): Promise<SyncConflict[]> {
    const docs = await this.db.conflicts.find().exec();
    return docs
      .map((d) => toConflict(d.toJSON()))
      .filter((c) => includeResolved || !c.resolved);
  }

  async listPendingMutations(): Promise<PendingMutation[]> {
    const docs = await this.db.pending_mutations.find().exec();
    return docs
      .map((d) => toPendingMutation(d.toJSON()))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private async enqueueMutation(
    entityType: SyncEntityType,
    doc: SyncDocument,
    assumedMasterRevision: number
  ): Promise<void> {
    const mutationId = newId();
    await this.db.pending_mutations.upsert({
      id: `${entityType}:${doc.id}`,
      clientMutationId: mutationId,
      entityType,
      entityId: doc.id,
      docJson: JSON.stringify(doc),
      assumedMasterRevision,
      createdAt: new Date().toISOString(),
    });
  }

  async clearPendingMutation(entityType: SyncEntityType, entityId: string): Promise<void> {
    const doc = await this.db.pending_mutations.findOne(`${entityType}:${entityId}`).exec();
    if (doc) {
      await doc.remove();
    }
  }

  async createCategory(name: string): Promise<Category> {
    const validation = validateCategoryInput(name);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }
    const existing = await this.listCategories();
    const now = new Date().toISOString();
    const record: RxCategoryDoc = {
      id: newId(),
      ownerId: this.ownerId,
      name: name.trim(),
      sortOrder: existing.length,
      syncRevision: 0,
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
    };
    await this.db.categories.insert(record);
    const entity = toCategory(record);
    await this.enqueueMutation('categories', entity, 0);
    return entity;
  }

  async updateCategory(id: string, name: string): Promise<Category> {
    const validation = validateCategoryInput(name);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }
    const doc = await this.db.categories.findOne(id).exec();
    if (!doc) throw new Error('Categoría no encontrada.');
    const current = doc.toJSON();
    const updatedAt = new Date().toISOString();
    await doc.incrementalPatch({ name: name.trim(), updatedAt });
    const entity = toCategory((await this.db.categories.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('categories', entity, current.syncRevision);
    return entity;
  }

  async deleteCategory(id: string): Promise<void> {
    const doc = await this.db.categories.findOne(id).exec();
    if (!doc) return;
    const subs = (await this.listSubcategories()).filter((s) => s.categoryId === id);
    for (const sub of subs) {
      await this.deleteSubcategory(sub.id);
    }
    const current = doc.toJSON();
    await doc.incrementalPatch({ isDeleted: true, updatedAt: new Date().toISOString() });
    const entity = toCategory((await this.db.categories.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('categories', entity, current.syncRevision);
  }

  async createSubcategory(categoryId: string, name: string): Promise<Subcategory> {
    const categories = await this.listCategories();
    const validation = validateSubcategoryInput(name, categoryId, categories);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }
    const existing = (await this.listSubcategories()).filter((s) => s.categoryId === categoryId);
    const now = new Date().toISOString();
    const record: RxSubcategoryDoc = {
      id: newId(),
      ownerId: this.ownerId,
      categoryId,
      name: name.trim(),
      sortOrder: existing.length,
      syncRevision: 0,
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
    };
    await this.db.subcategories.insert(record);
    const entity = toSubcategory(record);
    await this.enqueueMutation('subcategories', entity, 0);
    return entity;
  }

  async updateSubcategory(id: string, patch: { name?: string; categoryId?: string }): Promise<Subcategory> {
    const doc = await this.db.subcategories.findOne(id).exec();
    if (!doc) throw new Error('Subcategoría no encontrada.');
    const current = doc.toJSON();
    const nextName = patch.name !== undefined ? patch.name : current.name;
    const nextCategoryId = patch.categoryId !== undefined ? patch.categoryId : current.categoryId;
    const categories = await this.listCategories();
    const validation = validateSubcategoryInput(nextName, nextCategoryId, categories);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const updatedAt = new Date().toISOString();
    await doc.incrementalPatch({ name: nextName.trim(), categoryId: nextCategoryId, updatedAt });

    // Maintain hierarchical integrity if subcategory moved to another category
    if (nextCategoryId !== current.categoryId) {
      const childNotes = await this.db.notes.find({ selector: { subcategoryId: id } }).exec();
      for (const noteDoc of childNotes) {
        const curNote = noteDoc.toJSON();
        await noteDoc.incrementalPatch({ categoryId: nextCategoryId, updatedAt });
        const refreshed = toNote((await this.db.notes.findOne(curNote.id).exec())!.toJSON());
        await this.enqueueMutation('notes', refreshed, curNote.syncRevision);
      }
    }

    const entity = toSubcategory((await this.db.subcategories.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('subcategories', entity, current.syncRevision);
    return entity;
  }

  async deleteSubcategory(id: string): Promise<void> {
    const doc = await this.db.subcategories.findOne(id).exec();
    if (!doc) return;
    const notes = (await this.listNotes()).filter((n) => n.subcategoryId === id);
    for (const note of notes) {
      await this.deleteNote(note.id);
    }
    const current = doc.toJSON();
    await doc.incrementalPatch({ isDeleted: true, updatedAt: new Date().toISOString() });
    const entity = toSubcategory((await this.db.subcategories.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('subcategories', entity, current.syncRevision);
  }

  async createNote(input: {
    subcategoryId: string;
    content: string;
    comment?: string;
  }): Promise<Note> {
    const categories = await this.listCategories();
    const subcategories = await this.listSubcategories();
    const sub = subcategories.find((s) => s.id === input.subcategoryId);
    const categoryId = sub?.categoryId ?? '';
    const validation = validateNoteInput(
      {
        content: input.content,
        comment: input.comment,
        categoryId,
        subcategoryId: input.subcategoryId,
      },
      categories,
      subcategories
    );
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const existing = (await this.listNotes()).filter((n) => n.subcategoryId === input.subcategoryId);
    const now = new Date().toISOString();
    const record: RxNoteDoc = {
      id: newId(),
      ownerId: this.ownerId,
      categoryId,
      subcategoryId: input.subcategoryId,
      content: input.content,
      comment: input.comment ?? '',
      sortOrder: existing.length,
      syncRevision: 0,
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
    };
    await this.db.notes.insert(record);
    const entity = toNote(record);
    await this.enqueueMutation('notes', entity, 0);
    return entity;
  }

  async updateNote(
    id: string,
    patch: { content?: string; comment?: string; subcategoryId?: string }
  ): Promise<Note> {
    const doc = await this.db.notes.findOne(id).exec();
    if (!doc) throw new Error('Nota no encontrada.');
    const current = doc.toJSON();
    const nextSubcategoryId = patch.subcategoryId ?? current.subcategoryId;
    const nextContent = patch.content !== undefined ? patch.content : current.content;
    const nextComment = patch.comment !== undefined ? patch.comment : current.comment;

    const categories = await this.listCategories();
    const subcategories = await this.listSubcategories();
    const sub = subcategories.find((s) => s.id === nextSubcategoryId);
    const nextCategoryId = sub?.categoryId ?? '';

    const validation = validateNoteInput(
      {
        content: nextContent,
        comment: nextComment,
        categoryId: nextCategoryId,
        subcategoryId: nextSubcategoryId,
      },
      categories,
      subcategories
    );
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const updatedAt = new Date().toISOString();
    await doc.incrementalPatch({
      categoryId: nextCategoryId,
      subcategoryId: nextSubcategoryId,
      content: nextContent,
      comment: nextComment,
      updatedAt,
    });
    const entity = toNote((await this.db.notes.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('notes', entity, current.syncRevision);
    return entity;
  }

  async deleteNote(id: string): Promise<void> {
    const doc = await this.db.notes.findOne(id).exec();
    if (!doc) return;
    const current = doc.toJSON();
    await doc.incrementalPatch({ isDeleted: true, updatedAt: new Date().toISOString() });
    const entity = toNote((await this.db.notes.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('notes', entity, current.syncRevision);
  }

  async applyRemoteDocument(entityType: SyncEntityType, remoteDoc: SyncDocument): Promise<void> {
    const pending = await this.db.pending_mutations.findOne(`${entityType}:${remoteDoc.id}`).exec();
    if (pending) {
      const localDoc = JSON.parse(pending.toJSON().docJson) as SyncDocument;
      if (JSON.stringify({ ...localDoc, revision: 0, updatedAt: '' }) !== JSON.stringify({ ...remoteDoc, revision: 0, updatedAt: '' })) {
        await this.recordConflict(entityType, remoteDoc.id, localDoc, remoteDoc);
        return;
      }
      await pending.remove();
    }

    await this.upsertRawEntity(entityType, remoteDoc);
  }

  async applyAcceptedServerDoc(entityType: SyncEntityType, serverDoc: SyncDocument): Promise<void> {
    await this.upsertRawEntity(entityType, serverDoc);
    await this.clearPendingMutation(entityType, serverDoc.id);
  }

  async recordConflict(
    entityType: SyncEntityType,
    entityId: string,
    localDoc: SyncDocument,
    remoteDoc: SyncDocument
  ): Promise<SyncConflict> {
    const record: RxConflictDoc = {
      id: `${entityType}:${entityId}`,
      entityType,
      entityId,
      localDocJson: JSON.stringify(localDoc),
      remoteDocJson: JSON.stringify(remoteDoc),
      detectedAt: new Date().toISOString(),
      resolved: false,
    };
    await this.db.conflicts.upsert(record);
    return toConflict(record);
  }

  async resolveConflict(
    conflictId: string,
    resolution: 'keep_local' | 'keep_remote' | 'merge',
    mergedFields?: { content?: string; comment?: string; name?: string }
  ): Promise<void> {
    const doc = await this.db.conflicts.findOne(conflictId).exec();
    if (!doc) return;
    const conflict = toConflict(doc.toJSON());

    if (resolution === 'keep_remote') {
      await this.upsertRawEntity(conflict.entityType, conflict.remoteDoc);
      await this.clearPendingMutation(conflict.entityType, conflict.entityId);
    } else {
      const baseDoc =
        resolution === 'keep_local'
          ? { ...conflict.localDoc }
          : ({ ...conflict.localDoc, ...mergedFields } as SyncDocument);
      const nextDoc: SyncDocument = {
        ...baseDoc,
        revision: conflict.remoteDoc.revision,
        updatedAt: new Date().toISOString(),
      };
      await this.upsertRawEntity(conflict.entityType, nextDoc);
      await this.enqueueMutation(conflict.entityType, nextDoc, conflict.remoteDoc.revision);
    }

    await doc.incrementalPatch({ resolved: true });
  }

  async restoreBackup(backup: EverlainBackup): Promise<void> {
    for (const cat of backup.categories) {
      await this.upsertRawEntity('categories', { ...cat, ownerId: this.ownerId });
      await this.enqueueMutation('categories', { ...cat, ownerId: this.ownerId }, cat.revision);
    }
    for (const sub of backup.subcategories) {
      await this.upsertRawEntity('subcategories', { ...sub, ownerId: this.ownerId });
      await this.enqueueMutation('subcategories', { ...sub, ownerId: this.ownerId }, sub.revision);
    }
    for (const note of backup.notes) {
      await this.upsertRawEntity('notes', { ...note, ownerId: this.ownerId });
      await this.enqueueMutation('notes', { ...note, ownerId: this.ownerId }, note.revision);
    }
  }

  private async upsertRawEntity(entityType: SyncEntityType, doc: SyncDocument): Promise<void> {
    if (entityType === 'categories') {
      const c = doc as Category;
      await this.db.categories.upsert({
        id: c.id,
        ownerId: c.ownerId,
        name: c.name,
        sortOrder: c.sortOrder,
        syncRevision: c.revision,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        isDeleted: c._deleted,
      });
    } else if (entityType === 'subcategories') {
      const s = doc as Subcategory;
      await this.db.subcategories.upsert({
        id: s.id,
        ownerId: s.ownerId,
        categoryId: s.categoryId,
        name: s.name,
        sortOrder: s.sortOrder,
        syncRevision: s.revision,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        isDeleted: s._deleted,
      });
    } else {
      const n = doc as Note;
      await this.db.notes.upsert({
        id: n.id,
        ownerId: n.ownerId,
        categoryId: n.categoryId,
        subcategoryId: n.subcategoryId,
        content: n.content,
        comment: n.comment,
        sortOrder: n.sortOrder,
        syncRevision: n.revision,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        isDeleted: n._deleted,
      });
    }
  }
}
