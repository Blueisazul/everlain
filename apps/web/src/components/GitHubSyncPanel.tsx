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
  LifeBuoy,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  FetchGitHubApiAdapter,
  generateRecoveryCode,
  GitHubAuthError,
  GitHubEncryptedSyncClient,
  type BackupRestoreMode,
  type Category,
  type DeviceMode,
  type EverlainBackup,
  type GitHubAccountRecoveryFile,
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
  token: string;
  passphrase: string;
  autoSync: boolean;
  syncState: GitHubSyncState;
  headSha: string | null;
  lastResult: string | null;
}

export const INITIAL_GITHUB_SYNC_SESSION: GitHubSyncSessionState = {
  enabled: true,
  userId: 'Santi',
  repoSlug: '',
  branch: 'main',
  token: '',
  passphrase: '',
  autoSync: true,
  syncState: 'disconnected',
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
  onChangeSession?: (updater: (prev: GitHubSyncSessionState) => GitHubSyncSessionState) => void;
  onExportBackup: () => void;
  onRestoreBackup: (
    backup: EverlainBackup,
    options: {
      mode: BackupRestoreMode;
      confirmReplace: boolean;
      preferNewerByTimestamp?: boolean;
      skipAutoSync?: boolean;
    }
  ) => Promise<void>;
}

const STATE_LABELS: Record<GitHubSyncState, { label: string; tone: string }> = {
  disabled: { label: 'Desconectada', tone: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  disconnected: { label: 'Sin iniciar sesión', tone: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  connected: { label: 'Conectada', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  syncing: { label: 'Sincronizando...', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200' },
  offline: { label: 'Sin conexión (offline)', tone: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' },
  conflict: { label: 'Conflicto detectado', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
  auth_error: { label: 'Error de autorización', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200' },
};

function parseRepoSlug(slug: string): { owner: string; repo: string } | null {
  const parts = slug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { owner: parts[0], repo: parts[1] };
}

export const GitHubSyncPanel: React.FC<GitHubSyncPanelProps> = ({
  isOnline,
  deviceMode = 'personal',
  categories,
  subcategories,
  notes,
  session,
  onChangeSession,
  onExportBackup,
  onRestoreBackup,
}) => {
  const [storedVault, setStoredVault] = useState<StoredEncryptedVault | null>(() =>
    readStoredEncryptedVault()
  );

  const [localSession, setLocalSession] = useState<GitHubSyncSessionState>(() => ({
    ...INITIAL_GITHUB_SYNC_SESSION,
    userId: storedVault?.userId || 'Santi',
    repoSlug: storedVault?.repoSlug || '',
    branch: storedVault?.branch || 'main',
  }));

  const currentSession = session ?? localSession;
  const updateSession = onChangeSession ?? setLocalSession;
  const { userId, repoSlug, branch, token, passphrase, autoSync, syncState, headSha, lastResult } =
    currentSession;

  const [setupMode, setSetupMode] = useState<'first_time' | 'portable'>('first_time');
  const [passwordHint, setPasswordHint] = useState('');
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState<string | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Dedicated portable code inputs (fixes bug where upper passphrase was empty)
  const [portableInput, setPortableInput] = useState('');
  const [portableUserId, setPortableUserId] = useState(userId || 'Santi');
  const [portablePassword, setPortablePassword] = useState('');

  // Password recovery flow
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryRepoSlug, setRecoveryRepoSlug] = useState(storedVault?.repoSlug || repoSlug || '');
  const [recoveryBranch, setRecoveryBranch] = useState(storedVault?.branch || branch || 'main');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [remoteRecoveryMeta, setRemoteRecoveryMeta] = useState<GitHubAccountRecoveryFile | null>(null);
  const [recoverySecretInput, setRecoverySecretInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [newHintInput, setNewHintInput] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<GitHubNoteConflict[]>([]);
  const [previewRemote, setPreviewRemote] = useState<{
    revision: number;
    backup: EverlainBackup;
    headCommitSha: string;
  } | null>(null);

  const effectiveState: GitHubSyncState = !isOnline ? 'offline' : syncState;

  const buildClient = (activeToken: string, activeSlug: string, activeBranch: string) => {
    const parsed = parseRepoSlug(activeSlug);
    if (!parsed) {
      throw new Error('Formato de repositorio inválido. Usa "usuario/repositorio" (ej. Blueisazul/everlain-private-data).');
    }
    if (!activeToken.trim()) {
      throw new Error('Introduce tu Token de GitHub (con permiso Contents en tu repositorio privado).');
    }
    const adapter = new FetchGitHubApiAdapter(activeToken.trim());
    return new GitHubEncryptedSyncClient(
      adapter,
      { owner: parsed.owner, repo: parsed.repo, branch: activeBranch.trim() || 'main' },
      'everlain-web'
    );
  };

  const connectAndSyncWithCredentials = async (creds: {
    userId: string;
    repoSlug: string;
    branch: string;
    token: string;
    passphrase: string;
    saveVault: boolean;
    setupRecovery?: boolean;
    hint?: string;
  }) => {
    setErrorMsg(null);
    setConflicts([]);
    setPreviewRemote(null);
    updateSession((p) => ({ ...p, syncState: 'syncing' }));

    try {
      if (creds.passphrase.length < 8) {
        throw new Error('Tu contraseña debe tener al menos 8 caracteres.');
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

      let activeHeadSha: string | null = remote?.headCommitSha ?? (await client.getRemoteHeadSha());

      // Save protected recovery file on first setup if none exists yet
      if (creds.setupRecovery) {
        const existingRecovery = await client.readAccountRecovery();
        if (!existingRecovery) {
          const code = generateRecoveryCode();
          const savedRec = await client.saveAccountRecovery({
            userId: creds.userId,
            passphrase: creds.passphrase,
            recoverySecret: code,
            passwordHint: creds.hint,
          });
          activeHeadSha = savedRec.commitSha;
          setGeneratedRecoveryCode(code);
        }
      }

      if (!remote) {
        updateSession((p) => ({
          ...p,
          enabled: true,
          userId: creds.userId,
          repoSlug: creds.repoSlug,
          branch: creds.branch,
          token: creds.token,
          passphrase: creds.passphrase,
          headSha: activeHeadSha,
          syncState: 'connected',
          lastResult:
            'Sesión iniciada y repositorio listo. Cada nota o categoría que crees se sincronizará automáticamente.',
        }));
        return;
      }

      // Automatically recover all remote categories, subcategories, and notes
      // applying newer timestamps and deduplicating empty local seed categories
      await onRestoreBackup(remote.backup, {
        mode: 'merge',
        confirmReplace: false,
        preferNewerByTimestamp: true,
        skipAutoSync: true,
      });
      updateSession((p) => ({
        ...p,
        enabled: true,
        userId: creds.userId,
        repoSlug: creds.repoSlug,
        branch: creds.branch,
        token: creds.token,
        passphrase: creds.passphrase,
        headSha: activeHeadSha,
        syncState: 'connected',
        lastResult: `Sesión iniciada como ${creds.userId} · Recuperados ${remote.backup.categories.filter((c) => !c._deleted).length} categorías y ${remote.backup.notes.filter((n) => !n._deleted).length} notas (rev #${remote.manifest.revision}).`,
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
      setErrorMsg(err instanceof Error ? err.message : 'Usuario o contraseña incorrectos.');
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
      setupRecovery: true,
      hint: passwordHint,
    });
  };

  const handleImportPortableCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!portableInput.trim()) {
      setErrorMsg('Pega tu código portátil cifrado (inicia con "everlain-vault-v1:").');
      return;
    }
    if (!portablePassword) {
      setErrorMsg('Introduce tu contraseña personal para descifrar el código portátil.');
      return;
    }
    try {
      const vault = decodePortableVaultCode(portableInput);
      const effectiveUser = portableUserId.trim() || vault.userId;
      const unlocked = await unlockEncryptedVault(vault, effectiveUser, portablePassword);
      if (deviceMode === 'personal') {
        saveStoredEncryptedVault(vault, deviceMode);
        setStoredVault(vault);
      }
      setPortableInput('');
      setPortablePassword('');
      await connectAndSyncWithCredentials({
        userId: unlocked.userId,
        repoSlug: unlocked.repoSlug,
        branch: unlocked.branch,
        token: unlocked.token,
        passphrase: portablePassword,
        saveVault: false,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo descifrar el código portátil.');
    }
  };

  const handleCheckRecoveryInRepo = async () => {
    setErrorMsg(null);
    setRecoveryBusy(true);
    try {
      const client = buildClient(recoveryToken || token, recoveryRepoSlug || repoSlug, recoveryBranch);
      const found = await client.readAccountRecovery();
      if (!found) {
        setErrorMsg(
          'No se encontró archivo de recuperación (metadata/account-recovery.json) en ese repositorio.'
        );
        setRemoteRecoveryMeta(null);
      } else {
        setRemoteRecoveryMeta(found.recovery);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleExecutePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRecoveryBusy(true);
    try {
      const activeToken = recoveryToken || token;
      const activeSlug = recoveryRepoSlug || repoSlug;
      const client = buildClient(activeToken, activeSlug, recoveryBranch);
      const result = await client.recoverAndResetPassword({
        recoverySecret: recoverySecretInput,
        newPassphrase: newPasswordInput,
        newPasswordHint: newHintInput || undefined,
      });

      if (deviceMode === 'personal') {
        const nextVault = await createEncryptedVault(
          {
            userId: result.userId,
            repoSlug: activeSlug,
            branch: recoveryBranch,
            token: activeToken,
          },
          newPasswordInput
        );
        saveStoredEncryptedVault(nextVault, deviceMode);
        setStoredVault(nextVault);
      }

      if (result.backup) {
        await onRestoreBackup(result.backup, {
          mode: 'merge',
          confirmReplace: false,
          preferNewerByTimestamp: true,
          skipAutoSync: true,
        });
      }

      updateSession((p) => ({
        ...p,
        enabled: true,
        userId: result.userId,
        repoSlug: activeSlug,
        branch: recoveryBranch,
        token: activeToken,
        passphrase: newPasswordInput,
        headSha: result.commitSha,
        syncState: 'connected',
        lastResult: `Contraseña actualizada y datos re-cifrados en GitHub (rev #${result.revision}).`,
      }));
      setRecoveryOpen(false);
      setRecoverySecretInput('');
      setNewPasswordInput('');
      setRecoveryToken('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo completar la recuperación.');
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleGenerateNewRecoveryCode = async () => {
    setErrorMsg(null);
    updateSession((p) => ({ ...p, syncState: 'syncing' }));
    try {
      const client = buildClient(token, repoSlug, branch);
      const code = generateRecoveryCode();
      const saved = await client.saveAccountRecovery({
        userId,
        passphrase,
        recoverySecret: code,
        passwordHint: passwordHint || undefined,
      });
      setGeneratedRecoveryCode(code);
      updateSession((p) => ({
        ...p,
        headSha: saved.commitSha,
        syncState: 'connected',
        lastResult: 'Nuevo código de recuperación guardado cifrado en metadata/account-recovery.json.',
      }));
    } catch (err) {
      updateSession((p) => ({ ...p, syncState: 'connected' }));
      setErrorMsg(err instanceof Error ? err.message : String(err));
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
        lastResult: `Sincronizado con GitHub (rev #${result.revision} · ${categories.length} cat, ${notes.length} notas).`,
      }));
    } catch (err) {
      // NEVER close the session on transient network/API errors! Only 401/403 ends auth.
      updateSession((p) => ({
        ...p,
        syncState: err instanceof GitHubAuthError ? 'auth_error' : 'connected',
      }));
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnect = (forgetVault = false) => {
    if (forgetVault) {
      clearStoredEncryptedVault();
      setStoredVault(null);
    }
    setGeneratedRecoveryCode(null);
    updateSession((p) => ({
      ...p,
      token: '',
      passphrase: '',
      headSha: null,
      syncState: 'disconnected',
      lastResult: forgetVault
        ? 'Bóveda cifrada eliminada de este navegador y sesión cerrada.'
        : 'Sesión cerrada. Vuelve a entrar con tu usuario y contraseña cuando quieras.',
    }));
    setPreviewRemote(null);
    setConflicts([]);
    setErrorMsg(null);
  };

  const copyToClipboard = async (text: string, onSuccess: () => void) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      onSuccess();
    }
  };

  const handleDownloadKeyFile = () => {
    if (!storedVault) return;
    const code = encodePortableVaultCode(storedVault);
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `everlain-${(storedVault.userId || 'personal').toLowerCase()}.everlain-key`;
    a.click();
    URL.revokeObjectURL(url);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleLoadKeyFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = (await file.text()).trim();
      setPortableInput(text);
      setErrorMsg(null);
    } catch {
      setErrorMsg('No se pudo leer el archivo .everlain-key.');
    } finally {
      e.target.value = '';
    }
  };

  const badge = STATE_LABELS[effectiveState];
  // Keep user connected during conflict so they are NEVER kicked back to login screen!
  const isConnected =
    (effectiveState === 'connected' ||
      effectiveState === 'syncing' ||
      effectiveState === 'conflict') &&
    Boolean(token && passphrase);

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-emerald-600" />
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Cuenta personal y Repositorio Privado GitHub
            </div>
            <div className="text-[11px] text-slate-500">
              Almacenamiento cifrado AES-256-GCM en <code>{repoSlug || storedVault?.repoSlug || 'tu-usuario/tu-repo-privado'}</code>.
            </div>
          </div>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.tone}`}>
          {badge.label}
        </span>
      </div>

      {/* Show newly generated recovery code prominently so owner can save it */}
      {generatedRecoveryCode && (
        <div className="space-y-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/60">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4" />
            Guarda tu Código de Recuperación (única vez)
          </div>
          <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
            Se guardó una copia cifrada de recuperación en <code>metadata/account-recovery.json</code> en tu repositorio privado (sin contraseña en texto plano ni token). Si alguna vez olvidas tu contraseña, usa este código para restablecerla sin perder tus notas:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-white px-2.5 py-1.5 font-mono text-xs font-bold tracking-wider text-slate-900 dark:bg-slate-900 dark:text-emerald-300">
              {generatedRecoveryCode}
            </code>
            <button
              type="button"
              onClick={() =>
                void copyToClipboard(generatedRecoveryCode, () => {
                  setCopiedRecovery(true);
                  setTimeout(() => setCopiedRecovery(false), 2500);
                })
              }
              className="inline-flex items-center gap-1 rounded border border-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
            >
              {copiedRecovery ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedRecovery ? 'Copiado' : 'Copiar código'}
            </button>
          </div>
        </div>
      )}

      {isConnected ? (
        <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/70 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/40">
            <div>
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                Sesión activa: {userId} → {repoSlug}
              </div>
              <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                {autoSync
                  ? 'Sincronización automática activa: cada cambio se cifra y guarda en tu repositorio privado.'
                  : 'Sincronización manual activa.'}
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => updateSession((p) => ({ ...p, autoSync: e.target.checked }))}
                className="rounded border-emerald-400"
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
            <button
              type="button"
              disabled={!isOnline || syncState === 'syncing'}
              onClick={() =>
                void connectAndSyncWithCredentials({
                  userId,
                  repoSlug,
                  branch,
                  token,
                  passphrase,
                  saveVault: false,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Recargar desde GitHub
            </button>
            {storedVault && (
              <button
                type="button"
                onClick={handleDownloadKeyFile}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                title="Descarga un archivo cifrado (.everlain-key) de 1 KB para iniciar sesión en otro dispositivo sin copiar códigos largos"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Download className="h-3.5 w-3.5" />}
                {copiedCode ? 'Archivo .everlain-key descargado' : 'Descargar llave cifrada (.everlain-key)'}
              </button>
            )}
            <button
              type="button"
              disabled={!isOnline || syncState === 'syncing'}
              onClick={() => void handleGenerateNewRecoveryCode()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <LifeBuoy className="h-3.5 w-3.5" />
              Generar código de recuperación
            </button>
            <button
              type="button"
              onClick={() => handleDisconnect(false)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
            {storedVault && (
              <button
                type="button"
                onClick={() => handleDisconnect(true)}
                className="inline-flex items-center gap-1 rounded-md border border-rose-300 px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                Olvidar este equipo
              </button>
            )}
          </div>
        </div>
      ) : recoveryOpen ? (
        /* Protected password recovery using metadata/account-recovery.json from the private repo */
        <form
          onSubmit={(e) => void handleExecutePasswordReset(e)}
          className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <LifeBuoy className="h-4 w-4 text-emerald-600" />
              Recuperar acceso desde tu repositorio privado
            </div>
            <button
              type="button"
              onClick={() => {
                setRecoveryOpen(false);
                setErrorMsg(null);
              }}
              className="text-[11px] text-slate-500 underline"
            >
              Volver al inicio de sesión
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Everlain lee <code>metadata/account-recovery.json</code> directamente desde tu repositorio privado (sin correo ni servicios externos).
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Repositorio privado
              <input
                type="text"
                required
                value={recoveryRepoSlug}
                onChange={(e) => setRecoveryRepoSlug(e.target.value)}
                placeholder="Blueisazul/everlain-private-data"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Token GitHub
              <input
                type="password"
                required
                value={recoveryToken}
                onChange={(e) => setRecoveryToken(e.target.value)}
                placeholder="github_pat_..."
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={recoveryBusy || !isOnline}
            onClick={() => void handleCheckRecoveryInRepo()}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Consultar pista y archivo de recuperación en el repositorio
          </button>

          {remoteRecoveryMeta && (
            <div className="rounded-md border border-sky-200 bg-sky-50 p-2.5 text-[11px] text-sky-900 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
              <div>
                <strong>Usuario:</strong> {remoteRecoveryMeta.userId}
              </div>
              {remoteRecoveryMeta.passwordHint && (
                <div className="mt-1">
                  <strong>Tu pista de contraseña:</strong> {remoteRecoveryMeta.passwordHint}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Código de recuperación (EVRL-...)
              <input
                type="text"
                required
                value={recoverySecretInput}
                onChange={(e) => setRecoverySecretInput(e.target.value)}
                placeholder="EVRL-XXXX-XXXX-XXXX-XXXX"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Nueva contraseña (mín. 8 caracteres)
              <input
                type="password"
                required
                minLength={8}
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                placeholder="Nueva contraseña segura"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Nueva pista de contraseña (opcional)
            <input
              type="text"
              value={newHintInput}
              onChange={(e) => setNewHintInput(e.target.value)}
              placeholder="Ej. Mi frase recordatoria (no pongas la contraseña aquí)"
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <button
            type="submit"
            disabled={recoveryBusy || !isOnline}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            Restablecer contraseña y recuperar mis notas
          </button>
        </form>
      ) : storedVault ? (
        /* Fast returning login: ONLY User + Password */
        <form
          onSubmit={(e) => void handleUnlockVault(e)}
          className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
        >
          <div className="rounded bg-slate-50 p-2.5 text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
            Repositorio conectado en este equipo: <code>{storedVault.repoSlug}</code>. Inicia sesión solo con tu <strong>usuario y contraseña</strong>.
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> Usuario</span>
              <input
                type="text"
                required
                value={userId}
                onChange={(e) => updateSession((p) => ({ ...p, userId: e.target.value }))}
                placeholder={storedVault.userId}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Contraseña</span>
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
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!isOnline || syncState === 'syncing'}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              {!isOnline ? <CloudOff className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoveryRepoSlug(storedVault.repoSlug);
                setRecoveryBranch(storedVault.branch);
                setRecoveryOpen(true);
                setErrorMsg(null);
              }}
              className="text-[11px] font-medium text-emerald-700 underline dark:text-emerald-400"
            >
              ¿Olvidaste tu contraseña?
            </button>
            <button
              type="button"
              onClick={() => handleDisconnect(true)}
              className="text-[11px] text-slate-500 underline hover:text-rose-600"
            >
              Cambiar repositorio / olvidar equipo
            </button>
          </div>
        </form>
      ) : (
        /* First-time setup OR Portable code from another browser */
        <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSetupMode('first_time');
                setErrorMsg(null);
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                setupMode === 'first_time'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Conectar repositorio privado (1ª vez)
            </button>
            <button
              type="button"
              onClick={() => {
                setSetupMode('portable');
                setErrorMsg(null);
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                setupMode === 'portable'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Usar código portátil (otro navegador)
            </button>
          </div>

          {setupMode === 'first_time' ? (
            <form onSubmit={(e) => void handleFirstTimeConnect(e)} className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> Usuario</span>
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
                    <KeyRound className="h-3 w-3" /> Token GitHub (solo esta vez)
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
                    <Lock className="h-3 w-3" /> Contraseña personal (mín. 8)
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

              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Pista de contraseña (opcional — se guarda en tu repo privado, nunca pongas la contraseña real)
                <input
                  type="text"
                  value={passwordHint}
                  onChange={(e) => setPasswordHint(e.target.value)}
                  placeholder="Ej. Nombre de mi mascota + año"
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={!isOnline || syncState === 'syncing'}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  {!isOnline ? <CloudOff className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
                  Conectar e iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryOpen(true);
                    setErrorMsg(null);
                  }}
                  className="text-[11px] font-medium text-emerald-700 underline dark:text-emerald-400"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleImportPortableCode(e)} className="space-y-2.5">
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950">
                <div className="mb-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Opción rápida: selecciona tu archivo <code>.everlain-key</code> (o pega el código)
                </div>
                <input
                  type="file"
                  accept=".everlain-key,.txt"
                  onChange={(e) => void handleLoadKeyFile(e)}
                  className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-emerald-600 file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-white hover:file:bg-emerald-700 dark:text-slate-300"
                />
              </div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Código portátil cifrado (se rellena automáticamente al cargar .everlain-key)
                <input
                  type="text"
                  required
                  value={portableInput}
                  onChange={(e) => setPortableInput(e.target.value)}
                  placeholder="everlain-vault-v1:..."
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Usuario
                  <input
                    type="text"
                    required
                    value={portableUserId}
                    onChange={(e) => setPortableUserId(e.target.value)}
                    placeholder="Santi"
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Contraseña personal
                  <input
                    type="password"
                    required
                    value={portablePassword}
                    onChange={(e) => setPortablePassword(e.target.value)}
                    placeholder="La misma contraseña de tu otro navegador"
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={!isOnline || syncState === 'syncing'}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <Cloud className="h-3.5 w-3.5" />
                Desbloquear e iniciar sesión
              </button>
            </form>
          )}
        </div>
      )}

      {lastResult && (
        <p className="rounded bg-emerald-50 p-2 text-[11px] text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {lastResult}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="rounded bg-rose-50 p-2 text-[11px] text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {previewRemote && (
        <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/50">
          <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5" />
            Conflicto detectado (revisión remota #{previewRemote.revision})
          </div>
          {conflicts.length > 0 && (
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              {conflicts.length} nota(s) modificadas en paralelo. Ningún cambio fue sobrescrito silenciosamente.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                onExportBackup();
                await onRestoreBackup(previewRemote.backup, { mode: 'merge', confirmReplace: false });
                updateSession((p) => ({
                  ...p,
                  headSha: previewRemote.headCommitSha,
                  syncState: 'connected',
                  lastResult: `Snapshot remoto #${previewRemote.revision} fusionado correctamente.`,
                }));
                setPreviewRemote(null);
                setConflicts([]);
              }}
              className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
            >
              Fusionar cambios remotos (conservar ambas versiones)
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewRemote(null);
                setConflicts([]);
              }}
              className="rounded border border-slate-300 px-2.5 py-1 text-[11px] dark:border-slate-700"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
