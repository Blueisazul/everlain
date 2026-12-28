import React, { Suspense, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Download,
  FilePlus2,
  FileText,
  LayoutGrid,
  Layers,
  List,
  Printer,
  Sparkles,
  StickyNote,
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

type DocWorkspaceMode = 'sheet' | 'blocks';
type BlocksLayout = 'postit' | 'stack';
type PostItColorId = 'neutral' | 'yellow' | 'mint' | 'sky' | 'rose' | 'lavender';

const POSTIT_COLORS_STORAGE_KEY = 'everlain_postit_colors_v1';

const POSTIT_STYLES: Record<
  PostItColorId,
  { label: string; dot: string; card: string }
> = {
  neutral: {
    label: 'Blanco',
    dot: 'bg-slate-300 dark:bg-slate-600',
    card: 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
  },
  yellow: {
    label: 'Amarillo Post-it',
    dot: 'bg-amber-300',
    card: 'border-amber-200 bg-amber-50/90 dark:border-amber-800/70 dark:bg-amber-950/35',
  },
  mint: {
    label: 'Menta',
    dot: 'bg-emerald-300',
    card: 'border-emerald-200 bg-emerald-50/85 dark:border-emerald-800/70 dark:bg-emerald-950/35',
  },
  sky: {
    label: 'Cielo',
    dot: 'bg-sky-300',
    card: 'border-sky-200 bg-sky-50/85 dark:border-sky-800/70 dark:bg-sky-950/35',
  },
  rose: {
    label: 'Rosa',
    dot: 'bg-rose-300',
    card: 'border-rose-200 bg-rose-50/85 dark:border-rose-800/70 dark:bg-rose-950/35',
  },
  lavender: {
    label: 'Lavanda',
    dot: 'bg-violet-300',
    card: 'border-violet-200 bg-violet-50/85 dark:border-violet-800/70 dark:bg-violet-950/35',
  },
};

function readPostItColors(): Record<string, PostItColorId> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(POSTIT_COLORS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PostItColorId>) : {};
  } catch {
    return {};
  }
}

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
  const [workspaceMode, setWorkspaceMode] = useState<DocWorkspaceMode>('sheet');
  const [blocksLayout, setBlocksLayout] = useState<BlocksLayout>('postit');
  const [postItColors, setPostItColors] = useState<Record<string, PostItColorId>>(() =>
    readPostItColors()
  );

  const [drafts, setDrafts] = useState<Record<string, { content: string; comment: string }>>({});
  const [activeRichBlockId, setActiveRichBlockId] = useState<string | null>(null);
  const [newFreeformText, setNewFreeformText] = useState('');
  const [newPostItColor, setNewPostItColor] = useState<PostItColorId>('yellow');
  const [showInsertPicker, setShowInsertPicker] = useState(false);
  const [savedBlockId, setSavedBlockId] = useState<string | null>(null);
  const [sheetSavedFeedback, setSheetSavedFeedback] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const sheetSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const visibleIds = useMemo(() => new Set(notes.map((n) => n.id)), [notes]);
  const insertableNotes = useMemo(
    () => allNotes.filter((n) => !visibleIds.has(n.id) && !n._deleted),
    [allNotes, visibleIds]
  );

  const targetSubcategoryId = defaultSubcategoryId ?? subcategories[0]?.id ?? null;

  // Primary freeform document note for the Word-style free sheet
  const primarySheetNote = useMemo(
    () => notes.find((n) => n.blockKind === 'freeform') ?? notes[0] ?? null,
    [notes]
  );

  const initialSheetMarkdown = useMemo(() => {
    if (primarySheetNote && notes.length <= 1) {
      return primarySheetNote.content;
    }
    if (notes.length > 1) {
      return notes.map((n) => n.content).join('\n\n');
    }
    return '';
  }, [primarySheetNote, notes]);

  const setPostItColor = (noteId: string, color: PostItColorId) => {
    setPostItColors((prev) => {
      const next = { ...prev, [noteId]: color };
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(POSTIT_COLORS_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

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

  const handleSheetChange = (nextMarkdown: string) => {
    if (sheetSaveTimerRef.current) clearTimeout(sheetSaveTimerRef.current);
    sheetSaveTimerRef.current = setTimeout(async () => {
      if (!nextMarkdown.trim()) return;
      if (primarySheetNote) {
        if (nextMarkdown === primarySheetNote.content) return;
        await onUpdateBlock(primarySheetNote.id, {
          content: nextMarkdown,
          blockKind: 'freeform',
        });
      } else if (targetSubcategoryId) {
        await onCreateBlock({
          subcategoryId: targetSubcategoryId,
          content: nextMarkdown,
          comment: '',
          blockKind: 'freeform',
        });
      }
      setSheetSavedFeedback('Documento guardado automáticamente');
      setTimeout(() => setSheetSavedFeedback(null), 2000);
    }, 900);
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
      className="mx-auto w-full max-w-4xl space-y-4 pb-12"
    >
      {/* Document Header & Mode Switcher (Word Sheet vs Notion Post-it Blocks) */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-600" />
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {workspaceMode === 'sheet'
              ? 'Modo Hoja Libre (estilo Word) · Escribe y da formato libremente con guardado automático.'
              : `Modo Bloques / Post-it (estilo Notion) · ${compositeDoc.blocks.length} bloque(s) independientes organizables.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Primary Word vs Notion mode toggle */}
          <div
            role="group"
            aria-label="Modo de edición de documento"
            className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => setWorkspaceMode('sheet')}
              aria-pressed={workspaceMode === 'sheet'}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                workspaceMode === 'sheet'
                  ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-800 dark:text-emerald-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Hoja libre (Word)
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('blocks')}
              aria-pressed={workspaceMode === 'blocks'}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                workspaceMode === 'blocks'
                  ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-800 dark:text-emerald-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <StickyNote className="h-3.5 w-3.5" />
              Bloques / Post-it (Notion)
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar .md
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir / PDF
          </button>
        </div>
      </header>

      {(exportFeedback || sheetSavedFeedback) && (
        <div
          role="status"
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
        >
          <Check className="h-3.5 w-3.5" />
          {exportFeedback || sheetSavedFeedback}
        </div>
      )}

      {/* ==================== MODE 1: WORD-STYLE FREE SHEET ==================== */}
      {workspaceMode === 'sheet' && (
        <section aria-label="Hoja de documento libre estilo Word" className="space-y-3">
          {!targetSubcategoryId && notes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white/70 p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
              Crea o selecciona una subcategoría en la barra lateral para comenzar a escribir en tu hoja libre.
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-950">
                  Cargando hoja de documento...
                </div>
              }
            >
              <LazyRichBlockEditor
                key={`${primarySheetNote?.id ?? targetSubcategoryId ?? 'sheet'}-${notes.length}`}
                variant="sheet"
                initialMarkdown={initialSheetMarkdown}
                onChangeMarkdown={handleSheetChange}
              />
            </Suspense>
          )}
        </section>
      )}

      {/* ==================== MODE 2: NOTION-STYLE BLOCKS & POST-ITS ==================== */}
      {workspaceMode === 'blocks' && (
        <section aria-label="Tablero de bloques y post-it estilo Notion" className="space-y-4">
          {/* Sub-toolbar for Blocks / Post-its */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white p-0.5 text-xs dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setBlocksLayout('postit')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                  blocksLayout === 'postit'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                Tablero Post-it
              </button>
              <button
                type="button"
                onClick={() => setBlocksLayout('stack')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                  blocksLayout === 'stack'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <List className="h-3 w-3" />
                Bloques verticales
              </button>
            </div>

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
          </div>

          {showInsertPicker && targetSubcategoryId && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>Insertar nota existente en este tablero</span>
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

          {compositeDoc.blocks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Aún no hay bloques o post-its en esta vista.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Crea tu primer post-it o bloque estructurado abajo.
              </p>
            </div>
          ) : (
            <div
              className={
                blocksLayout === 'postit'
                  ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'
                  : 'space-y-3'
              }
            >
              {compositeDoc.blocks.map((block, idx) => {
                const isFreeform = block.blockKind === 'freeform';
                const draft = getDraft(block);
                const originalNote = noteById.get(block.noteId);
                const isRichOpen = activeRichBlockId === block.noteId;
                const colorId: PostItColorId =
                  postItColors[block.noteId] ?? (isFreeform ? 'neutral' : 'yellow');
                const style = POSTIT_STYLES[colorId];

                return (
                  <section
                    key={block.noteId}
                    aria-label={isFreeform ? 'Bloque de contenido libre' : 'Bloque de nota estructurada'}
                    className={`flex flex-col rounded-xl border shadow-xs transition ${style.card}`}
                  >
                    {/* Card top bar: color dots + reorder + rich toggle + delete */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-black/5 px-3 py-1.5 text-[11px] dark:border-white/10">
                      <div className="flex items-center gap-1">
                        {(Object.keys(POSTIT_STYLES) as PostItColorId[]).map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            title={`Color: ${POSTIT_STYLES[cid].label}`}
                            aria-label={`Color ${POSTIT_STYLES[cid].label}`}
                            onClick={() => setPostItColor(block.noteId, cid)}
                            className={`h-3 w-3 rounded-full border ${POSTIT_STYLES[cid].dot} ${
                              colorId === cid
                                ? 'ring-2 ring-emerald-600 ring-offset-1 dark:ring-offset-slate-900'
                                : 'border-black/15 opacity-75 hover:opacity-100'
                            }`}
                          />
                        ))}
                        <span className="ml-1 text-[10px] text-slate-500 dark:text-slate-400">
                          {subcategoryNameById.get(block.subcategoryId) ?? ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5">
                        {savedBlockId === block.noteId && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setActiveRichBlockId((curr) =>
                              curr === block.noteId ? null : block.noteId
                            )
                          }
                          title="Abrir formateador enriquecido"
                          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
                        >
                          <Sparkles className="h-3 w-3" />
                          {isRichOpen ? 'Simple' : 'Formato'}
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleMove(idx, idx - 1)}
                          aria-label="Subir bloque"
                          className="rounded p-1 text-slate-500 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === compositeDoc.blocks.length - 1}
                          onClick={() => void handleMove(idx, idx + 1)}
                          aria-label="Bajar bloque"
                          className="rounded p-1 text-slate-500 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        {originalNote && (
                          <button
                            type="button"
                            onClick={() => onDeleteBlock(originalNote)}
                            aria-label="Enviar bloque a papelera"
                            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Card body */}
                    <div className="flex-1 space-y-2 p-3">
                      {isRichOpen ? (
                        <Suspense
                          fallback={
                            <div className="p-2 text-xs text-slate-400">Cargando formateador...</div>
                          }
                        >
                          <LazyRichBlockEditor
                            variant="block"
                            initialMarkdown={draft.content}
                            onChangeMarkdown={(nextMd: string) => {
                              setDrafts((prev) => ({
                                ...prev,
                                [block.noteId]: { ...draft, content: nextMd },
                              }));
                              void commitBlock(block, nextMd, draft.comment);
                            }}
                          />
                        </Suspense>
                      ) : (
                        <textarea
                          value={draft.content}
                          aria-label={`Contenido del bloque ${idx + 1}`}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [block.noteId]: { ...draft, content: e.target.value },
                            }))
                          }
                          onBlur={() => void commitBlock(block)}
                          rows={Math.max(3, Math.min(12, draft.content.split('\n').length + 1))}
                          className="w-full resize-y bg-transparent text-sm leading-relaxed text-slate-900 focus:outline-none dark:text-slate-100"
                        />
                      )}

                      <input
                        type="text"
                        value={draft.comment}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [block.noteId]: { ...draft, comment: e.target.value },
                          }))
                        }
                        onBlur={() => void commitBlock(block)}
                        placeholder="Comentario opcional (en segundo plano)..."
                        className="w-full rounded border border-transparent bg-black/5 px-2 py-1 text-xs text-slate-600 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:bg-white/5 dark:text-slate-300 dark:focus:bg-slate-950"
                      />
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* Add new Post-it / Block */}
          {targetSubcategoryId && (
            <form
              onSubmit={(e) => void handleAddFreeformBlock(e)}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span className="inline-flex items-center gap-1.5">
                  <FilePlus2 className="h-3.5 w-3.5 text-emerald-600" />
                  Nuevo Post-it / Bloque
                </span>
                <div className="flex items-center gap-1">
                  {(Object.keys(POSTIT_STYLES) as PostItColorId[]).map((cid) => (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => setNewPostItColor(cid)}
                      className={`h-3.5 w-3.5 rounded-full border ${POSTIT_STYLES[cid].dot} ${
                        newPostItColor === cid ? 'ring-2 ring-emerald-600' : 'border-black/15'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <textarea
                value={newFreeformText}
                onChange={(e) => setNewFreeformText(e.target.value)}
                rows={3}
                placeholder="Escribe una idea, lista, checklist o párrafo en Markdown..."
                className="w-full rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={!newFreeformText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Añadir Post-it / Bloque
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </article>
  );
};
