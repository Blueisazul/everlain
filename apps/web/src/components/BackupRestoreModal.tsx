import React, { useMemo, useState } from 'react';
import { AlertTriangle, Database, Download, HardDrive, Upload, X } from 'lucide-react';
import {
  parseBackupBundle,
  previewBackupRestore,
  type BackupRestoreMode,
  type Category,
  type DeviceMode,
  type EverlainBackup,
  type Note,
  type Subcategory,
} from '@everlain/core';

interface BackupRestoreModalProps {
  deviceMode: DeviceMode;
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
  trashCount: number;
  lastSyncedAt: string | null;
  syncLabel: string;
  onExportBackup: () => void;
  onRestoreBackup: (
    backup: EverlainBackup,
    options: { mode: BackupRestoreMode; confirmReplace: boolean }
  ) => Promise<void>;
  onClose: () => void;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  deviceMode,
  categories,
  subcategories,
  notes,
  trashCount,
  lastSyncedAt,
  syncLabel,
  onExportBackup,
  onRestoreBackup,
  onClose,
}) => {
  const [rawJson, setRawJson] = useState('');
  const [mode, setMode] = useState<BackupRestoreMode>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const parsed = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parseBackupBundle(rawJson);
  }, [rawJson]);

  const preview = useMemo(() => {
    if (!parsed?.backup) return null;
    return previewBackupRestore(
      parsed.backup,
      { categories, subcategories, notes },
      mode
    );
  }, [parsed, categories, subcategories, notes, mode]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError(null);
    setRawJson(await file.text());
  };

  const handleApplyRestore = async () => {
    if (!parsed?.backup || !preview?.canProceed) return;
    setRestoreError(null);
    setBusy(true);
    try {
      await onRestoreBackup(parsed.backup, { mode, confirmReplace });
      onClose();
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Error al restaurar respaldo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Almacenamiento, respaldos y restauración"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Almacenamiento, copias de seguridad y restauración (UX-05 / UX-01.2)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración de almacenamiento"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {/* UX-05 Live Status */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] text-slate-500">Almacenamiento</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {deviceMode === 'personal' ? 'IndexedDB local' : 'RAM efímera'}
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] text-slate-500">Sincronización</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">{syncLabel}</div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] text-slate-500">Estructura activa</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {categories.length} cat · {subcategories.length} sub · {notes.length} notas
              </div>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] text-slate-500">Última sync / Papelera</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : 'Sin sync'} · {trashCount} pap.
              </div>
            </div>
          </div>

          {/* UX-05 Plain-language explanation */}
          <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50/70 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <Database className="h-3.5 w-3.5 text-emerald-600" />
              Cómo funciona el almacenamiento en Everlain
            </div>
            <p>
              <strong>Uso sin cuenta:</strong> no necesitas cuenta para usar Everlain. En modo personal tus categorías, subcategorías y notas se guardan localmente en IndexedDB de este navegador o en WebView2 (escritorio).
            </p>
            <p>
              <strong>Navegadores independientes:</strong> cada navegador o perfil tiene su propia base de datos local aislada. Para compartir notas entre dispositivos, usa tu servidor propio Everlain API + CouchDB o exporta/restaura un respaldo estructural JSON completo.
            </p>
          </div>

          {/* Complete structural export */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div>
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                Exportación estructural completa (everlain-backup v2)
              </div>
              <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                Incluye manifiesto, categorías, subcategorías, notas, identificadores, relaciones, orden y metadatos.
              </div>
            </div>
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar respaldo completo
            </button>
          </div>

          {/* Controlled structural import */}
          <div className="space-y-3 rounded-md border border-slate-200 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Restaurar o combinar desde respaldo JSON (v1 / v2)
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                Seleccionar archivo .json
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => void handleFileChange(e)}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  { id: 'merge', title: 'Combinar', desc: 'Añade nuevos sin sobrescribir existentes' },
                  { id: 'restore_empty', title: 'Instalación vacía', desc: 'Reconstrucción exacta en base sin notas' },
                  { id: 'controlled_replace', title: 'Reemplazo controlado', desc: 'Sustituye todo con confirmación explícita' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMode(opt.id);
                    setConfirmReplace(false);
                  }}
                  className={`rounded border p-2 text-left ${
                    mode === opt.id
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-semibold">{opt.title}</div>
                  <div className="text-[10px] opacity-80">{opt.desc}</div>
                </button>
              ))}
            </div>

            {parsed && parsed.errors.length > 0 && (
              <div role="alert" className="rounded bg-rose-50 px-3 py-2 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                {parsed.errors.join(' ')}
              </div>
            )}

            {parsed?.backup && preview && (
              <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Vista previa del respaldo (v{parsed.sourceVersion} → manifiesto v2)
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div>Categorías: +{preview.categoriesToAdd} nuevas ({preview.categoriesExisting} ya existen)</div>
                  <div>Subcategorías: +{preview.subcategoriesToAdd} nuevas ({preview.subcategoriesExisting} ya existen)</div>
                  <div>Notas: +{preview.notesToAdd} nuevas ({preview.notesExisting} ya existen)</div>
                </div>

                {preview.blockingReason && (
                  <p role="alert" className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {preview.blockingReason}
                  </p>
                )}

                {preview.warnings.map((w, i) => (
                  <p key={i} className="text-amber-700 dark:text-amber-300">
                    {w}
                  </p>
                ))}

                {mode === 'controlled_replace' && (
                  <label className="mt-1 flex items-center gap-2 font-medium text-rose-700 dark:text-rose-300">
                    <input
                      type="checkbox"
                      checked={confirmReplace}
                      onChange={(e) => setConfirmReplace(e.target.checked)}
                    />
                    Confirmo explícitamente reemplazar los datos locales actuales por este respaldo.
                  </label>
                )}
              </div>
            )}

            {restoreError && (
              <p role="alert" className="rounded bg-rose-50 px-3 py-2 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                {restoreError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={
                  busy ||
                  !parsed?.backup ||
                  !preview?.canProceed ||
                  (mode === 'controlled_replace' && !confirmReplace)
                }
                onClick={() => void handleApplyRestore()}
                className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                {busy ? 'Restaurando...' : 'Aplicar restauración'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
