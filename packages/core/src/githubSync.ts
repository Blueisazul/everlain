import { createBackupBundle, parseBackupBundle } from './backup.js';
import {
  decryptPayload,
  encryptPayload,
  sha256Hex,
  type EncryptedEnvelope,
} from './crypto.js';
import type { Category, EverlainBackup, Note, Subcategory } from './types.js';

export const GITHUB_SYNC_FORMAT_VERSION = 1 as const;
export const GITHUB_ACCOUNT_RECOVERY_PATH = 'metadata/account-recovery.json' as const;

export interface GitHubAccountRecoveryFile {
  format: 'everlain-account-recovery-v1';
  userId: string;
  passwordHint?: string;
  recoveryQuestion?: string;
  /**
   * User's encryption passphrase wrapped with AES-256-GCM using their recovery code/secret.
   * ZERO plaintext password and ZERO GitHub token are ever written to the repository.
   */
  recoveryEnvelope: EncryptedEnvelope;
  updatedAt: string;
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a high-entropy human-readable recovery code (e.g. EVRL-7K9P-M3QX-4V8W-2N6R)
 * using CSPRNG (`crypto.getRandomValues`).
 */
export function generateRecoveryCode(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
  return `EVRL-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
}

function recoveryAad(userId: string): string {
  return `everlain-enc-v1:recovery:${userId.trim().toLowerCase()}`;
}

export type GitHubSyncState =
  | 'disabled'
  | 'disconnected'
  | 'connected'
  | 'syncing'
  | 'offline'
  | 'conflict'
  | 'auth_error';

export interface GitHubRepoTarget {
  owner: string;
  repo: string;
  branch: string;
}

export interface GitHubSyncManifest {
  formatVersion: typeof GITHUB_SYNC_FORMAT_VERSION;
  revision: number;
  deviceId: string;
  updatedAt: string;
  latestSnapshotId: string;
  latestSnapshotPath: string;
  snapshotSha256: string;
  history: Array<{
    snapshotId: string;
    path: string;
    revision: number;
    createdAt: string;
  }>;
}

export interface GitHubNoteConflict {
  noteId: string;
  localNote: Note;
  remoteNote: Note;
  reason: 'concurrent_edit' | 'delete_vs_edit';
}

export interface GitHubSyncResult {
  status: 'pushed' | 'pulled' | 'up_to_date' | 'conflict';
  revision: number;
  headCommitSha: string | null;
  remoteBackup?: EverlainBackup;
  conflicts?: GitHubNoteConflict[];
  snapshotId?: string;
}

export interface GitHubCommitPublishInput {
  target: GitHubRepoTarget;
  expectedParentSha: string | null;
  message: string;
  files: Array<{ path: string; content: string }>;
}

/**
 * Minimal GitHub Git Data API abstraction allowing both real HTTPS calls
 * (`FetchGitHubApiAdapter`) and deterministic isolated tests (`InMemoryGitHubApiAdapter`).
 */
export interface GitHubApiAdapter {
  getBranchHead(target: GitHubRepoTarget): Promise<{ commitSha: string; treeSha: string } | null>;
  readFileText(target: GitHubRepoTarget, ref: string, path: string): Promise<string | null>;
  publishAtomicCommit(input: GitHubCommitPublishInput): Promise<{ commitSha: string }>;
}

export class GitHubConflictError extends Error {
  constructor(message = 'Conflicto de concurrencia: la referencia remota en GitHub avanzó.') {
    super(message);
    this.name = 'GitHubConflictError';
  }
}

export class GitHubAuthError extends Error {
  constructor(message = 'Token de GitHub inválido, expirado o sin permisos en el repositorio privado.') {
    super(message);
    this.name = 'GitHubAuthError';
  }
}

/**
 * Real GitHub REST / Git Data API adapter using non-forced ref updates (`force: false`).
 * Never logs or persists the authorization token.
 */
export class FetchGitHubApiAdapter implements GitHubApiAdapter {
  constructor(
    private readonly token: string,
    private readonly apiBase = 'https://api.github.com'
  ) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.apiBase}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
    if (res.status === 401 || res.status === 403) {
      throw new GitHubAuthError(`GitHub rechazó la autorización (HTTP ${res.status}).`);
    }
    if (res.status === 409 || res.status === 422) {
      throw new GitHubConflictError(`GitHub rechazó la actualización no forzada (HTTP ${res.status}).`);
    }
    if (!res.ok) {
      throw new Error(`Error de GitHub API en ${path} (HTTP ${res.status}).`);
    }
    return (await res.json()) as T;
  }

  async getBranchHead(target: GitHubRepoTarget): Promise<{ commitSha: string; treeSha: string } | null> {
    const res = await fetch(
      `${this.apiBase}/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/ref/heads/${encodeURIComponent(target.branch)}`,
      {
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      }
    );
    if (res.status === 404 || res.status === 409) return null;
    if (res.status === 401 || res.status === 403) {
      throw new GitHubAuthError(`GitHub rechazó el acceso al repositorio (HTTP ${res.status}).`);
    }
    if (!res.ok) {
      throw new Error(`No se pudo leer la rama remota (HTTP ${res.status}).`);
    }
    const refData = (await res.json()) as { object: { sha: string } };
    const commit = await this.request<{ sha: string; tree: { sha: string } }>(
      `/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/commits/${refData.object.sha}`
    );
    return { commitSha: commit.sha, treeSha: commit.tree.sha };
  }

  async readFileText(target: GitHubRepoTarget, ref: string, path: string): Promise<string | null> {
    const res = await fetch(
      `${this.apiBase}/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents/${path}?ref=${encodeURIComponent(ref)}`,
      {
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github.raw+json',
          Authorization: `Bearer ${this.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      }
    );
    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) {
      throw new GitHubAuthError(`Sin permiso para leer ${path} (HTTP ${res.status}).`);
    }
    if (!res.ok) {
      throw new Error(`Error al leer ${path} desde GitHub (HTTP ${res.status}).`);
    }
    return await res.text();
  }

  async publishAtomicCommit(input: GitHubCommitPublishInput): Promise<{ commitSha: string }> {
    const base = `/repos/${encodeURIComponent(input.target.owner)}/${encodeURIComponent(input.target.repo)}`;
    let head = await this.getBranchHead(input.target);
    if ((head?.commitSha ?? null) !== input.expectedParentSha) {
      throw new GitHubConflictError();
    }

    // GitHub's Git Data API returns HTTP 409 on a completely empty (0-commit) repository.
    // Bootstrap the branch cleanly with metadata/format-version.json via Contents API first.
    if (!head) {
      const metaFile = input.files.find((f) => f.path === 'metadata/format-version.json') ?? {
        path: 'metadata/format-version.json',
        content: JSON.stringify({ format: 'everlain-github-sync', version: GITHUB_SYNC_FORMAT_VERSION }, null, 2),
      };
      const base64Content =
        typeof Buffer !== 'undefined'
          ? Buffer.from(metaFile.content, 'utf-8').toString('base64')
          : btoa(unescape(encodeURIComponent(metaFile.content)));
      await this.request(`${base}/contents/${metaFile.path}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: 'everlain: init encrypted store',
          content: base64Content,
          branch: input.target.branch,
        }),
      });
      head = await this.getBranchHead(input.target);
    }

    const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
    for (const file of input.files) {
      const blob = await this.request<{ sha: string }>(`${base}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content: file.content, encoding: 'utf-8' }),
      });
      treeEntries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    const tree = await this.request<{ sha: string }>(`${base}/git/trees`, {
      method: 'POST',
      body: JSON.stringify({
        ...(head ? { base_tree: head.treeSha } : {}),
        tree: treeEntries,
      }),
    });

    const commit = await this.request<{ sha: string }>(`${base}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({
        message: input.message,
        tree: tree.sha,
        parents: head ? [head.commitSha] : [],
      }),
    });

    if (head) {
      await this.request(`${base}/git/refs/heads/${encodeURIComponent(input.target.branch)}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: commit.sha, force: false }),
      });
    } else {
      await this.request(`${base}/git/refs`, {
        method: 'POST',
        body: JSON.stringify({ ref: `refs/heads/${input.target.branch}`, sha: commit.sha }),
      });
    }

    return { commitSha: commit.sha };
  }
}

/**
 * In-memory simulation of GitHub Git Data API (blobs, trees, commits, non-forced refs)
 * for deterministic isolated prototype & concurrency testing without touching real repos.
 */
export class InMemoryGitHubApiAdapter implements GitHubApiAdapter {
  private commits = new Map<string, { sha: string; files: Map<string, string>; message: string }>();
  private branchHeads = new Map<string, string>();
  public failNextPublish = false;

  private refKey(target: GitHubRepoTarget): string {
    return `${target.owner}/${target.repo}:${target.branch}`;
  }

  async getBranchHead(target: GitHubRepoTarget): Promise<{ commitSha: string; treeSha: string } | null> {
    const sha = this.branchHeads.get(this.refKey(target));
    if (!sha) return null;
    return { commitSha: sha, treeSha: sha };
  }

  async readFileText(target: GitHubRepoTarget, ref: string, path: string): Promise<string | null> {
    const commitSha = this.commits.has(ref) ? ref : this.branchHeads.get(this.refKey(target));
    if (!commitSha) return null;
    return this.commits.get(commitSha)?.files.get(path) ?? null;
  }

  async publishAtomicCommit(input: GitHubCommitPublishInput): Promise<{ commitSha: string }> {
    if (this.failNextPublish) {
      this.failNextPublish = false;
      throw new Error('Fallo de red simulado durante la publicación en GitHub.');
    }
    const key = this.refKey(input.target);
    const currentHead = this.branchHeads.get(key) ?? null;
    if (currentHead !== input.expectedParentSha) {
      throw new GitHubConflictError();
    }

    const nextFiles = new Map<string, string>(
      currentHead ? this.commits.get(currentHead)?.files ?? [] : []
    );
    for (const file of input.files) {
      nextFiles.set(file.path, file.content);
    }

    const commitSha = await sha256Hex(
      `${currentHead ?? 'root'}:${input.message}:${Date.now()}:${Math.random()}`
    );
    this.commits.set(commitSha, { sha: commitSha, files: nextFiles, message: input.message });
    this.branchHeads.set(key, commitSha);
    return { commitSha };
  }

  getAllStoredFiles(target: GitHubRepoTarget): Map<string, string> {
    const head = this.branchHeads.get(this.refKey(target));
    return head ? new Map(this.commits.get(head)?.files ?? []) : new Map();
  }
}

/**
 * Compares local and remote note sets without silent Last-Write-Wins overwrites.
 * Detects concurrent edits and delete-vs-edit conflicts explicitly using tombstones.
 */
export function detectGitHubNoteConflicts(
  localNotes: Note[],
  remoteNotes: Note[]
): GitHubNoteConflict[] {
  const remoteById = new Map(remoteNotes.map((n) => [n.id, n]));
  const conflicts: GitHubNoteConflict[] = [];

  for (const local of localNotes) {
    const remote = remoteById.get(local.id);
    if (!remote) continue;
    const sameBody =
      local.content === remote.content &&
      local.comment === remote.comment &&
      local.subcategoryId === remote.subcategoryId &&
      local._deleted === remote._deleted;
    if (sameBody) continue;

    if (local._deleted !== remote._deleted) {
      conflicts.push({
        noteId: local.id,
        localNote: local,
        remoteNote: remote,
        reason: 'delete_vs_edit',
      });
    } else {
      conflicts.push({
        noteId: local.id,
        localNote: local,
        remoteNote: remote,
        reason: 'concurrent_edit',
      });
    }
  }

  return conflicts;
}

export interface GitHubSyncDataset {
  categories: Category[];
  subcategories: Subcategory[];
  notes: Note[];
}

export class GitHubEncryptedSyncClient {
  constructor(
    private readonly adapter: GitHubApiAdapter,
    private readonly target: GitHubRepoTarget,
    private readonly deviceId: string,
    private readonly cryptoIterations?: number
  ) {}

  /**
   * Returns the branch HEAD commit SHA even when the repo has an initial commit (e.g. README)
   * and does not yet contain `manifest.enc`.
   */
  async getRemoteHeadSha(): Promise<string | null> {
    const head = await this.adapter.getBranchHead(this.target);
    return head?.commitSha ?? null;
  }

  /**
   * Reads `metadata/account-recovery.json` from the private repository (hint, question,
   * and AES-256-GCM encrypted recovery envelope). Never contains plaintext passwords or tokens.
   */
  async readAccountRecovery(): Promise<{
    headCommitSha: string;
    recovery: GitHubAccountRecoveryFile;
  } | null> {
    const head = await this.adapter.getBranchHead(this.target);
    if (!head) return null;
    const raw = await this.adapter.readFileText(
      this.target,
      head.commitSha,
      GITHUB_ACCOUNT_RECOVERY_PATH
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GitHubAccountRecoveryFile>;
    if (parsed.format !== 'everlain-account-recovery-v1' || !parsed.userId || !parsed.recoveryEnvelope) {
      return null;
    }
    return {
      headCommitSha: head.commitSha,
      recovery: parsed as GitHubAccountRecoveryFile,
    };
  }

  /**
   * Saves a protected recovery record in `metadata/account-recovery.json` inside the private repo.
   * Wraps `passphrase` with `recoverySecret` via AES-256-GCM; never stores plaintext passwords or tokens.
   */
  async saveAccountRecovery(input: {
    userId: string;
    passphrase: string;
    recoverySecret: string;
    passwordHint?: string;
    recoveryQuestion?: string;
  }): Promise<{ commitSha: string; recovery: GitHubAccountRecoveryFile }> {
    const normalizedUser = input.userId.trim();
    if (!normalizedUser) {
      throw new Error('El nombre de usuario es obligatorio.');
    }
    if (input.recoverySecret.trim().length < 8) {
      throw new Error('La clave o respuesta de recuperación debe tener al menos 8 caracteres.');
    }
    const envelope = await encryptPayload(input.passphrase, input.recoverySecret.trim(), {
      aad: recoveryAad(normalizedUser),
      iterations: this.cryptoIterations,
    });
    const recovery: GitHubAccountRecoveryFile = {
      format: 'everlain-account-recovery-v1',
      userId: normalizedUser,
      ...(input.passwordHint?.trim() ? { passwordHint: input.passwordHint.trim() } : {}),
      ...(input.recoveryQuestion?.trim() ? { recoveryQuestion: input.recoveryQuestion.trim() } : {}),
      recoveryEnvelope: envelope,
      updatedAt: new Date().toISOString(),
    };
    const head = await this.adapter.getBranchHead(this.target);
    const { commitSha } = await this.adapter.publishAtomicCommit({
      target: this.target,
      expectedParentSha: head?.commitSha ?? null,
      message: 'everlain: update encrypted account recovery',
      files: [
        {
          path: GITHUB_ACCOUNT_RECOVERY_PATH,
          content: JSON.stringify(recovery, null, 2),
        },
      ],
    });
    return { commitSha, recovery };
  }

  /**
   * Recovers access when the user forgot their password using the protected recovery envelope
   * in their private GitHub repo, re-encrypting existing data under `newPassphrase` atomically.
   */
  async recoverAndResetPassword(input: {
    recoverySecret: string;
    newPassphrase: string;
    newPasswordHint?: string;
  }): Promise<{
    commitSha: string;
    userId: string;
    backup: EverlainBackup | null;
    revision: number;
  }> {
    if (input.newPassphrase.length < 8) {
      throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
    }
    const existing = await this.readAccountRecovery();
    if (!existing) {
      throw new Error(
        'No existe archivo de recuperación (metadata/account-recovery.json) en este repositorio.'
      );
    }
    const oldPassphrase = await decryptPayload(
      existing.recovery.recoveryEnvelope,
      input.recoverySecret.trim(),
      recoveryAad(existing.recovery.userId)
    );

    const downloaded = await this.downloadSnapshot(oldPassphrase);
    const nextRecoveryEnvelope = await encryptPayload(
      input.newPassphrase,
      input.recoverySecret.trim(),
      {
        aad: recoveryAad(existing.recovery.userId),
        iterations: this.cryptoIterations,
      }
    );
    const nextRecovery: GitHubAccountRecoveryFile = {
      ...existing.recovery,
      ...(input.newPasswordHint !== undefined
        ? { passwordHint: input.newPasswordHint.trim() || undefined }
        : {}),
      recoveryEnvelope: nextRecoveryEnvelope,
      updatedAt: new Date().toISOString(),
    };

    const files: Array<{ path: string; content: string }> = [
      {
        path: GITHUB_ACCOUNT_RECOVERY_PATH,
        content: JSON.stringify(nextRecovery, null, 2),
      },
    ];

    let nextRevision = downloaded?.manifest.revision ?? 0;
    if (downloaded) {
      nextRevision = downloaded.manifest.revision + 1;
      const snapshotId = `snap-r${nextRevision}-${Date.now()}`;
      const snapshotPath = `snapshots/${snapshotId}.enc`;
      const plainJson = JSON.stringify(downloaded.backup);
      const snapshotSha256 = await sha256Hex(plainJson);
      const encryptedSnapshot = await encryptPayload(plainJson, input.newPassphrase, {
        aad: 'everlain-enc-v1:snapshot',
        iterations: this.cryptoIterations,
      });
      const now = new Date().toISOString();
      const manifest: GitHubSyncManifest = {
        formatVersion: GITHUB_SYNC_FORMAT_VERSION,
        revision: nextRevision,
        deviceId: this.deviceId,
        updatedAt: now,
        latestSnapshotId: snapshotId,
        latestSnapshotPath: snapshotPath,
        snapshotSha256,
        history: [
          ...downloaded.manifest.history.slice(-19),
          { snapshotId, path: snapshotPath, revision: nextRevision, createdAt: now },
        ],
      };
      const encryptedManifest = await encryptPayload(JSON.stringify(manifest), input.newPassphrase, {
        aad: 'everlain-enc-v1:manifest',
        iterations: this.cryptoIterations,
      });
      files.push(
        { path: snapshotPath, content: JSON.stringify(encryptedSnapshot) },
        { path: 'manifest.enc', content: JSON.stringify(encryptedManifest) }
      );
    }

    const { commitSha } = await this.adapter.publishAtomicCommit({
      target: this.target,
      expectedParentSha: existing.headCommitSha,
      message: `everlain: password recovery rotation rev ${nextRevision}`,
      files,
    });

    return {
      commitSha,
      userId: existing.recovery.userId,
      backup: downloaded?.backup ?? null,
      revision: nextRevision,
    };
  }

  async readManifest(passphrase: string): Promise<{
    headCommitSha: string;
    manifest: GitHubSyncManifest;
  } | null> {
    const head = await this.adapter.getBranchHead(this.target);
    if (!head) return null;
    const raw = await this.adapter.readFileText(this.target, head.commitSha, 'manifest.enc');
    if (!raw) return null;
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    const plain = await decryptPayload(envelope, passphrase, 'everlain-enc-v1:manifest');
    return {
      headCommitSha: head.commitSha,
      manifest: JSON.parse(plain) as GitHubSyncManifest,
    };
  }

  async downloadSnapshot(
    passphrase: string,
    snapshotPath?: string
  ): Promise<{
    headCommitSha: string;
    manifest: GitHubSyncManifest;
    backup: EverlainBackup;
  } | null> {
    const meta = await this.readManifest(passphrase);
    if (!meta) return null;
    const targetPath = snapshotPath ?? meta.manifest.latestSnapshotPath;
    const raw = await this.adapter.readFileText(this.target, meta.headCommitSha, targetPath);
    if (!raw) {
      throw new Error(`Snapshot cifrado no encontrado en GitHub: ${targetPath}`);
    }
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    const plain = await decryptPayload(envelope, passphrase, 'everlain-enc-v1:snapshot');
    const parsed = parseBackupBundle(plain);
    if (!parsed.backup) {
      throw new Error(`Snapshot descifrado inválido: ${parsed.errors.join(' ')}`);
    }
    return {
      headCommitSha: meta.headCommitSha,
      manifest: meta.manifest,
      backup: parsed.backup,
    };
  }

  async pushEncryptedSnapshot(input: {
    dataset: GitHubSyncDataset;
    passphrase: string;
    expectedHeadSha: string | null;
  }): Promise<GitHubSyncResult> {
    const head = await this.adapter.getBranchHead(this.target);
    const actualHeadSha = head?.commitSha ?? null;
    const currentRemote = head ? await this.readManifest(input.passphrase) : null;

    // Concurrent remote update detected before publish -> never silently overwrite!
    // Note: if the remote repo has an initial commit (e.g. README) with NO manifest.enc yet,
    // allow publishing revision 1 cleanly on top of actualHeadSha without a false conflict #0.
    const isInitialEverlainBootstrapOnExistingBranch =
      currentRemote === null && input.expectedHeadSha === null;
    if (actualHeadSha !== input.expectedHeadSha && !isInitialEverlainBootstrapOnExistingBranch) {
      const downloaded = await this.downloadSnapshot(input.passphrase);
      const conflicts = downloaded
        ? detectGitHubNoteConflicts(input.dataset.notes, downloaded.backup.notes)
        : [];
      return {
        status: 'conflict',
        revision: currentRemote?.manifest.revision ?? 0,
        headCommitSha: actualHeadSha,
        remoteBackup: downloaded?.backup,
        conflicts,
      };
    }

    const parentShaForCommit = actualHeadSha;

    const nextRevision = (currentRemote?.manifest.revision ?? 0) + 1;
    const snapshotId = `snap-r${nextRevision}-${Date.now()}`;
    const snapshotPath = `snapshots/${snapshotId}.enc`;
    const bundle = createBackupBundle({
      categories: input.dataset.categories,
      subcategories: input.dataset.subcategories,
      notes: input.dataset.notes,
      includeDeleted: true,
    });
    const plainJson = JSON.stringify(bundle);
    const snapshotSha256 = await sha256Hex(plainJson);

    const encryptedSnapshot = await encryptPayload(plainJson, input.passphrase, {
      aad: 'everlain-enc-v1:snapshot',
      iterations: this.cryptoIterations,
    });

    const now = new Date().toISOString();
    const manifest: GitHubSyncManifest = {
      formatVersion: GITHUB_SYNC_FORMAT_VERSION,
      revision: nextRevision,
      deviceId: this.deviceId,
      updatedAt: now,
      latestSnapshotId: snapshotId,
      latestSnapshotPath: snapshotPath,
      snapshotSha256,
      history: [
        ...(currentRemote?.manifest.history ?? []).slice(-19),
        { snapshotId, path: snapshotPath, revision: nextRevision, createdAt: now },
      ],
    };

    const encryptedManifest = await encryptPayload(JSON.stringify(manifest), input.passphrase, {
      aad: 'everlain-enc-v1:manifest',
      iterations: this.cryptoIterations,
    });

    const formatMeta = JSON.stringify(
      { format: 'everlain-github-sync', version: GITHUB_SYNC_FORMAT_VERSION },
      null,
      2
    );

    try {
      const { commitSha } = await this.adapter.publishAtomicCommit({
        target: this.target,
        expectedParentSha: parentShaForCommit,
        // Generic commit message with ZERO note titles or sensitive metadata
        message: `everlain: encrypted sync rev ${nextRevision}`,
        files: [
          { path: 'metadata/format-version.json', content: formatMeta },
          { path: snapshotPath, content: JSON.stringify(encryptedSnapshot) },
          { path: 'manifest.enc', content: JSON.stringify(encryptedManifest) },
        ],
      });
      return {
        status: 'pushed',
        revision: nextRevision,
        headCommitSha: commitSha,
        snapshotId,
      };
    } catch (err) {
      if (err instanceof GitHubConflictError) {
        const downloaded = await this.downloadSnapshot(input.passphrase);
        const conflicts = downloaded
          ? detectGitHubNoteConflicts(input.dataset.notes, downloaded.backup.notes)
          : [];
        return {
          status: 'conflict',
          revision: downloaded?.manifest.revision ?? nextRevision - 1,
          headCommitSha: downloaded?.headCommitSha ?? null,
          remoteBackup: downloaded?.backup,
          conflicts,
        };
      }
      throw err;
    }
  }
}
