import {
  FetchGitHubApiAdapter,
  GitHubAuthError,
  GitHubEncryptedSyncClient,
  type BackupRestoreMode,
  type EverlainBackup,
  type GitHubApiAdapter,
  type GitHubNoteConflict,
  type GitHubRepoTarget,
  type GitHubSyncDataset,
  type GitHubSyncState,
} from '@everlain/core';

export interface GitHubSyncManagerConfig {
  exportDataset: () => Promise<GitHubSyncDataset>;
  applyRemoteBackup: (
    backup: EverlainBackup,
    options: {
      mode: BackupRestoreMode;
      confirmReplace: boolean;
      preferNewerByTimestamp?: boolean;
      skipAutoSync?: boolean;
    }
  ) => Promise<void>;
  createAdapter?: (token: string) => GitHubApiAdapter;
  debounceMs?: number;
  cryptoIterations?: number;
}

export interface GitHubSyncSessionSnapshot {
  connected: boolean;
  userId: string;
  repoSlug: string;
  branch: string;
  autoSync: boolean;
  syncState: GitHubSyncState;
  headSha: string | null;
  lastRevision: number | null;
  lastResult: string | null;
  lastError: string | null;
  pendingConflicts: GitHubNoteConflict[];
  pendingRemoteBackup: {
    revision: number;
    backup: EverlainBackup;
    headCommitSha: string;
  } | null;
}

export function parseGitHubRepoSlug(slug: string): { owner: string; repo: string } | null {
  const parts = slug
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .split('/')
    .filter(Boolean);
  if (parts.length !== 2) return null;
  return { owner: parts[0], repo: parts[1] };
}

/**
 * Serialized, race-free GitHub Encrypted Sync Manager.
 *
 * Design guarantees:
 * 1. Single in-flight push lock + `dirtyPending` flag: rapid edits NEVER overlap
 *    and NEVER push a stale `headSha`.
 * 2. Session NEVER closes on edits or transient network failures; only explicit
 *    `disconnect()` or `GitHubAuthError` (401/403) ends the session.
 * 3. Non-conflicting remote advances auto-merge by timestamp and retry cleanly.
 */
export class GitHubSyncManager {
  private token = '';
  private passphrase = '';
  private target: GitHubRepoTarget | null = null;
  private inFlight = false;
  private dirtyPending = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<(snap: GitHubSyncSessionSnapshot) => void>();

  private state: GitHubSyncSessionSnapshot = {
    connected: false,
    userId: 'Santi',
    repoSlug: '',
    branch: 'main',
    autoSync: true,
    syncState: 'disconnected',
    headSha: null,
    lastRevision: null,
    lastResult: null,
    lastError: null,
    pendingConflicts: [],
    pendingRemoteBackup: null,
  };

  constructor(private readonly config: GitHubSyncManagerConfig) {}

  getSnapshot(): GitHubSyncSessionSnapshot {
    return { ...this.state };
  }

  subscribe(listener: (snap: GitHubSyncSessionSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<GitHubSyncSessionSnapshot>): void {
    this.state = { ...this.state, ...patch };
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private createClient(): GitHubEncryptedSyncClient {
    if (!this.target || !this.token) {
      throw new Error('No hay sesión activa de GitHub.');
    }
    const adapter = this.config.createAdapter
      ? this.config.createAdapter(this.token)
      : new FetchGitHubApiAdapter(this.token);
    return new GitHubEncryptedSyncClient(
      adapter,
      this.target,
      `everlain-${this.state.userId || 'personal'}`,
      this.config.cryptoIterations
    );
  }

  setAutoSync(enabled: boolean): void {
    this.emit({ autoSync: enabled });
  }

  /**
   * Connects with verified credentials, downloads & merges the latest remote snapshot,
   * and keeps the session open cleanly.
   */
  async connect(input: {
    userId: string;
    repoSlug: string;
    branch: string;
    token: string;
    passphrase: string;
  }): Promise<GitHubEncryptedSyncClient> {
    const parsed = parseGitHubRepoSlug(input.repoSlug);
    if (!parsed) {
      throw new Error('Formato de repositorio inválido. Usa "usuario/repositorio".');
    }
    if (!input.token.trim()) {
      throw new Error('Token de GitHub requerido.');
    }
    if (input.passphrase.length < 8) {
      throw new Error('Tu contraseña debe tener al menos 8 caracteres.');
    }

    this.emit({
      syncState: 'syncing',
      lastError: null,
      pendingConflicts: [],
      pendingRemoteBackup: null,
    });

    const nextTarget: GitHubRepoTarget = {
      owner: parsed.owner,
      repo: parsed.repo,
      branch: input.branch.trim() || 'main',
    };
    const adapter = this.config.createAdapter
      ? this.config.createAdapter(input.token.trim())
      : new FetchGitHubApiAdapter(input.token.trim());
    const client = new GitHubEncryptedSyncClient(
      adapter,
      nextTarget,
      `everlain-${input.userId.trim() || 'personal'}`,
      this.config.cryptoIterations
    );

    try {
      const remote = await client.downloadSnapshot(input.passphrase);
      const activeHeadSha = remote?.headCommitSha ?? (await client.getRemoteHeadSha());

      this.token = input.token.trim();
      this.passphrase = input.passphrase;
      this.target = nextTarget;

      if (remote) {
        await this.config.applyRemoteBackup(remote.backup, {
          mode: 'merge',
          confirmReplace: false,
          preferNewerByTimestamp: true,
          skipAutoSync: true,
        });
      }

      this.emit({
        connected: true,
        userId: input.userId.trim() || 'Santi',
        repoSlug: `${parsed.owner}/${parsed.repo}`,
        branch: nextTarget.branch,
        syncState: 'connected',
        headSha: activeHeadSha,
        lastRevision: remote?.manifest.revision ?? 0,
        lastError: null,
        lastResult: remote
          ? `Sesión iniciada como ${input.userId.trim() || 'Santi'} · Sincronizado (rev #${remote.manifest.revision}).`
          : 'Sesión iniciada y repositorio listo. Cada cambio se guardará automáticamente.',
      });

      return client;
    } catch (err) {
      this.emit({
        connected: false,
        syncState: err instanceof GitHubAuthError ? 'auth_error' : 'disconnected',
        lastError: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /**
   * Schedules a serialized debounced push after any local create/edit/delete/import.
   * Safe to call rapidly — never drops edits and never races.
   */
  schedulePush(): void {
    if (!this.state.connected || !this.state.autoSync) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    this.dirtyPending = true;
    if (this.inFlight) {
      // Current push will automatically drain `dirtyPending` when it finishes!
      return;
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    const delay = this.config.debounceMs ?? 800;
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.flushPush();
    }, delay);
  }

  /**
   * Executes a serialized push immediately (or waits for the next turn if one is in flight).
   * NEVER closes the user session on transient errors.
   */
  async flushPush(): Promise<void> {
    if (!this.state.connected || !this.token || !this.passphrase || !this.target) {
      return;
    }
    if (this.inFlight) {
      this.dirtyPending = true;
      return;
    }

    this.inFlight = true;
    this.dirtyPending = false;
    this.emit({ syncState: 'syncing', lastError: null });

    try {
      const client = this.createClient();
      const dataset = await this.config.exportDataset();
      let res = await client.pushEncryptedSnapshot({
        dataset,
        passphrase: this.passphrase,
        expectedHeadSha: this.state.headSha,
      });

      // If remote advanced with zero conflicting note edits, auto-merge and retry once!
      if (res.status === 'conflict' && res.remoteBackup && (res.conflicts?.length ?? 0) === 0) {
        await this.config.applyRemoteBackup(res.remoteBackup, {
          mode: 'merge',
          confirmReplace: false,
          preferNewerByTimestamp: true,
          skipAutoSync: true,
        });
        const mergedDataset = await this.config.exportDataset();
        res = await client.pushEncryptedSnapshot({
          dataset: mergedDataset,
          passphrase: this.passphrase,
          expectedHeadSha: res.headCommitSha,
        });
      }

      if (res.status === 'conflict') {
        this.emit({
          connected: true,
          syncState: 'conflict',
          pendingConflicts: res.conflicts ?? [],
          pendingRemoteBackup:
            res.remoteBackup && res.headCommitSha
              ? {
                  revision: res.revision,
                  backup: res.remoteBackup,
                  headCommitSha: res.headCommitSha,
                }
              : null,
          lastResult: `Conflicto detectado con revisión #${res.revision}. Tu sesión sigue activa: fusiona en Cuenta y GitHub.`,
        });
        return;
      }

      this.emit({
        connected: true,
        syncState: 'connected',
        headSha: res.headCommitSha,
        lastRevision: res.revision,
        pendingConflicts: [],
        pendingRemoteBackup: null,
        lastError: null,
        lastResult: `Sincronizado con GitHub (revisión #${res.revision}).`,
      });
    } catch (err) {
      if (err instanceof GitHubAuthError) {
        this.emit({
          connected: false,
          syncState: 'auth_error',
          lastError: err.message,
        });
      } else {
        // NEVER close the session on transient network/API errors!
        this.emit({
          connected: true,
          syncState: 'connected',
          lastError: `Guardado localmente (reintento GitHub pendiente: ${err instanceof Error ? err.message : 'error de red'}).`,
        });
      }
    } finally {
      this.inFlight = false;
      // If more local edits happened while we were pushing, drain them right away!
      if (this.dirtyPending && this.state.connected && this.state.syncState === 'connected') {
        void this.flushPush();
      }
    }
  }

  /**
   * Resolves a pending conflict by merging remote into local and pushing the unified state.
   */
  async resolveConflictByMerging(): Promise<void> {
    const pending = this.state.pendingRemoteBackup;
    if (!pending) return;
    await this.config.applyRemoteBackup(pending.backup, {
      mode: 'merge',
      confirmReplace: false,
      preferNewerByTimestamp: true,
      skipAutoSync: true,
    });
    this.emit({
      headSha: pending.headCommitSha,
      syncState: 'connected',
      pendingConflicts: [],
      pendingRemoteBackup: null,
      lastResult: `Cambios remotos #${pending.revision} fusionados.`,
    });
    await this.flushPush();
  }

  disconnect(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.dirtyPending = false;
    this.token = '';
    this.passphrase = '';
    this.target = null;
    this.emit({
      connected: false,
      syncState: 'disconnected',
      headSha: null,
      lastRevision: null,
      lastError: null,
      pendingConflicts: [],
      pendingRemoteBackup: null,
      lastResult: 'Sesión cerrada. Vuelve a entrar con tu usuario y contraseña cuando quieras.',
    });
  }

  getActiveCredentials(): { token: string; passphrase: string } | null {
    if (!this.state.connected || !this.token || !this.passphrase) return null;
    return { token: this.token, passphrase: this.passphrase };
  }

  updateHeadSha(sha: string | null): void {
    this.emit({ headSha: sha });
  }
}
