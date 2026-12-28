import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  GitBranch,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Unplug,
  User,
} from 'lucide-react';
import {
  FetchGitHubApiAdapter,
  GitHubAuthError,
  GitHubEncryptedSyncClient,
  type BackupRestoreMode,
  type Category,
  type DeviceMode,
  type EverlainBackup,
  type GitHubNoteConflict,
  type GitHubSyncState,
  type Note,
  type Subcategory,
} from '@everlain/core';
import {
  clearStoredEncryptedVault,
  createEncryptedVault,
  decodePortableVaultCode,
  encodePortableVaultCode,
  readStoredEncryptedVault,
  saveStoredEncryptedVault,
  unlockEncryptedVault,
  type StoredEncryptedVault,
} from '../config/githubVault';

export interface GitHubSyncSessionState {
  enabled: boolean;
  userId: string;
  repoSlug: string;
  branch: string;
  /** Strictly kept in React RAM (never written in plaintext to localStorage or IndexedDB). */
  token: string;
  /** Strictly kept in React RAM (never written in plaintext to localStorage or IndexedDB). */
  passphrase: string;
  autoSync: boolean;
  syncState: GitHubSyncState;
  headSha: string | null;
  lastResult: string | null;
}

export const INITIAL_GITHUB_SYNC_SESSION: GitHubSyncSessionState = {
  enabled: false,
  userId: 'Santi',
  repoSlug: 'Blueisazul/everlain-private-data',
  branch: 'main',
  token: '',
  passphrase: '',
  autoSync: true,
  syncState: 'disabled',
  headSha: null,
  lastResult: null,
};

interface GitHubSyncPanelProps {
  isOnline: boolean;
  deviceMode?: DeviceMode;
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
  connected: { label: 'Conectada (Auto-Sync)', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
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
 * Personal Encrypted Cloud Sync with GitHub (ADR-008 + Encrypted Vault).
 * - Supports quick ID + Password unlock on personal devices using an AES-256-GCM encrypted local vault
 *   (the GitHub token is NEVER stored in plaintext in localStorage).
 * - Automatically downloads remote notes on connect and auto-syncs every edit when enabled.
 */
export const GitHubSyncPanel: React.FC<GitHubSyncPanelProps> = ({
  isOnline,
  deviceMode = 'personal',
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

  const {
    enabled,
    userId,
    repoSlug,
    branch,
    token,
    passphrase,
    autoSync,
    syncState,
    headSha,
    lastResult,
  } = session;

  const [storedVault, setStoredVault] = useState<StoredEncryptedVault | null>(() =>
    readStoredEncryptedVault()
  );
  const [portableInput, setPortableInput] = useState('');
  const [showPortableImport, setShowPortableImport] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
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

  const buildClient = (activeToken: string, activeSlug: string, activeBranch: string) => {
    const parsed = parseRepoSlug(activeSlug);
    if (!parsed) {
      throw new Error(
        'Indica el repositorio privado con formato propietario/repositorio (ej. Blueisazul/everlain-private-data).'
      );
    }
    if (!activeToken.trim()) {
      throw new Error('Introduce tu token de autorización de GitHub.');
    }
    const adapter = new FetchGitHubApiAdapter(activeToken.trim());
    return new GitHubEncryptedSyncClient(
      adapter,
      { owner: parsed.owner, repo: parsed.repo, branch: activeBranch.trim() || 'main' },
      `everlain-${userId.trim() || 'personal'}`
    );
  };

  const connectAndSyncWithCredentials = async (creds: {
    userId: string;
    repoSlug: string;
    branch: string;
    token: string;
    passphrase: string;
    saveVault: boolean;
  }) => {
    setErrorMsg(null);
    setConflicts([]);
    setPreviewRemote(null);
    updateSession((p) => ({ ...p, syncState: 'syncing' }));

    try {
      if (creds.passphrase.length < 8) {
        throw new Error('Tu contraseña / clave de cifrado debe tener al menos 8 caracteres.');
      }
      const client = buildClient(creds.token, creds.repoSlug, creds.branch);
      const remote = await client.downloadSnapshot(creds.passphrase);

      if (creds.saveVault && deviceMode === 'personal') {
        const vault = await createEncryptedVault(
          {
            userId: creds.userId,
            repoSlug: creds.repoSlug,
            branch: creds.branch,
            token: creds.token,
          },
          creds.passphrase
        );
        saveStoredEncryptedVault(vault, deviceMode);
        setStoredVault(vault);
      }

      if (!remote) {
        const existingBranchHead = await client.getRemoteHeadSha();
        updateSession((p) => ({
          ...p,
          userId: creds.userId,
          repoSlug: creds.repoSlug,
          branch: creds.branch,
          token: creds.token,
          passphrase: creds.passphrase,
          headSha: existingBranchHead,
          syncState: 'connected',
          lastResult:
            'Conectado a GitHub. Repositorio listo: pulsa «Sincronizar ahora» o crea una nota para guardar automáticamente.',
        }));
        return;
      }

      // Automatically merge remote notes so opening from another browser recovers all data immediately!
      await onRestoreBackup(remote.backup, { mode: 'merge', confirmReplace: false });
      updateSession((p) => ({
        ...p,
        userId: creds.userId,
        repoSlug: creds.repoSlug,
        branch: creds.branch,
        token: creds.token,
        passphrase: creds.passphrase,
        headSha: remote.headCommitSha,
        syncState: 'connected',
        lastResult: `Conectado como ${creds.userId} · Datos recuperados automáticamente (revisión #${remote.manifest.revision}: ${remote.backup.categories.length} cat, ${remote.backup.notes.length} notas). Sincronización automática activa.`,
      }));
    } catch (err) {
      updateSession((p) => ({
        ...p,
        syncState: err instanceof GitHubAuthError ? 'auth_error' : 'disconnected',
      }));
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storedVault) return;
    setErrorMsg(null);
    try {
      const unlocked = await unlockEncryptedVault(storedVault, userId, passphrase);
      await connectAndSyncWithCredentials({
        userId: unlocked.userId,
        repoSlug: unlocked.repoSlug,
        branch: unlocked.branch,
        token: unlocked.token,
        passphrase,
        saveVault: false,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ID o contraseña incorrectos.');
    }
  };

  const handleFirstTimeConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    await connectAndSyncWithCredentials({
      userId: userId.trim() || 'Santi',
      repoSlug,
      branch,
      token,
      passphrase,
      saveVault: deviceMode === 'personal',
    });
  };

  const handleImportPortableCode = async () => {
    setErrorMsg(null);
    try {
      const vault = decodePortableVaultCode(portableInput);
      const unlocked = await unlockEncryptedVault(vault, userId || vault.userId, passphrase);
      if (deviceMode === 'personal') {
        saveStoredEncryptedVault(vault, deviceMode);
        setStoredVault(vault);
      }
      setPortableInput('');
      setShowPortableImport(false);
      await connectAndSyncWithCredentials({
        userId: unlocked.userId,
        repoSlug: unlocked.repoSlug,
        branch: unlocked.branch,
        token: unlocked.token,
        passphrase,
        saveVault: false,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo descifrar el código portátil.');
    }
  };

  const handleSyncPush = async () => {
    setErrorMsg(null);
    updateSession((p) => ({ ...p, syncState: 'syncing' }));
    try {
      const client = buildClient(token, repoSlug, branch);
      const result = await client.pushEncryptedSnapshot({
        dataset: { categories, subcategories, notes },
        passphrase,
        expectedHeadSha: headSha,
      });
      if (result.status === 'conflict') {
        updateSession((p) => ({
          ...p,
          syncState: 'conflict',
          lastResult: `Conflicto detectado con la revisión remota #${result.revision}. No se sobrescribió ningún dato.`,
        }));
        setConflicts(result.conflicts ?? []);
        if (result.remoteBackup && result.headCommitSha) {
          setPreviewRemote({
            revision: result.revision,
            backup: result.remoteBackup,
            headCommitSha: result.headCommitSha,
          });
        }
        return;
      }
      updateSession((p) => ({
        ...p,
        headSha: result.headCommitSha,
        syncState: 'connected',
        lastResult: `Sincronizado con GitHub (revisión #${result.revision} · ${categories.length} cat, ${notes.length} notas).`,
      }));
    } catch (err) {
      updateSession((p) => ({
        ...p,
        syncState: err instanceof GitHubAuthError ? 'auth_error' : 'disconnected',
      }));
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnect = (forgetVault = false) => {
    if (forgetVault) {
      clearStoredEncryptedVault();
      setStoredVault(null);
    }
    updateSession((p) => ({
      ...p,
      token: '',
      passphrase: '',
      headSha: null,
      syncState: 'disconnected',
      lastResult: forgetVault
        ? 'Bóveda cifrada eliminada de este dispositivo y sesión cerrada.'
        : 'Sesión bloqueada en memoria RAM. Vuelve a entrar con tu ID y contraseña cuando quieras.',
    }));
    setPreviewRemote(null);
    setConflicts([]);
    setErrorMsg(null);
  };

  const handleCopyPortableCode = async () => {
    if (!storedVault || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    await navigator.clipboard.writeText(encodePortableVaultCode(storedVault));
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const badge = STATE_LABELS[effectiveState];
  const isConnected = effectiveState === 'connected' || effectiveState === 'syncing';

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-emerald-600" />
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Acceso Personal y Nube GitHub (cifrado AES-256-GCM)
            </div>
            <div className="text-[11px] text-slate-500">
              Guarda y recupera automáticamente tus categorías y notas desde <code>{repoSlug || 'tu repo privado'}</code>.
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
              updateSession((p) => ({
                ...p,
                enabled: next,
                syncState: next ? 'disconnected' : 'disabled',
              }));
              if (!next) handleDisconnect(false);
            }}
            className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {enabled ? 'Desactivar' : 'Activar'}
          </button>
        </div>
      </div>

      {enabled && (
        <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          {isConnected ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/70 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/40">
                <div>
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Sesión activa: {userId} → {repoSlug}
                  </div>
                  <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                    {autoSync
                      ? 'Sincronización automática activada: cada cambio se cifra y guarda en GitHub.'
                      : 'Sincronización manual activa.'}
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
                  <input
                    type="checkbox"
                    checked={autoSync}
                    onChange={(e) => updateSession((p) => ({ ...p, autoSync: e.target.checked }))}
                  />
                  Auto-Sync
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isOnline || syncState === 'syncing'}
                  onClick={() => void handleSyncPush()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
                  Sincronizar ahora
                </button>
                {storedVault && (
                  <button
                    type="button"
                    onClick={() => void handleCopyPortableCode()}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCode ? 'Código cifrado copiado' : 'Copiar código portátil (otros navegadores)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDisconnect(false)}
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
            </div>
          ) : storedVault ? (
            /* Fast ID + Password Unlock (no need to re-enter GitHub token on this device!) */
            <form onSubmit={(e) => void handleUnlockVault(e)} className="space-y-2.5">
              <div className="rounded bg-emerald-50 p-2.5 text-[11px] text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                <strong>Bóveda cifrada detectada para «{storedVault.userId}»</strong> ({storedVault.repoSlug}). Solo introduce tu ID y contraseña para reconectar y recuperar tus notas automáticamente.
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> ID de usuario</span>
                  <input
                    type="text"
                    required
                    value={userId}
                    onChange={(e) => updateSession((p) => ({ ...p, userId: e.target.value }))}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Contraseña personal</span>
                  <input
                    type="password"
                    required
                    value={passphrase}
                    onChange={(e) => updateSession((p) => ({ ...p, passphrase: e.target.value }))}
                    placeholder="Tu contraseña personal"
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={!isOnline || syncState === 'syncing'}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  {!isOnline ? <CloudOff className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
                  Iniciar sesión y sincronizar
                </button>
                <button
                  type="button"
                  onClick={() => handleDisconnect(true)}
                  className="text-[11px] text-slate-500 underline hover:text-rose-600"
                >
                  Cambiar token / olvidar bóveda en este equipo
                </button>
              </div>
            </form>
          ) : (
            /* First-time setup in this browser (or portable code import) */
            <form onSubmit={(e) => void handleFirstTimeConnect(e)} className="space-y-3">
              <div className="rounded bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <div className="flex items-start gap-1.5">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <strong>Primera configuración en este navegador:</strong> Introduce tu ID, tu contraseña personal y tu token GitHub una sola vez. Everlain guardará el token <strong>cifrado con AES-256-GCM</strong> en este equipo personal para que en futuras visitas solo necesites tu <strong>ID + contraseña</strong>.
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> ID personal</span>
                  <input
                    type="text"
                    required
                    value={userId}
                    onChange={(e) => updateSession((p) => ({ ...p, userId: e.target.value }))}
                    placeholder="Santi"
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Repositorio privado
                  <input
                    type="text"
                    required
                    value={repoSlug}
                    onChange={(e) => updateSession((p) => ({ ...p, repoSlug: e.target.value }))}
                    placeholder="Blueisazul/everlain-private-data"
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Rama
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => updateSession((p) => ({ ...p, branch: e.target.value }))}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="h-3 w-3" />
                    Token GitHub (solo primera vez)
                  </span>
                  <input
                    type="password"
                    autoComplete="off"
                    value={token}
                    onChange={(e) => updateSession((p) => ({ ...p, token: e.target.value }))}
                    placeholder="github_pat_..."
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>

                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    Contraseña personal (cifrado AES-256-GCM)
                  </span>
                  <input
                    type="password"
                    autoComplete="off"
                    value={passphrase}
                    onChange={(e) => updateSession((p) => ({ ...p, passphrase: e.target.value }))}
                    placeholder="Mínimo 8 caracteres"
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={!isOnline || syncState === 'syncing'}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  {!isOnline ? <CloudOff className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
                  Conectar, guardar bóveda cifrada y sincronizar
                </button>
                <button
                  type="button"
                  onClick={() => setShowPortableImport((v) => !v)}
                  className="text-[11px] font-medium text-emerald-700 underline dark:text-emerald-400"
                >
                  {showPortableImport ? 'Ocultar código portátil' : 'Usar código portátil desde otro dispositivo'}
                </button>
              </div>

              {showPortableImport && (
                <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950">
                  <input
                    type="text"
                    value={portableInput}
                    onChange={(e) => setPortableInput(e.target.value)}
                    placeholder="Pega aquí tu código everlain-vault-v1:..."
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void handleImportPortableCode()}
                    className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                  >
                    Desbloquear con mi ID + contraseña
                  </button>
                </div>
              )}
            </form>
          )}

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
                Vista previa del snapshot remoto (#{previewRemote.revision})
              </div>
              <p className="mt-1 text-slate-700 dark:text-slate-300">
                Remoto: <strong>{previewRemote.backup.categories.length}</strong> categorías,{' '}
                <strong>{previewRemote.backup.notes.length}</strong> notas.
              </p>
              <button
                type="button"
                onClick={async () => {
                  await onRestoreBackup(previewRemote.backup, { mode: 'merge', confirmReplace: false });
                  updateSession((p) => ({
                    ...p,
                    headSha: previewRemote.headCommitSha,
                    syncState: 'connected',
                    lastResult: `Snapshot #${previewRemote.revision} combinado localmente.`,
                  }));
                  setPreviewRemote(null);
                  setConflicts([]);
                }}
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
