import React, { useState } from 'react';
import { AlertTriangle, Check, GitMerge, X } from 'lucide-react';
import type { Category, Note, Subcategory, SyncConflict } from '@everlain/core';

interface ConflictModalProps {
  conflicts: SyncConflict[];
  onResolve: (
    conflictId: string,
    resolution: 'keep_local' | 'keep_remote' | 'merge',
    mergedFields?: { content?: string; comment?: string; name?: string }
  ) => Promise<void>;
  onClose: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  conflicts,
  onResolve,
  onClose,
}) => {
  const [mergeDrafts, setMergeDrafts] = useState<
    Record<string, { content?: string; comment?: string; name?: string }>
  >({});

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Resolución de conflictos de sincronización"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Conflictos de sincronización ({conflicts.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar resolución de conflictos"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {conflicts.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-slate-500">
              <Check className="h-6 w-6 text-emerald-500" />
              No hay conflictos pendientes.
            </div>
          ) : (
            conflicts.map((conflict) => {
              const isNote = conflict.entityType === 'notes';
              const localNote = conflict.localDoc as Note;
              const remoteNote = conflict.remoteDoc as Note;
              const localNamed = conflict.localDoc as Category | Subcategory;
              const remoteNamed = conflict.remoteDoc as Category | Subcategory;

              const draft = mergeDrafts[conflict.id] ?? {
                content: isNote ? `${localNote.content}\n${remoteNote.content}` : undefined,
                comment: isNote ? localNote.comment || remoteNote.comment : undefined,
                name: !isNote ? localNamed.name : undefined,
              };

              return (
                <div
                  key={conflict.id}
                  className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900/60 dark:bg-amber-950/20"
                >
                  <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase">
                      {conflict.entityType} · {conflict.entityId.slice(0, 8)}
                    </span>
                    <span>Detectado: {new Date(conflict.detectedAt).toLocaleString()}</span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                      <div className="mb-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Versión local (rev {conflict.localDoc.revision})
                      </div>
                      {isNote ? (
                        <>
                          <p className="font-mono text-xs whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                            {localNote.content}
                          </p>
                          {localNote.comment && (
                            <p className="mt-1 text-xs text-slate-500">({localNote.comment})</p>
                          )}
                        </>
                      ) : (
                        <p className="text-xs font-medium">{localNamed.name}</p>
                      )}
                    </div>

                    <div className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                      <div className="mb-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                        Versión remota (rev {conflict.remoteDoc.revision})
                      </div>
                      {isNote ? (
                        <>
                          <p className="font-mono text-xs whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                            {remoteNote.content}
                          </p>
                          {remoteNote.comment && (
                            <p className="mt-1 text-xs text-slate-500">({remoteNote.comment})</p>
                          )}
                        </>
                      ) : (
                        <p className="text-xs font-medium">{remoteNamed.name}</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 space-y-2 rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <GitMerge className="h-3.5 w-3.5" />
                      Fusión manual
                    </div>
                    {isNote ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <textarea
                          rows={2}
                          value={draft.content ?? ''}
                          onChange={(e) =>
                            setMergeDrafts((p) => ({
                              ...p,
                              [conflict.id]: { ...draft, content: e.target.value },
                            }))
                          }
                          className="rounded border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="text"
                          value={draft.comment ?? ''}
                          placeholder="Comentario fusionado..."
                          onChange={(e) =>
                            setMergeDrafts((p) => ({
                              ...p,
                              [conflict.id]: { ...draft, comment: e.target.value },
                            }))
                          }
                          className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={draft.name ?? ''}
                        onChange={(e) =>
                          setMergeDrafts((p) => ({
                            ...p,
                            [conflict.id]: { ...draft, name: e.target.value },
                          }))
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void onResolve(conflict.id, 'keep_local')}
                      className="rounded border border-emerald-600 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                    >
                      Conservar local
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolve(conflict.id, 'keep_remote')}
                      className="rounded border border-blue-600 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950"
                    >
                      Conservar remota
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolve(conflict.id, 'merge', draft)}
                      className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      Guardar fusión
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
