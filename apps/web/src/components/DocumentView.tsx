import React, { Suspense, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Download,
  FilePlus2,
  FileText,
  Layers,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  buildCompositeDocument,
  exportCompositeDocument,
  reorderCompositeBlocks,
  type BlockOrderPatch,
  type CompositeBlock,
  type Note,
  type NoteBlockKind,
  type Subcategory,
} from '@everlain/core';

const LazyRichBlockEditor = React.lazy(() => import('./RichBlockEditor'));

interface DocumentViewProps {
  title: string;
  notes: Note[];
  allNotes: Note[];
  subcategories: Subcategory[];
  defaultSubcategoryId: string | null;
  subcategoryNameById: Map<string, string>;
  onCreateBlock: (input: {
    subcategoryId: string;
    content: string;
    comment?: string;
    blockKind: NoteBlockKind;
  }) => Promise<void>;
  onUpdateBlock: (
    noteId: string,
    patch: { content?: string; comment?: string; blockKind?: NoteBlockKind }
  ) => Promise<void>;
  onReorderBlocks: (patches: BlockOrderPatch[]) => Promise<void>;
  onInsertExistingNote: (noteId: string, targetSubcategoryId: string) => Promise<void>;
  onDeleteBlock: (note: Note) => void;
}

export const DocumentView: React.FC<DocumentViewProps> = ({
  title,
  notes,
  allNotes,
  subcategories,
  defaultSubcategoryId,
  subcategoryNameById,
  onCreateBlock,
  onUpdateBlock,
  onReorderBlocks,
  onInsertExistingNote,
  onDeleteBlock,
}) => {
  const compositeDoc = useMemo(() => buildCompositeDocument(notes, title), [notes, title]);
  const [drafts, setDrafts] = useState<Record<string, { content: string; comment: string }>>({});
  const [activeRichBlockId, setActiveRichBlockId] = useState<string | null>(null);
  const [newFreeformText, setNewFreeformText] = useState('');
  const [showInsertPicker, setShowInsertPicker] = useState(false);
  const [savedBlockId, setSavedBlockId] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const visibleIds = useMemo(() => new Set(notes.map((n) => n.id)), [notes]);
  const insertableNotes = useMemo(
    () => allNotes.filter((n) => !visibleIds.has(n.id) && !n._deleted),
    [allNotes, visibleIds]
  );

  const targetSubcategoryId = defaultSubcategoryId ?? subcategories[0]?.id ?? null;

  const getDraft = (block: CompositeBlock) =>
    drafts[block.noteId] ?? { content: block.content, comment: block.comment };

  const commitBlock = async (block: CompositeBlock, nextContent?: string, nextComment?: string) => {
    const current = getDraft(block);
    const contentToSave = nextContent !== undefined ? nextContent : current.content;
    const commentToSave = nextComment !== undefined ? nextComment : current.comment;
    if (!contentToSave.trim()) return;
    if (contentToSave === block.content && commentToSave === block.comment) return;

    await onUpdateBlock(block.noteId, {
      content: contentToSave,
      comment: commentToSave,
    });
    setSavedBlockId(block.noteId);
    setTimeout(() => {
      setSavedBlockId((curr) => (curr === block.noteId ? null : curr));
    }, 1800);
  };

  const handleMove = async (fromIndex: number, toIndex: number) => {
    const { patches } = reorderCompositeBlocks(compositeDoc.blocks, fromIndex, toIndex);
    if (patches.length > 0) {
      await onReorderBlocks(patches);
    }
  };

  const handleAddFreeformBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSubcategoryId || !newFreeformText.trim()) return;
    await onCreateBlock({
      subcategoryId: targetSubcategoryId,
      content: newFreeformText,
      comment: '',
      blockKind: 'freeform',
    });
    setNewFreeformText('');
  };

  const handleExportMarkdown = () => {
    const md = exportCompositeDocument(compositeDoc, 'markdown');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'everlain-documento'}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setExportFeedback('Documento Markdown (.md) exportado.');
    setTimeout(() => setExportFeedback(null), 2500);
  };

  return (
    <article
      aria-label="Vista de documento compuesto"
      className="mx-auto w-full max-w-3xl space-y-5 pb-12"
    >
      {/* Document Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-600" />
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Vista Documento / Blog · {compositeDoc.blocks.length} bloque(s) · Cada bloque conserva su identidad individual, revisión y sincronización por registro.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {targetSubcategoryId && insertableNotes.length > 0 && (
            <button
              type="button"
              onClick={() => setShowInsertPicker((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Layers className="h-3.5 w-3.5" />
              Insertar nota existente
            </button>
          )}
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar .md
          </button>
        </div>
      </header>

      {exportFeedback && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
        >
          {exportFeedback}
        </div>
      )}

      {/* Existing structured note picker */}
      {showInsertPicker && targetSubcategoryId && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>Insertar nota estructurada existente en este documento</span>
            <button
              type="button"
              onClick={() => setShowInsertPicker(false)}
              className="text-[11px] text-slate-500 hover:underline"
            >
              Cerrar
            </button>
          </div>
          <div className="max-h-44 space-y-1 overflow-y-auto">
            {insertableNotes.slice(0, 30).map((note) => (
              <div
                key={note.id}
                className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <div className="min-w-0 flex-1 truncate font-mono text-slate-800 dark:text-slate-200">
                  {note.content}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await onInsertExistingNote(note.id, targetSubcategoryId);
                    setShowInsertPicker(false);
                  }}
                  className="shrink-0 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-700"
                >
                  Incluir
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Continuous Writing Canvas */}
      {compositeDoc.blocks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Este documento aún no tiene bloques.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Escribe un bloque libre en Markdown abajo o inserta notas estructuradas existentes.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {compositeDoc.blocks.map((block, idx) => {
            const isFreeform = block.blockKind === 'freeform';
            const draft = getDraft(block);
            const originalNote = noteById.get(block.noteId);
            const isRichOpen = activeRichBlockId === block.noteId;

            return (
              <section
                key={block.noteId}
                aria-label={isFreeform ? 'Bloque de contenido libre' : 'Bloque de nota estructurada'}
                className={`rounded-lg border transition ${
                  isFreeform
                    ? 'border-l-4 border-slate-200 border-l-emerald-500 bg-white dark:border-slate-800 dark:border-l-emerald-500 dark:bg-slate-900'
                    : 'border-l-4 border-slate-200 border-l-indigo-500 bg-slate-50/70 dark:border-slate-800 dark:border-l-indigo-400 dark:bg-slate-900/70'
                }`}
              >
                {/* Block metadata bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-[11px] dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isFreeform ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                        <FileText className="h-3 w-3" />
                        Texto libre · Markdown
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                        <Layers className="h-3 w-3" />
                        Nota estructurada
                      </span>
                    )}
                    <span className="font-mono text-slate-400">
                      #{block.noteId.slice(0, 8)} · rev {block.revision}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {subcategoryNameById.get(block.subcategoryId) ?? 'Sin subcategoría'}
                    </span>
                    {savedBlockId === block.noteId && (
                      <span className="inline-flex items-center gap-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3 w-3" />
                        Guardado
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {isFreeform && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveRichBlockId((curr) =>
                            curr === block.noteId ? null : block.noteId
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                          isRichOpen
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        {isRichOpen ? 'Cerrar editor enriquecido' : 'Editor enriquecido'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label="Mover bloque hacia arriba"
                      title="Mover arriba"
                      onClick={() => void handleMove(idx, idx - 1)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === compositeDoc.blocks.length - 1}
                      aria-label="Mover bloque hacia abajo"
                      title="Mover abajo"
                      onClick={() => void handleMove(idx, idx + 1)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {originalNote && (
                      <button
                        type="button"
                        aria-label="Enviar bloque a la papelera"
                        title="Enviar a papelera"
                        onClick={() => onDeleteBlock(originalNote)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Block content */}
                <div className="space-y-2 p-3">
                  {isFreeform && isRichOpen ? (
                    <Suspense
                      fallback={
                        <div className="rounded border border-slate-200 p-3 text-xs text-slate-400">
                          Cargando editor enriquecido Tiptap...
                        </div>
                      }
                    >
                      <LazyRichBlockEditor
                        initialMarkdown={draft.content}
                        onChangeMarkdown={(nextMd) => {
                          setDrafts((prev) => ({
                            ...prev,
                            [block.noteId]: { ...draft, content: nextMd },
                          }));
                        }}
                      />
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => void commitBlock(block)}
                          className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Guardar bloque
                        </button>
                      </div>
                    </Suspense>
                  ) : (
                    <textarea
                      aria-label={`Contenido del bloque ${idx + 1}`}
                      value={draft.content}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [block.noteId]: { ...draft, content: e.target.value },
                        }))
                      }
                      onBlur={() => void commitBlock(block)}
                      rows={isFreeform ? Math.max(4, draft.content.split('\n').length + 1) : Math.max(2, draft.content.split('\n').length)}
                      className={`w-full resize-y bg-transparent focus:outline-none ${
                        isFreeform
                          ? 'text-sm leading-relaxed text-slate-900 dark:text-slate-100'
                          : 'font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100'
                      }`}
                    />
                  )}

                  {/* Optional comment */}
                  <input
                    type="text"
                    aria-label={`Comentario del bloque ${idx + 1}`}
                    value={draft.comment}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [block.noteId]: { ...draft, comment: e.target.value },
                      }))
                    }
                    onBlur={() => void commitBlock(block)}
                    placeholder="Añadir comentario opcional en segundo plano..."
                    className="w-full border-t border-slate-100 bg-transparent pt-1.5 text-xs text-slate-500 placeholder:text-slate-400 focus:outline-none dark:border-slate-800 dark:text-slate-400"
                  />
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* New Freeform Block Composer */}
      {targetSubcategoryId && (
        <form
          onSubmit={(e) => void handleAddFreeformBlock(e)}
          className="rounded-lg border border-emerald-200 bg-white p-4 shadow-xs dark:border-emerald-900/60 dark:bg-slate-900"
        >
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <FilePlus2 className="h-3.5 w-3.5" />
            Nuevo bloque de redacción libre (Markdown)
          </div>
          <textarea
            value={newFreeformText}
            onChange={(e) => setNewFreeformText(e.target.value)}
            rows={4}
            placeholder="# Título de sección&#10;&#10;Escribe párrafos extensos, listas, citas o checklists en Markdown..."
            aria-label="Nuevo bloque libre en Markdown"
            className="w-full resize-y rounded-md border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Se guardará como bloque libre en{' '}
              <strong>{subcategoryNameById.get(targetSubcategoryId) ?? 'subcategoría actual'}</strong> y se incluirá en respaldos y sincronización.
            </span>
            <button
              type="submit"
              disabled={!newFreeformText.trim()}
              className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              Añadir bloque libre
            </button>
          </div>
        </form>
      )}
    </article>
  );
};
