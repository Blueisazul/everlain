import React, { useMemo, useState } from 'react';
import { Check, CopyCheck, Trash2, X } from 'lucide-react';
import { findDuplicateGroups, type Category, type Note, type Subcategory } from '@everlain/core';

interface DuplicatesModalProps {
  notes: Note[];
  categories: Category[];
  subcategories: Subcategory[];
  onDeleteNote: (note: Note) => void;
  onClose: () => void;
}

export const DuplicatesModal: React.FC<DuplicatesModalProps> = ({
  notes,
  categories,
  subcategories,
  onDeleteNote,
  onClose,
}) => {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const subName = useMemo(() => new Map(subcategories.map((s) => [s.id, s.name])), [subcategories]);

  const groups = useMemo(
    () => findDuplicateGroups(notes).filter((g) => !dismissedIds.has(g.id)),
    [notes, dismissedIds]
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Centro de revisión de duplicados"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CopyCheck className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Centro de revisión de duplicados ({groups.length} grupos)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar centro de duplicados"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Everlain nunca elimina coincidencias exactas ni similares automáticamente. Revisa cada grupo y decide si conservar ambas notas o enviar una copia a la papelera.
          </p>

          {groups.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-slate-500">
              <Check className="h-6 w-6 text-emerald-500" />
              No se detectaron duplicados pendientes de revisión.
            </div>
          ) : (
            groups.map((group) => (
              <div
                key={group.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      group.kind === 'exact'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                    }`}
                  >
                    {group.kind === 'exact'
                      ? `Duplicado exacto (${group.notes.length})`
                      : `Posible similar (${Math.round(group.similarity * 100)}%)`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedIds((prev) => new Set([...prev, group.id]))
                    }
                    className="text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Conservar ambas
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {group.notes.map((n) => (
                    <div
                      key={n.id}
                      className="flex flex-col justify-between gap-2 rounded border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div>
                        <div className="mb-1 text-[10px] text-slate-400">
                          {catName.get(n.categoryId) ?? 'Sin categoría'} /{' '}
                          {subName.get(n.subcategoryId) ?? 'Sin subcategoría'}
                        </div>
                        <p className="font-mono text-xs whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                          {n.content}
                        </p>
                        {n.comment && (
                          <p className="mt-0.5 text-[11px] text-slate-500">({n.comment})</p>
                        )}
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => onDeleteNote(n)}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950"
                        >
                          <Trash2 className="h-3 w-3" />
                          Enviar a papelera
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
