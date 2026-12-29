import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export interface GitHubAppBrokerConfig {
  appId?: string;
  privateKeyPem?: string;
  privateKeyPath?: string;
  dbPath?: string;
  apiBase?: string;
  fetchImpl?: typeof fetch;
  nowFn?: () => number;
}

export interface UserGitHubInstallation {
  userId: string;
  installationId: number;
  repoOwner: string;
  repoName: string;
  branch: string;
  createdAt: string;
  updatedAt: string;
}

interface CachedInstallationToken {
  token: string;
  expiresAtMs: number;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Signs a short-lived RS256 JWT for authenticating as a GitHub App.
 * Uses Node.js built-in `node:crypto` (zero external dependencies).
 * Per GitHub specification: `iat` is backdated 60s for clock drift and `exp` <= 10 min.
 */
export function signGitHubAppJwt(
  appId: string,
  privateKeyPem: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000)
): string {
  const normalizedAppId = appId.trim();
  if (!normalizedAppId) {
    throw new Error('GITHUB_APP_ID no está configurado en el servidor.');
  }
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iat: nowEpochSeconds - 60,
      exp: nowEpochSeconds + 540, // 9 minutes (< 10 min GitHub maximum)
      iss: normalizedAppId,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKeyPem);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

/**
 * Server-side GitHub App Broker.
 *
 * Security guarantees:
 * - Private key and GitHub installation tokens NEVER leave the backend.
 * - Tokens are strictly scoped to ONE repository (`repositories: [repoName]`)
 *   and least-privilege permission (`permissions: { contents: 'write' }`).
 * - Strict per-user isolation in SQLite (`user_id` primary key).
 * - Automatic token renewal before expiry and explicit revocation on unlink.
 */
export class GitHubAppBroker {
  private readonly appId: string;
  private readonly privateKeyPem: string;
  private readonly apiBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly nowFn: () => number;
  private readonly db: DatabaseSync;
  private readonly tokenCache = new Map<string, CachedInstallationToken>();
  private static readonly RENEW_MARGIN_MS = 5 * 60 * 1000;

  constructor(config: GitHubAppBrokerConfig = {}) {
    this.appId = (config.appId ?? process.env.GITHUB_APP_ID ?? '').trim();
    const inlineKey = config.privateKeyPem ?? process.env.GITHUB_APP_PRIVATE_KEY ?? '';
    const keyPath = config.privateKeyPath ?? process.env.GITHUB_APP_PRIVATE_KEY_PATH ?? '';
    if (inlineKey.trim()) {
      this.privateKeyPem = inlineKey.replace(/\\n/g, '\n');
    } else if (keyPath.trim()) {
      this.privateKeyPem = readFileSync(keyPath.trim(), 'utf-8');
    } else {
      this.privateKeyPem = '';
    }

    this.apiBase = (config.apiBase ?? 'https://api.github.com').replace(/\/$/, '');
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.nowFn = config.nowFn ?? (() => Date.now());
    this.db = new DatabaseSync(config.dbPath ?? ':memory:');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS github_app_installations (
        user_id TEXT PRIMARY KEY,
        installation_id INTEGER NOT NULL,
        repo_owner TEXT NOT NULL,
        repo_name TEXT NOT NULL,
        branch TEXT NOT NULL DEFAULT 'main',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  isConfigured(): boolean {
    return Boolean(this.appId && this.privateKeyPem);
  }

  linkUserInstallation(input: {
    userId: string;
    installationId: number;
    repoOwner: string;
    repoName: string;
    branch?: string;
  }): UserGitHubInstallation {
    if (!Number.isInteger(input.installationId) || input.installationId <= 0) {
      throw new Error('installationId inválido.');
    }
    const repoOwner = input.repoOwner.trim();
    const repoName = input.repoName.trim();
    const branch = (input.branch ?? 'main').trim() || 'main';
    if (!/^[a-zA-Z0-9._-]+$/.test(repoOwner) || !/^[a-zA-Z0-9._-]+$/.test(repoName)) {
      throw new Error('Nombre de propietario o repositorio GitHub inválido.');
    }

    const now = new Date(this.nowFn()).toISOString();
    const existing = this.getUserInstallation(input.userId);
    const createdAt = existing?.createdAt ?? now;

    this.db
      .prepare(
        `INSERT INTO github_app_installations
          (user_id, installation_id, repo_owner, repo_name, branch, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           installation_id = excluded.installation_id,
           repo_owner = excluded.repo_owner,
           repo_name = excluded.repo_name,
           branch = excluded.branch,
           updated_at = excluded.updated_at`
      )
      .run(input.userId, input.installationId, repoOwner, repoName, branch, createdAt, now);

    // Clear any cached token for the previous installation
    this.tokenCache.delete(input.userId);

    return {
      userId: input.userId,
      installationId: input.installationId,
      repoOwner,
      repoName,
      branch,
      createdAt,
      updatedAt: now,
    };
  }

  getUserInstallation(userId: string): UserGitHubInstallation | null {
    const row = this.db
      .prepare(
        `SELECT user_id, installation_id, repo_owner, repo_name, branch, created_at, updated_at
         FROM github_app_installations
         WHERE user_id = ?`
      )
      .get(userId) as
      | {
          user_id: string;
          installation_id: number;
          repo_owner: string;
          repo_name: string;
          branch: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      userId: row.user_id,
      installationId: row.installation_id,
      repoOwner: row.repo_owner,
      repoName: row.repo_name,
      branch: row.branch,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Returns a valid, short-lived installation token scoped ONLY to the user's linked repo
   * with minimum permission `contents: write`. Renews automatically when near expiry.
   */
  async getScopedInstallationToken(userId: string): Promise<{
    token: string;
    expiresAt: string;
    installation: UserGitHubInstallation;
  }> {
    if (!this.isConfigured()) {
      throw new Error(
        'GitHub App Broker no configurado en el servidor (faltan GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY).'
      );
    }
    const installation = this.getUserInstallation(userId);
    if (!installation) {
      throw new Error('El usuario no tiene ninguna instalación de GitHub App vinculada.');
    }

    const nowMs = this.nowFn();
    const cached = this.tokenCache.get(userId);
    if (cached && cached.expiresAtMs - nowMs > GitHubAppBroker.RENEW_MARGIN_MS) {
      return {
        token: cached.token,
        expiresAt: new Date(cached.expiresAtMs).toISOString(),
        installation,
      };
    }

    const jwt = signGitHubAppJwt(this.appId, this.privateKeyPem, Math.floor(nowMs / 1000));
    const res = await this.fetchImpl(
      `${this.apiBase}/app/installations/${installation.installationId}/access_tokens`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
          repositories: [installation.repoName],
          permissions: { contents: 'write' },
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`GitHub App rechazó la emisión de token temporal (HTTP ${res.status}).`);
    }

    const body = (await res.json()) as { token?: string; expires_at?: string };
    if (!body.token || !body.expires_at) {
      throw new Error('Respuesta inválida de GitHub al emitir token de instalación.');
    }

    const expiresAtMs = Date.parse(body.expires_at);
    this.tokenCache.set(userId, {
      token: body.token,
      expiresAtMs: Number.isNaN(expiresAtMs) ? nowMs + 55 * 60 * 1000 : expiresAtMs,
    });

    return {
      token: body.token,
      expiresAt: body.expires_at,
      installation,
    };
  }

  /**
   * Revokes the cached installation token on GitHub (best effort) and unlinks the user.
   */
  async unlinkUserInstallation(userId: string): Promise<{ unlinked: boolean; tokenRevoked: boolean }> {
    const existing = this.getUserInstallation(userId);
    const cached = this.tokenCache.get(userId);
    this.tokenCache.delete(userId);

    let tokenRevoked = false;
    if (cached) {
      try {
        const res = await this.fetchImpl(`${this.apiBase}/installation/token`, {
          method: 'DELETE',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${cached.token}`,
            'X-GitHub-Api-Version': '2022-11-28',
          },
        });
        tokenRevoked = res.ok || res.status === 204;
      } catch {
        tokenRevoked = false;
      }
    }

    const del = this.db
      .prepare('DELETE FROM github_app_installations WHERE user_id = ?')
      .run(userId);

    return {
      unlinked: Boolean(existing) && Number(del.changes) > 0,
      tokenRevoked,
    };
  }

  close(): void {
    this.tokenCache.clear();
    this.db.close();
  }
}
