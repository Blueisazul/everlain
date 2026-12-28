import React, { useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Download,
  GitBranch,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from 'lucide-react';
import {
  FetchGitHubApiAdapter,
  GitHubAuthError,
  GitHubEncryptedSyncClient,
  type BackupRestoreMode,
  type Category,
  type EverlainBackup,
  type GitHubNoteConflict,
  type GitHubSyncState,
  type Note,
  type Subcategory,
} from '@everlain/core';

export interface GitHubSyncSessionState {
  enabled: boolean;
  repoSlug: string;
  branch: string;
  /** Strictly kept in React RAM (never written to localStorage or IndexedDB). */
  token: string;
  /** Strictly kept in React RAM (never written to localStorage or IndexedDB). */
  passphrase: string;
  syncState: GitHubSyncState;
  headSha: string | null;
  lastResult: string | null;
}

export const INITIAL_GITHUB_SYNC_SESSION: GitHubSyncSessionState = {
  enabled: false,
  repoSlug: '',
  branch: 'main',
  token: '',
  passphrase: '',
  syncState: 'disabled',
  headSha: null,
  lastResult: null,
};

interface GitHubSyncPanelProps {
  isOnline: boolean;
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
  session?: GitHubSyncSessionState;
  onChangeSession?: (
    updater: (prev: GitHubSyncSessionState) => GitHubSyncSessionState
  ) => void;
  onExportBackup: () => void;
  onRestoreBackup: (
    backup: EverlainBackup,
    options: { mode: BackupRestoreMode; confirmReplace: boolean }
  ) => Promise<void>;
}

const STATE_LABELS: Record<GitHubSyncState, { label: string; tone: string }> = {
  disabled: { label: 'Desactivada', tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  disconnected: { label: 'No conectada', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
  connected: { label: 'Conectada', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  syncing: { label: 'Sincronizando...', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200' },
  offline: { label: 'Sin conexión', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
  conflict: { label: 'Conflicto pendiente', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
  auth_error: { label: 'Error de autorización', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200' },
};

function parseRepoSlug(slug: string): { owner: string; repo: string } | null {
  const parts = slug.trim().split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  return { owner: parts[0], repo: parts[1] };
}

/**
 * Optional encrypted GitHub remote sync & backup panel (ADR-008).
 * Security guarantees:
 * - Token & AES-256-GCM encryption passphrase live STRICTLY in component RAM (never in localStorage or IndexedDB).
 * - Never performs a destructive overwrite on first connect; previews remote snapshot before merge.
 */
export const GitHubSyncPanel: React.FC<GitHubSyncPanelProps> = ({
  isOnline,
  categories,
  subcategories,
  notes,
  session: controlledSession,
  onChangeSession,
  onExportBackup,
  onRestoreBackup,
}) => {
  const [internalSession, setInternalSession] = useState<GitHubSyncSessionState>(
    INITIAL_GITHUB_SYNC_SESSION
  );
  const session = controlledSession ?? internalSession;
  const updateSession = (updater: (prev: GitHubSyncSessionState) => GitHubSyncSessionState) => {
    if (onChangeSession) {
      onChangeSession(updater);
    } else {
      setInternalSession(updater);
    }
  };

  const { enabled, repoSlug, branch, token, passphrase, syncState, headSha, lastResult } = session;
  const setEnabled = (v: boolean) => updateSession((p) => ({ ...p, enabled: v }));
  const setRepoSlug = (v: string) => updateSession((p) => ({ ...p, repoSlug: v }));
  const setBranch = (v: string) => updateSession((p) => ({ ...p, branch: v }));
  const setToken = (v: string) => updateSession((p) => ({ ...p, token: v }));
  const setPassphrase = (v: string) => updateSession((p) => ({ ...p, passphrase: v }));
  const setSyncState = (v: GitHubSyncState) => updateSession((p) => ({ ...p, syncState: v }));
  const setHeadSha = (v: string | null) => updateSession((p) => ({ ...p, headSha: v }));
  const setLastResult = (v: string | null) => updateSession((p) => ({ ...p, lastResult: v }));

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<GitHubNoteConflict[]>([]);
  const [previewRemote, setPreviewRemote] = useState<{
    revision: number;
    backup: EverlainBackup;
    headCommitSha: string;
  } | null>(null);

  const effectiveState: GitHubSyncState = !enabled
    ? 'disabled'
    : !isOnline
      ? 'offline'
      : syncState;

  const buildClient = () => {
    const parsed = parseRepoSlug(repoSlug);
    if (!parsed) {
      throw new Error('Indica el repositorio privado con formato propietario/repositorio (ej. Blueisazul/everlain-private-data).');
    }
    if (!token.trim()) {
      throw new Error('Introduce tu token de autorización de GitHub (se mantiene solo en memoria RAM).');
    }
    if (passphrase.length < 8) {
      throw new Error('La clave de cifrado AES-256-GCM debe tener al menos 8 caracteres (independiente de tu token).');
    }
    const adapter = new FetchGitHubApiAdapter(token.trim());
    return new GitHubEncryptedSyncClient(
      adapter,
      { owner: parsed.owner, repo: parsed.repo, branch: branch.trim() || 'main' },
      'everlain-client'
    );
  };

  const handleConnectAndInspect = async () => {
    setErrorMsg(null);
    setConflicts([]);
    setPreviewRemote(null);
    setSyncState('syncing');
    try {
      const client = buildClient();
      const remote = await client.downloadSnapshot(passphrase);
      if (!remote) {
        const existingBranchHead = await client.getRemoteHeadSha();
        setHeadSha(existingBranchHead);
        setSyncState('connected');
        setLastResult(
          existingBranchHead
            ? 'Repositorio privado conectado (sin snapshot previo de Everlain). Listo para subir tu primer snapshot cifrado.'
            : 'Repositorio privado accesible (vacío). Listo para subir tu primer snapshot cifrado.'
        );
        return;
      }
      setHeadSha(remote.headCommitSha);
      setPreviewRemote({
        revision: remote.manifest.revision,
        backup: remote.backup,
        headCommitSha: remote.headCommitSha,
      });
      setSyncState('connected');
      setLastResult(
        `Conectado (revisión remota #${remote.manifest.revision}). Revisa la vista previa antes de combinar.`
      );
    } catch (err) {
      setSyncState(err instanceof GitHubAuthError ? 'auth_error' : 'disconnected');
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSyncPush = async () => {
    setErrorMsg(null);
    setSyncState('syncing');
    try {
      const client = buildClient();
      const result = await client.pushEncryptedSnapshot({
        dataset: { categories, subcategories, notes },
        passphrase,
        expectedHeadSha: headSha,
      });
      if (result.status === 'conflict') {
        setSyncState('conflict');
        setConflicts(result.conflicts ?? []);
        if (result.remoteBackup && result.headCommitSha) {
          setPreviewRemote({
            revision: result.revision,
            backup: result.remoteBackup,
            headCommitSha: result.headCommitSha,
          });
        }
        setLastResult(
          `Conflicto detectado con la revisión remota #${result.revision}. No se sobrescribió ningún dato.`
        );
        return;
      }
      setHeadSha(result.headCommitSha);
      setSyncState('connected');
      setLastResult(
        `Snapshot cifrado AES-256-GCM publicado en GitHub (revisión #${result.revision}).`
      );
    } catch (err) {
      setSyncState(err instanceof GitHubAuthError ? 'auth_error' : 'disconnected');
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleApplyRemoteMerge = async () => {
    if (!previewRemote) return;
    setErrorMsg(null);
    await onRestoreBackup(previewRemote.backup, { mode: 'merge', confirmReplace: false });
    setHeadSha(previewRemote.headCommitSha);
    setPreviewRemote(null);
    setConflicts([]);
    setLastResult(
      `Snapshot remoto #${previewRemote.revision} combinado localmente sin sobrescribir registros existentes.`
    );
  };

  const handleDisconnect = () => {
    setToken('');
    setPassphrase('');
    setHeadSha(null);
    setPreviewRemote(null);
    setConflicts([]);
    setErrorMsg(null);
    setLastResult('GitHub desconectado. Credenciales borradas de la memoria RAM.');
    setSyncState('disconnected');
  };

  const badge = STATE_LABELS[effectiveState];

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-emerald-600" />
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Sincronización opcional con GitHub (cifrado AES-256-GCM)
            </div>
            <div className="text-[11px] text-slate-500">
              Destino remoto opcional en un repositorio privado separado. Independiente de la cuenta Everlain API.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.tone}`}>
            {badge.label}
          </span>
          <button
            type="button"
            onClick={() => {
              const next = !enabled;
              setEnabled(next);
              setSyncState(next ? 'disconnected' : 'disabled');
              if (!next) handleDisconnect();
            }}
            className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {enabled ? 'Desactivar' : 'Activar'}
          </button>
        </div>
      </div>

      {enabled && (
        <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="rounded bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            <div className="flex items-start gap-1.5">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Seguridad de claves:</strong> Tu token de GitHub y tu clave de cifrado AES-256-GCM se mantienen <strong>solo en memoria RAM</strong> durante esta sesión (nunca en <code>localStorage</code> ni IndexedDB). Usa una clave de cifrado distinta a tu token y contraseña; si pierdes la clave de cifrado, los snapshots cifrados en GitHub no podrán recuperarse.
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px]">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Repositorio privado (propietario/repo)
              <input
                type="text"
                value={repoSlug}
                onChange={(e) => setRepoSlug(e.target.value)}
                placeholder="Blueisazul/everlain-private-data"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Rama
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <KeyRound className="h-3 w-3" />
                Token GitHub (permiso mínimo Contents en repo privado)
              </span>
              <input
                type="password"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="github_pat_... (solo RAM)"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3 w-3" />
                Clave de cifrado AES-256-GCM (mín. 8 caracteres)
              </span>
              <input
                type="password"
                autoComplete="off"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Clave exclusiva de cifrado de notas"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!isOnline || syncState === 'syncing'}
              onClick={() => void handleConnectAndInspect()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
            >
              {!isOnline ? <CloudOff className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
              Conectar y comprobar
            </button>
            <button
              type="button"
              disabled={!isOnline || syncState === 'syncing' || effectiveState === 'disconnected'}
              onClick={() => void handleSyncPush()}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
              Sincronizar ahora (subir cifrado)
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Unplug className="h-3.5 w-3.5" />
              Desconectar
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Respaldo local
            </button>
          </div>

          {lastResult && (
            <p role="status" className="rounded bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              {lastResult}
            </p>
          )}

          {errorMsg && (
            <p role="alert" className="rounded bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {errorMsg}
            </p>
          )}

          {previewRemote && (
            <div className="rounded border border-emerald-200 bg-emerald-50/60 p-3 text-[11px] dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                Vista previa del snapshot remoto (#{previewRemote.revision}) antes de combinar
              </div>
              <p className="mt-1 text-slate-700 dark:text-slate-300">
                Remoto: <strong>{previewRemote.backup.categories.length}</strong> categorías,{' '}
                <strong>{previewRemote.backup.subcategories.length}</strong> subcategorías,{' '}
                <strong>{previewRemote.backup.notes.length}</strong> notas. Local actual:{' '}
                <strong>{notes.length}</strong> notas.
              </p>
              <button
                type="button"
                onClick={() => void handleApplyRemoteMerge()}
                className="mt-2 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
              >
                Combinar sin sobrescribir notas locales
              </button>
            </div>
          )}

          {conflicts.length > 0 && (
            <div className="rounded border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                {conflicts.length} conflicto(s) concurrente(s) detectado(s)
              </div>
              <ul className="mt-1 list-disc pl-4">
                {conflicts.slice(0, 5).map((c) => (
                  <li key={c.noteId}>
                    Nota <code>{c.noteId.slice(0, 8)}</code> ({c.reason === 'delete_vs_edit' ? 'borrado vs edición' : 'edición concurrente'})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
