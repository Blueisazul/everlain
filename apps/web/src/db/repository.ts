import {
  validateBackupIntegrity,
  validateCategoryInput,
  validateNoteInput,
  validateSubcategoryInput,
  type BackupRestoreMode,
  type Category,
  type EverlainBackup,
  type Note,
  type NoteBlockKind,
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
    ...(doc.blockKind ? { blockKind: doc.blockKind } : {}),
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
    blockKind?: NoteBlockKind;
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
      ...(input.blockKind ? { blockKind: input.blockKind } : {}),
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
    patch: {
      content?: string;
      comment?: string;
      subcategoryId?: string;
      blockKind?: NoteBlockKind;
      sortOrder?: number;
    }
  ): Promise<Note> {
    const doc = await this.db.notes.findOne(id).exec();
    if (!doc) throw new Error('Nota no encontrada.');
    const current = doc.toJSON();
    const nextSubcategoryId = patch.subcategoryId ?? current.subcategoryId;
    const nextContent = patch.content !== undefined ? patch.content : current.content;
    const nextComment = patch.comment !== undefined ? patch.comment : current.comment;
    const nextBlockKind = patch.blockKind !== undefined ? patch.blockKind : current.blockKind;
    const nextSortOrder = patch.sortOrder !== undefined ? patch.sortOrder : current.sortOrder;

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
      sortOrder: nextSortOrder,
      ...(nextBlockKind ? { blockKind: nextBlockKind } : {}),
      updatedAt,
    });
    const entity = toNote((await this.db.notes.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('notes', entity, current.syncRevision);
    return entity;
  }

  async updateNoteSortOrders(patches: Array<{ noteId: string; sortOrder: number }>): Promise<void> {
    for (const patch of patches) {
      const doc = await this.db.notes.findOne(patch.noteId).exec();
      if (!doc) continue;
      const current = doc.toJSON();
      await doc.incrementalPatch({
        sortOrder: patch.sortOrder,
        updatedAt: new Date().toISOString(),
      });
      const entity = toNote((await this.db.notes.findOne(patch.noteId).exec())!.toJSON());
      await this.enqueueMutation('notes', entity, current.syncRevision);
    }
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

  async listTrash(): Promise<{
    categories: Category[];
    subcategories: Subcategory[];
    notes: Note[];
  }> {
    const [cats, subs, notes] = await Promise.all([
      this.listCategories(true),
      this.listSubcategories(true),
      this.listNotes(true),
    ]);
    return {
      categories: cats.filter((c) => c._deleted),
      subcategories: subs.filter((s) => s._deleted),
      notes: notes.filter((n) => n._deleted),
    };
  }

  async getDeleteImpact(
    type: 'category' | 'subcategory' | 'note',
    id: string
  ): Promise<{ subcategoriesAffected: number; notesAffected: number }> {
    if (type === 'note') {
      return { subcategoriesAffected: 0, notesAffected: 1 };
    }
    if (type === 'subcategory') {
      const notes = (await this.listNotes()).filter((n) => n.subcategoryId === id);
      return { subcategoriesAffected: 1, notesAffected: notes.length };
    }
    const subs = (await this.listSubcategories()).filter((s) => s.categoryId === id);
    const notes = (await this.listNotes()).filter((n) => n.categoryId === id);
    return { subcategoriesAffected: subs.length, notesAffected: notes.length };
  }

  async restoreCategory(id: string, restoreChildren = true): Promise<void> {
    const doc = await this.db.categories.findOne(id).exec();
    if (!doc) return;
    const current = doc.toJSON();
    const updatedAt = new Date().toISOString();
    await doc.incrementalPatch({ isDeleted: false, updatedAt });
    const entity = toCategory((await this.db.categories.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('categories', entity, current.syncRevision);

    if (restoreChildren) {
      const subs = (await this.listSubcategories(true)).filter(
        (s) => s.categoryId === id && s._deleted
      );
      for (const sub of subs) {
        await this.restoreSubcategory(sub.id, true);
      }
    }
  }

  async restoreSubcategory(id: string, restoreChildren = true): Promise<void> {
    const doc = await this.db.subcategories.findOne(id).exec();
    if (!doc) return;
    const current = doc.toJSON();
    // Ensure parent category is also active
    const parentCat = await this.db.categories.findOne(current.categoryId).exec();
    if (parentCat && parentCat.toJSON().isDeleted) {
      await this.restoreCategory(current.categoryId, false);
    }

    const updatedAt = new Date().toISOString();
    await doc.incrementalPatch({ isDeleted: false, updatedAt });
    const entity = toSubcategory((await this.db.subcategories.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('subcategories', entity, current.syncRevision);

    if (restoreChildren) {
      const childNotes = (await this.listNotes(true)).filter(
        (n) => n.subcategoryId === id && n._deleted
      );
      for (const note of childNotes) {
        await this.restoreNote(note.id);
      }
    }
  }

  async restoreNote(id: string): Promise<void> {
    const doc = await this.db.notes.findOne(id).exec();
    if (!doc) return;
    const current = doc.toJSON();
    const parentSub = await this.db.subcategories.findOne(current.subcategoryId).exec();
    if (parentSub && parentSub.toJSON().isDeleted) {
      await this.restoreSubcategory(current.subcategoryId, false);
    }
    const updatedAt = new Date().toISOString();
    await doc.incrementalPatch({ isDeleted: false, updatedAt });
    const entity = toNote((await this.db.notes.findOne(id).exec())!.toJSON());
    await this.enqueueMutation('notes', entity, current.syncRevision);
  }

  async permanentlyDeleteNote(id: string): Promise<void> {
    const doc = await this.db.notes.findOne(id).exec();
    if (doc && doc.toJSON().isDeleted) {
      await doc.remove();
      await this.clearPendingMutation('notes', id);
    }
  }

  async emptyTrash(): Promise<void> {
    const [noteDocs, subDocs, catDocs] = await Promise.all([
      this.db.notes.find().exec(),
      this.db.subcategories.find().exec(),
      this.db.categories.find().exec(),
    ]);
    for (const d of noteDocs) {
      if (d.toJSON().isDeleted) await d.remove();
    }
    for (const d of subDocs) {
      if (d.toJSON().isDeleted) await d.remove();
    }
    for (const d of catDocs) {
      if (d.toJSON().isDeleted) await d.remove();
    }
  }

  async moveNotes(noteIds: string[], targetSubcategoryId: string): Promise<void> {
    for (const id of noteIds) {
      await this.updateNote(id, { subcategoryId: targetSubcategoryId });
    }
  }

  /**
   * Returns all categories, subcategories, and notes INCLUDING soft-deleted tombstones
   * so cloud sync propagates both edits and deletions accurately across devices.
   */
  async exportAllForSync(): Promise<{
    categories: Category[];
    subcategories: Subcategory[];
    notes: Note[];
  }> {
    const [catDocs, subDocs, noteDocs] = await Promise.all([
      this.db.categories.find().exec(),
      this.db.subcategories.find().exec(),
      this.db.notes.find().exec(),
    ]);
    return {
      categories: catDocs.map((d) => toCategory(d.toJSON())),
      subcategories: subDocs.map((d) => toSubcategory(d.toJSON())),
      notes: noteDocs.map((d) => toNote(d.toJSON())),
    };
  }

  /**
   * Transactional structural backup restoration with pre-write integrity validation
   * and automatic rollback on failure.
   */
  async restoreBackup(
    backup: EverlainBackup,
    options: {
      mode?: BackupRestoreMode;
      confirmReplace?: boolean;
      /**
       * When true (used by GitHub cloud sync pull), updates existing records if
       * the incoming remote version has a newer `updatedAt` timestamp and removes
       * duplicate empty seeded categories with the same normalized name.
       */
      preferNewerByTimestamp?: boolean;
      /** Internal test hook to simulate mid-write failure and verify rollback */
      _failAtNoteIndex?: number;
    } = {}
  ): Promise<{
    addedCategories: number;
    addedSubcategories: number;
    addedNotes: number;
    skippedExisting: number;
  }> {
    const mode: BackupRestoreMode = options.mode ?? 'merge';
    const integrity = validateBackupIntegrity(backup);
    if (!integrity.valid) {
      throw new Error(`Respaldo inválido: ${integrity.errors.join(' ')}`);
    }

    const activeNotes = await this.listNotes();
    if (mode === 'restore_empty' && activeNotes.length > 0) {
      throw new Error(
        'La base actual ya contiene notas. Selecciona modo "Combinar" o "Restauración controlada".'
      );
    }
    if (mode === 'controlled_replace' && !options.confirmReplace) {
      throw new Error(
        'La restauración controlada requiere confirmación explícita antes de reemplazar los datos existentes.'
      );
    }

    // 1. Capture full pre-import snapshot for atomic rollback
    const [snapCats, snapSubs, snapNotes, snapPending] = await Promise.all([
      this.db.categories.find().exec().then((docs) => docs.map((d) => ({ ...d.toJSON() }))),
      this.db.subcategories.find().exec().then((docs) => docs.map((d) => ({ ...d.toJSON() }))),
      this.db.notes.find().exec().then((docs) => docs.map((d) => ({ ...d.toJSON() }))),
      this.db.pending_mutations.find().exec().then((docs) => docs.map((d) => ({ ...d.toJSON() }))),
    ]);

    const existingCatById = new Map(snapCats.map((c) => [c.id, c]));
    const existingSubById = new Map(snapSubs.map((s) => [s.id, s]));
    const existingNoteById = new Map(snapNotes.map((n) => [n.id, n]));
    const existingCatIds = new Set(snapCats.filter((c) => !c.isDeleted).map((c) => c.id));
    const existingSubIds = new Set(snapSubs.filter((s) => !s.isDeleted).map((s) => s.id));
    const existingNoteIds = new Set(snapNotes.filter((n) => !n.isDeleted).map((n) => n.id));
    const preferNewer = Boolean(options.preferNewerByTimestamp);

    const clearAllCollections = async () => {
      const [cDocs, sDocs, nDocs, pDocs] = await Promise.all([
        this.db.categories.find().exec(),
        this.db.subcategories.find().exec(),
        this.db.notes.find().exec(),
        this.db.pending_mutations.find().exec(),
      ]);
      for (const d of nDocs) await d.remove();
      for (const d of sDocs) await d.remove();
      for (const d of cDocs) await d.remove();
      for (const d of pDocs) await d.remove();
    };

    const rollback = async () => {
      await clearAllCollections();
      for (const c of snapCats) await this.db.categories.upsert(c);
      for (const s of snapSubs) await this.db.subcategories.upsert(s);
      for (const n of snapNotes) await this.db.notes.upsert(n);
      for (const p of snapPending) await this.db.pending_mutations.upsert(p);
    };

    let addedCategories = 0;
    let addedSubcategories = 0;
    let addedNotes = 0;
    let skippedExisting = 0;

    try {
      if (mode === 'restore_empty' || mode === 'controlled_replace') {
        await clearAllCollections();
      }

      // When syncing from remote GitHub, deduplicate empty local seed categories
      // (e.g. default "General" with a different local UUID) so categories never duplicate.
      if (mode === 'merge' && preferNewer && backup.categories.length > 0) {
        const incomingNames = new Set(
          backup.categories.filter((c) => !c._deleted).map((c) => c.name.trim().toLowerCase())
        );
        const incomingCatIds = new Set(backup.categories.map((c) => c.id));
        for (const localCat of snapCats) {
          if (localCat.isDeleted || incomingCatIds.has(localCat.id)) continue;
          if (!incomingNames.has(localCat.name.trim().toLowerCase())) continue;
          const localNotesInCat = snapNotes.filter(
            (n) => !n.isDeleted && n.categoryId === localCat.id
          );
          if (localNotesInCat.length === 0) {
            // Remove empty duplicate seed subcategories + category
            const dupSubs = await this.db.subcategories
              .find({ selector: { categoryId: localCat.id } })
              .exec();
            for (const sDoc of dupSubs) await sDoc.remove();
            const catDoc = await this.db.categories.findOne(localCat.id).exec();
            if (catDoc) await catDoc.remove();
          }
        }
      }

      for (const cat of backup.categories) {
        const existingLocal = existingCatById.get(cat.id);
        if (mode === 'merge' && existingLocal) {
          if (preferNewer && cat.updatedAt > existingLocal.updatedAt) {
            const entity: Category = { ...cat, ownerId: this.ownerId };
            await this.upsertRawEntity('categories', entity);
            addedCategories += 1;
          } else if (existingCatIds.has(cat.id)) {
            skippedExisting += 1;
          }
          continue;
        }
        const entity: Category = { ...cat, ownerId: this.ownerId };
        await this.upsertRawEntity('categories', entity);
        if (!preferNewer) await this.enqueueMutation('categories', entity, 0);
        addedCategories += 1;
      }

      for (const sub of backup.subcategories) {
        const existingLocal = existingSubById.get(sub.id);
        if (mode === 'merge' && existingLocal) {
          if (preferNewer && sub.updatedAt > existingLocal.updatedAt) {
            const entity: Subcategory = { ...sub, ownerId: this.ownerId };
            await this.upsertRawEntity('subcategories', entity);
            addedSubcategories += 1;
          } else if (existingSubIds.has(sub.id)) {
            skippedExisting += 1;
          }
          continue;
        }
        const entity: Subcategory = { ...sub, ownerId: this.ownerId };
        await this.upsertRawEntity('subcategories', entity);
        if (!preferNewer) await this.enqueueMutation('subcategories', entity, 0);
        addedSubcategories += 1;
      }

      for (let i = 0; i < backup.notes.length; i += 1) {
        if (options._failAtNoteIndex !== undefined && i === options._failAtNoteIndex) {
          throw new Error('Error simulado durante la escritura transaccional de respaldo.');
        }
        const note = backup.notes[i];
        const existingLocal = existingNoteById.get(note.id);
        if (mode === 'merge' && existingLocal) {
          if (preferNewer && note.updatedAt > existingLocal.updatedAt) {
            const entity: Note = { ...note, ownerId: this.ownerId };
            await this.upsertRawEntity('notes', entity);
            addedNotes += 1;
          } else if (existingNoteIds.has(note.id)) {
            skippedExisting += 1;
          }
          continue;
        }
        const entity: Note = { ...note, ownerId: this.ownerId };
        await this.upsertRawEntity('notes', entity);
        if (!preferNewer) await this.enqueueMutation('notes', entity, 0);
        addedNotes += 1;
      }

      return { addedCategories, addedSubcategories, addedNotes, skippedExisting };
    } catch (err) {
      await rollback();
      throw err;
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
        ...(n.blockKind ? { blockKind: n.blockKind } : {}),
        syncRevision: n.revision,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        isDeleted: n._deleted,
      });
    }
  }
}
