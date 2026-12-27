import React from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { Category, Note, Subcategory } from '@everlain/core';

interface TrashModalProps {
  trash: {
    categories: Category[];
    subcategories: Subcategory[];
    notes: Note[];
  };
  onRestoreCategory: (id: string) => Promise<void>;
  onRestoreSubcategory: (id: string) => Promise<void>;
  onRestoreNote: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
  onClose: () => void;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  trash,
  onRestoreCategory,
  onRestoreSubcategory,
  onRestoreNote,
  onEmptyTrash,
  onClose,
}) => {
  const total =
    trash.categories.length + trash.subcategories.length + trash.notes.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Papelera y recuperación"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Papelera ({total})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar papelera"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {total === 0 ? (
            <p className="py-8 text-center text-slate-500">
              La papelera está vacía. Las notas y categorías eliminadas aparecerán aquí para poder restaurarlas.
            </p>
          ) : (
            <>
              {trash.categories.length > 0 && (
                <div>
                  <h3 className="mb-1.5 font-semibold text-slate-600 uppercase dark:text-slate-400">
                    Categorías ({trash.categories.length})
                  </h3>
                  <div className="space-y-1">
                    {trash.categories.map((cat) => (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 dark:border-slate-800"
                      >
                        <span className="font-medium">{cat.name}</span>
                        <button
                          type="button"
                          onClick={() => void onRestoreCategory(cat.id)}
                          className="inline-flex items-center gap-1 rounded border border-emerald-600 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restaurar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {trash.subcategories.length > 0 && (
                <div>
                  <h3 className="mb-1.5 font-semibold text-slate-600 uppercase dark:text-slate-400">
                    Subcategorías ({trash.subcategories.length})
                  </h3>
                  <div className="space-y-1">
                    {trash.subcategories.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 dark:border-slate-800"
                      >
                        <span className="font-medium">{sub.name}</span>
                        <button
                          type="button"
                          onClick={() => void onRestoreSubcategory(sub.id)}
                          className="inline-flex items-center gap-1 rounded border border-emerald-600 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restaurar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {trash.notes.length > 0 && (
                <div>
                  <h3 className="mb-1.5 font-semibold text-slate-600 uppercase dark:text-slate-400">
                    Notas ({trash.notes.length})
                  </h3>
                  <div className="space-y-1">
                    {trash.notes.map((note) => (
                      <div
                        key={note.id}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200 px-3 py-1.5 dark:border-slate-800"
                      >
                        <span className="truncate font-mono">{note.content}</span>
                        <button
                          type="button"
                          onClick={() => void onRestoreNote(note.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-600 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restaurar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          {total > 0 ? (
            <button
              type="button"
              onClick={() => void onEmptyTrash()}
              className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
            >
              Vaciar papelera permanentemente
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
