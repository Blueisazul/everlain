import React, { useMemo, useState } from 'react';
import { AlertTriangle, Database, Upload, X } from 'lucide-react';
import {
  parseBackupBundle,
  parseImportInput,
  previewBackupRestore,
  type BackupRestoreMode,
  type Category,
  type EverlainBackup,
  type ImportFormat,
  type Note,
  type Subcategory,
} from '@everlain/core';

interface ImporterModalProps {
  categories: Category[];
  subcategories: Subcategory[];
  existingNotes: Note[];
  initialCategoryId: string | null;
  initialSubcategoryId: string | null;
  onImport: (
    subcategoryId: string,
    items: Array<{ content: string; comment: string }>
  ) => Promise<void>;
  onRestoreBackup?: (
    backup: EverlainBackup,
    options: { mode: BackupRestoreMode; confirmReplace: boolean }
  ) => Promise<void>;
  onClose: () => void;
}

export const ImporterModal: React.FC<ImporterModalProps> = ({
  categories,
  subcategories,
  existingNotes,
  initialCategoryId,
  initialSubcategoryId,
  onImport,
  onRestoreBackup,
  onClose,
}) => {
  const defaultCatId = initialCategoryId ?? categories[0]?.id ?? '';
  const defaultSubId =
    initialSubcategoryId ??
    subcategories.find((s) => s.categoryId === defaultCatId)?.id ??
    '';

  const [categoryId, setCategoryId] = useState(defaultCatId);
  const [subcategoryId, setSubcategoryId] = useState(defaultSubId);
  const [format, setFormat] = useState<ImportFormat>('delimited');
  const [delimiter, setDelimiter] = useState('|');
  const [escapeChar, setEscapeChar] = useState('\\');
  const [skipEmpty, setSkipEmpty] = useState(true);
  const [detectDuplicates, setDetectDuplicates] = useState(true);
  const [rawText, setRawText] = useState('');
  const [backupMode, setBackupMode] = useState<BackupRestoreMode>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Detect automatically when pasted/uploaded JSON is a structural Everlain backup (v1/v2)
  const detectedBackup = useMemo(() => {
    const cleaned = rawText.replace(/^\uFEFF/, '').trim();
    if (!cleaned.startsWith('{')) return null;
    try {
      const obj = JSON.parse(cleaned) as { format?: unknown };
      if (obj && obj.format === 'everlain-backup') {
        return parseBackupBundle(cleaned);
      }
    } catch {
      return null;
    }
    return null;
  }, [rawText]);

  const backupPreview = useMemo(() => {
    if (!detectedBackup?.backup) return null;
    return previewBackupRestore(
      detectedBackup.backup,
      { categories, subcategories, notes: existingNotes },
      backupMode
    );
  }, [detectedBackup, categories, subcategories, existingNotes, backupMode]);

  const availableSubs = useMemo(
    () => subcategories.filter((s) => s.categoryId === categoryId),
    [subcategories, categoryId]
  );

  const existingContents = useMemo(
    () =>
      existingNotes
        .filter((n) => n.subcategoryId === subcategoryId)
        .map((n) => n.content),
    [existingNotes, subcategoryId]
  );

  const preview = useMemo(
    () =>
      parseImportInput(
        rawText,
        { format, delimiter, escapeChar, skipEmpty, detectDuplicates },
        existingContents
      ),
    [rawText, format, delimiter, escapeChar, skipEmpty, detectDuplicates, existingContents]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.json')) setFormat('json');
    else if (lower.endsWith('.csv')) setFormat('csv');
    else if (lower.endsWith('.txt')) setFormat('txt');
  };

  const handleImport = async () => {
    setImportError(null);
    if (detectedBackup?.backup && onRestoreBackup) {
      if (!backupPreview?.canProceed) return;
      setImporting(true);
      try {
        await onRestoreBackup(detectedBackup.backup, { mode: backupMode, confirmReplace });
        onClose();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Error al restaurar respaldo JSON.');
      } finally {
        setImporting(false);
      }
      return;
    }

    if (!subcategoryId || preview.items.length === 0) return;
    setImporting(true);
    try {
      await onImport(
        subcategoryId,
        preview.items.map((i) => ({ content: i.content, comment: i.comment }))
      );
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Error al importar notas.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Importación masiva de notas"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Importación masiva configurable
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar importador"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Categoría destino
              <select
                value={categoryId}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategoryId(nextCat);
                  const first = subcategories.find((s) => s.categoryId === nextCat);
                  setSubcategoryId(first?.id ?? '');
                }}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Subcategoría destino
              <select
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {availableSubs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Formato
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as ImportFormat)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="delimited">Delimitado</option>
                <option value="lines">Por líneas</option>
                <option value="txt">TXT</option>
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Delimitador
              <input
                type="text"
                value={delimiter}
                disabled={format !== 'delimited' && format !== 'csv'}
                onChange={(e) => setDelimiter(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Carácter escape
              <input
                type="text"
                value={escapeChar}
                disabled={format !== 'delimited'}
                onChange={(e) => setEscapeChar(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <label className="flex cursor-pointer flex-col justify-end text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                Cargar archivo
              </span>
              <input
                type="file"
                accept=".txt,.csv,.json"
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={skipEmpty}
                onChange={(e) => setSkipEmpty(e.target.checked)}
              />
              Omitir elementos vacíos
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={detectDuplicates}
                onChange={(e) => setDetectDuplicates(e.target.checked)}
              />
              Detectar duplicados (nunca elimina automáticamente)
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Contenido a importar
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Ej: rizaga | miyoshi | marset | alina.01 blue | red"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>

          {detectedBackup && onRestoreBackup && (
            <div className="space-y-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                <Database className="h-3.5 w-3.5" />
                Respaldo estructural Everlain detectado (v{detectedBackup.sourceVersion ?? '?'} → v2)
              </div>
              {detectedBackup.errors.length > 0 ? (
                <div role="alert" className="rounded bg-rose-50 px-2.5 py-1.5 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  {detectedBackup.errors.join(' ')}
                </div>
              ) : backupPreview ? (
                <>
                  <p className="text-[11px] text-emerald-900/90 dark:text-emerald-200/90">
                    Se conservarán las categorías, subcategorías, notas, comentarios, espacios y relaciones originales:
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-medium">
                    <div>Categorías: +{backupPreview.categoriesToAdd} ({backupPreview.categoriesExisting} existentes)</div>
                    <div>Subcategorías: +{backupPreview.subcategoriesToAdd} ({backupPreview.subcategoriesExisting} existentes)</div>
                    <div>Notas: +{backupPreview.notesToAdd} ({backupPreview.notesExisting} existentes)</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'merge', label: 'Combinar (recomendado)' },
                        { id: 'restore_empty', label: 'Instalación vacía' },
                        { id: 'controlled_replace', label: 'Reemplazo controlado' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setBackupMode(opt.id);
                          setConfirmReplace(false);
                        }}
                        className={`rounded border px-2 py-1 text-[11px] font-medium ${
                          backupMode === opt.id
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {backupPreview.blockingReason && (
                    <p role="alert" className="text-rose-600 dark:text-rose-400">
                      {backupPreview.blockingReason}
                    </p>
                  )}
                  {backupMode === 'controlled_replace' && (
                    <label className="flex items-center gap-2 font-medium text-rose-700 dark:text-rose-300">
                      <input
                        type="checkbox"
                        checked={confirmReplace}
                        onChange={(e) => setConfirmReplace(e.target.checked)}
                      />
                      Confirmo reemplazar los datos locales actuales por este respaldo.
                    </label>
                  )}
                </>
              ) : null}
            </div>
          )}

          {importError && (
            <div role="alert" className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {importError}
            </div>
          )}

          {!detectedBackup && preview.errors.length > 0 && (
            <div role="alert" className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {preview.errors.join(' ')}
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Vista previa ({preview.items.length} notas)
              </span>
              <div className="flex items-center gap-3 text-slate-500">
                {preview.skippedEmptyCount > 0 && (
                  <span>Vacíos omitidos: {preview.skippedEmptyCount}</span>
                )}
                {preview.duplicateCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Duplicados detectados: {preview.duplicateCount}
                  </span>
                )}
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
              {preview.items.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  Escribe o carga contenido para ver la vista previa.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {preview.items.map((item) => {
                    const dup = item.isDuplicateInBatch || item.isDuplicateOfExisting;
                    return (
                      <span
                        key={item.index}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${
                          dup
                            ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200'
                            : 'border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                        }`}
                      >
                        <span className="font-mono">{item.content}</span>
                        {item.comment && (
                          <span className="text-slate-400">({item.comment})</span>
                        )}
                        {dup && <span className="text-[10px] font-semibold">[dup]</span>}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={
              importing ||
              (detectedBackup && onRestoreBackup
                ? !detectedBackup.backup ||
                  !backupPreview?.canProceed ||
                  (backupMode === 'controlled_replace' && !confirmReplace)
                : !subcategoryId || preview.items.length === 0 || preview.errors.length > 0)
            }
            onClick={() => void handleImport()}
            className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {importing
              ? 'Importando...'
              : detectedBackup?.backup && onRestoreBackup
                ? `Restaurar respaldo (${detectedBackup.backup.categories.length} cat · ${detectedBackup.backup.notes.length} notas)`
                : `Importar ${preview.items.length} notas`}
          </button>
        </div>
      </div>
    </div>
  );
};
