import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Category, Note, Subcategory } from '@everlain/core';

interface SidebarProps {
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
  selectedCategoryId: string | null;
  selectedSubcategoryId: string | null;
  onSelectAll: () => void;
  onSelectCategory: (categoryId: string) => void;
  onSelectSubcategory: (categoryId: string, subcategoryId: string) => void;
  onCreateCategory: (name: string) => Promise<void>;
  onUpdateCategory: (id: string, name: string) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onCreateSubcategory: (categoryId: string, name: string) => Promise<void>;
  onUpdateSubcategory: (id: string, name: string) => Promise<void>;
  onDeleteSubcategory: (id: string) => Promise<void>;
  dbReady?: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  categories,
  subcategories,
  notes,
  selectedCategoryId,
  selectedSubcategoryId,
  onSelectAll,
  onSelectCategory,
  onSelectSubcategory,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onCreateSubcategory,
  onUpdateSubcategory,
  onDeleteSubcategory,
  dbReady = true,
  mobileOpen,
  onCloseMobile,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [newCatName, setNewCatName] = useState('');
  const [addingSubFor, setAddingSubFor] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editingSubName, setEditingSubName] = useState('');
  const [sidebarError, setSidebarError] = useState<string | null>(null);

  const isExpanded = (catId: string) => expanded[catId] ?? true;

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSidebarError(null);
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    if (!dbReady) {
      setSidebarError('Inicializando almacenamiento local, intenta de nuevo en un instante.');
      return;
    }
    try {
      await onCreateCategory(trimmed);
      setNewCatName('');
    } catch (err) {
      setSidebarError(err instanceof Error ? err.message : 'No se pudo crear la categoría.');
    }
  };

  const handleAddSubcategory = async (e: React.FormEvent, categoryId: string) => {
    e.preventDefault();
    setSidebarError(null);
    const trimmed = newSubName.trim();
    if (!trimmed) return;
    try {
      await onCreateSubcategory(categoryId, trimmed);
      setNewSubName('');
      setAddingSubFor(null);
      setExpanded((prev) => ({ ...prev, [categoryId]: true }));
    } catch (err) {
      setSidebarError(err instanceof Error ? err.message : 'No se pudo crear la subcategoría.');
    }
  };

  const content = (
    <aside
      aria-label="Árbol jerárquico de categorías y subcategorías"
      className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
        <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
          Organización
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Cerrar menú lateral"
          className="rounded p-1 text-slate-500 hover:bg-slate-100 md:hidden dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <button
          type="button"
          onClick={() => {
            onSelectAll();
            onCloseMobile();
          }}
          className={`mb-2 flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm font-medium transition ${
            !selectedCategoryId && !selectedSubcategoryId
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <Layers className="h-4 w-4" />
            Todas las notas
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {notes.length}
          </span>
        </button>

        <ul role="tree" className="space-y-1">
          {categories.map((cat) => {
            const catSubs = subcategories.filter((s) => s.categoryId === cat.id);
            const catNoteCount = notes.filter((n) => n.categoryId === cat.id).length;
            const open = isExpanded(cat.id);
            const catSelected = selectedCategoryId === cat.id && !selectedSubcategoryId;

            return (
              <li key={cat.id} role="treeitem" aria-expanded={open}>
                <div
                  className={`group flex items-center gap-1 rounded-md px-1.5 py-1 text-sm ${
                    catSelected
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={open ? `Contraer ${cat.name}` : `Expandir ${cat.name}`}
                    onClick={() => setExpanded((p) => ({ ...p, [cat.id]: !open }))}
                    className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>

                  {editingCatId === cat.id ? (
                    <form
                      className="flex flex-1 items-center gap-1"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (editingCatName.trim()) {
                          await onUpdateCategory(cat.id, editingCatName.trim());
                        }
                        setEditingCatId(null);
                      }}
                    >
                      <input
                        autoFocus
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        onBlur={() => setEditingCatId(null)}
                        className="w-full rounded border border-emerald-500 bg-white px-1.5 py-0.5 text-xs text-slate-900 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory(cat.id);
                        onCloseMobile();
                      }}
                      className="flex flex-1 items-center gap-1.5 truncate text-left font-medium"
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{cat.name}</span>
                    </button>
                  )}

                  <span className="text-xs text-slate-400">{catNoteCount}</span>

                  <div className="hidden items-center gap-0.5 group-hover:flex group-focus-within:flex">
                    <button
                      type="button"
                      title="Nueva subcategoría"
                      aria-label={`Añadir subcategoría a ${cat.name}`}
                      onClick={() => {
                        setAddingSubFor(cat.id);
                        setExpanded((p) => ({ ...p, [cat.id]: true }));
                      }}
                      className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Renombrar categoría"
                      aria-label={`Renombrar categoría ${cat.name}`}
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setEditingCatName(cat.name);
                      }}
                      className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Eliminar categoría"
                      aria-label={`Eliminar categoría ${cat.name}`}
                      onClick={() => void onDeleteCategory(cat.id)}
                      className="rounded p-0.5 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {open && (
                  <ul role="group" className="mt-0.5 ml-4 space-y-0.5 border-l border-slate-200 pl-2 dark:border-slate-800">
                    {catSubs.map((sub) => {
                      const subCount = notes.filter((n) => n.subcategoryId === sub.id).length;
                      const subSelected = selectedSubcategoryId === sub.id;
                      return (
                        <li key={sub.id} role="treeitem" aria-selected={subSelected}>
                          <div
                            className={`group flex items-center gap-1 rounded-md px-2 py-1 text-xs ${
                              subSelected
                                ? 'bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            {editingSubId === sub.id ? (
                              <form
                                className="flex flex-1"
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  if (editingSubName.trim()) {
                                    await onUpdateSubcategory(sub.id, editingSubName.trim());
                                  }
                                  setEditingSubId(null);
                                }}
                              >
                                <input
                                  autoFocus
                                  value={editingSubName}
                                  onChange={(e) => setEditingSubName(e.target.value)}
                                  onBlur={() => setEditingSubId(null)}
                                  className="w-full rounded border border-emerald-500 bg-white px-1 py-0.5 text-xs text-slate-900 dark:bg-slate-950 dark:text-slate-100"
                                />
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectSubcategory(cat.id, sub.id);
                                  onCloseMobile();
                                }}
                                className="flex-1 truncate text-left"
                              >
                                {sub.name}
                              </button>
                            )}

                            <span className="text-[11px] text-slate-400">{subCount}</span>

                            <div className="hidden items-center gap-0.5 group-hover:flex group-focus-within:flex">
                              <button
                                type="button"
                                aria-label={`Renombrar subcategoría ${sub.name}`}
                                onClick={() => {
                                  setEditingSubId(sub.id);
                                  setEditingSubName(sub.name);
                                }}
                                className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Eliminar subcategoría ${sub.name}`}
                                onClick={() => void onDeleteSubcategory(sub.id)}
                                className="rounded p-0.5 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}

                    {addingSubFor === cat.id && (
                      <li>
                        <form
                          onSubmit={(e) => void handleAddSubcategory(e, cat.id)}
                          className="flex items-center gap-1 py-1"
                        >
                          <input
                            autoFocus
                            type="text"
                            placeholder="Nueva subcategoría..."
                            value={newSubName}
                            onChange={(e) => setNewSubName(e.target.value)}
                            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            type="submit"
                            className="rounded bg-emerald-600 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            OK
                          </button>
                        </form>
                      </li>
                    )}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <form
        onSubmit={(e) => void handleAddCategory(e)}
        className="space-y-1.5 border-t border-slate-200 p-2.5 dark:border-slate-800"
      >
        {sidebarError && (
          <p role="alert" className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {sidebarError}
          </p>
        )}
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={newCatName}
            disabled={!dbReady}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={dbReady ? 'Nueva categoría...' : 'Cargando base local...'}
            aria-label="Nombre de nueva categoría"
            className="w-full rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!dbReady || !newCatName.trim()}
            aria-label="Crear categoría"
            title="Crear categoría"
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full md:block">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="fixed inset-0 bg-slate-950/40" onClick={onCloseMobile} />
          <div className="relative z-50 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
