import React, { useEffect, useState } from 'react';
import { Plus, Save, Trash2, X } from 'lucide-react';
import type { Note, Subcategory } from '@everlain/core';

interface DraftRow {
  id: string | null;
  content: string;
  comment: string;
  dirty: boolean;
  markedForDelete: boolean;
}

interface CollectionEditorProps {
  subcategory: Subcategory;
  notes: Note[];
  onCreateNote: (input: { subcategoryId: string; content: string; comment: string }) => Promise<void>;
  onUpdateNote: (id: string, patch: { content: string; comment: string }) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onClose: () => void;
}

/**
 * Edits multiple notes of a subcategory directly against the same underlying RxDB records
 * without duplicating data.
 */
export const CollectionEditor: React.FC<CollectionEditorProps> = ({
  subcategory,
  notes,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onClose,
}) => {
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRows(
      notes.map((n) => ({
        id: n.id,
        content: n.content,
        comment: n.comment,
        dirty: false,
        markedForDelete: false,
      }))
    );
  }, [notes]);

  const updateRow = (index: number, patch: Partial<DraftRow>) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch, dirty: true } : row))
    );
  };

  const addEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      { id: null, content: '', comment: '', dirty: true, markedForDelete: false },
    ]);
  };

  const handleSaveAll = async () => {
    setError(null);
    setSaving(true);
    try {
      for (const row of rows) {
        if (row.markedForDelete) {
          if (row.id) await onDeleteNote(row.id);
          continue;
        }
        if (!row.dirty) continue;
        if (!row.content.trim()) {
          if (row.id) {
            throw new Error('Las notas existentes no pueden quedar con contenido vacío.');
          }
          continue;
        }
        if (row.id) {
          await onUpdateNote(row.id, { content: row.content, comment: row.comment });
        } else {
          await onCreateNote({
            subcategoryId: subcategory.id,
            content: row.content,
            comment: row.comment,
          });
        }
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar colección.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label={`Editor de colección para ${subcategory.name}`}
      className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Editor de colección — {subcategory.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Modifica varias notas directamente sobre los mismos registros sin duplicar datos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addEmptyRow}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Añadir fila
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAll()}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Guardando...' : 'Guardar colección'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor de colección"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="mx-4 mt-3 rounded bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
        {rows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No hay notas en esta subcategoría. Usa «Añadir fila» para crear la primera.
          </p>
        ) : (
          rows.map((row, idx) => (
            <div
              key={row.id ?? `new-${idx}`}
              className={`grid grid-cols-1 gap-2 py-2 sm:grid-cols-[1fr_0.7fr_auto] ${
                row.markedForDelete ? 'opacity-40 line-through' : ''
              }`}
            >
              <input
                type="text"
                aria-label={`Contenido de nota ${idx + 1}`}
                value={row.content}
                disabled={row.markedForDelete}
                onChange={(e) => updateRow(idx, { content: e.target.value })}
                placeholder="Contenido principal..."
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="text"
                aria-label={`Comentario de nota ${idx + 1}`}
                value={row.comment}
                disabled={row.markedForDelete}
                onChange={(e) => updateRow(idx, { comment: e.target.value })}
                placeholder="Comentario opcional..."
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
              />
              <button
                type="button"
                aria-label={row.markedForDelete ? 'Deshacer eliminación' : 'Marcar para eliminar'}
                onClick={() => updateRow(idx, { markedForDelete: !row.markedForDelete })}
                className="inline-flex items-center justify-center rounded border border-slate-200 px-2 py-1 text-rose-500 hover:bg-rose-50 dark:border-slate-700 dark:hover:bg-rose-950"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
