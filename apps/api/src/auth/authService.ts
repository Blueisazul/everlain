import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { DeviceMode } from '@everlain/core';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  mustChangePassword?: boolean;
}

export interface SessionRecord {
  id: string;
  userId: string;
  deviceMode: DeviceMode;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface AuthServiceOptions {
  dbPath?: string;
  personalMaxAgeMs?: number;
  personalIdleTimeoutMs?: number;
  publicMaxAgeMs?: number;
  publicIdleTimeoutMs?: number;
}

const MAX_PASSWORD_LENGTH = 256;
const USERNAME_PATTERN = /^[a-z0-9._-]{3,64}$/;
const DUMMY_PASSWORD_HASH =
  '00000000000000000000000000000000:' + '0'.repeat(128);

export function isValidAccountIdentifier(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.includes('@')) {
    const parts = normalized.split('@');
    return parts.length === 2 && parts[0].length > 0 && parts[1].includes('.');
  }
  return USERNAME_PATTERN.test(normalized);
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class EverlainAuthService {
  private readonly db: DatabaseSync;
  private readonly personalMaxAgeMs: number;
  private readonly personalIdleTimeoutMs: number;
  private readonly publicMaxAgeMs: number;
  private readonly publicIdleTimeoutMs: number;

  constructor(options: AuthServiceOptions = {}) {
    this.db = new DatabaseSync(options.dbPath ?? ':memory:');
    this.personalMaxAgeMs = options.personalMaxAgeMs ?? 7 * 24 * 60 * 60 * 1000; // 7 days
    this.personalIdleTimeoutMs = options.personalIdleTimeoutMs ?? 24 * 60 * 60 * 1000; // 24 hours
    this.publicMaxAgeMs = options.publicMaxAgeMs ?? 2 * 60 * 60 * 1000; // 2 hours
    this.publicIdleTimeoutMs = options.publicIdleTimeoutMs ?? 15 * 60 * 1000; // 15 minutes

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        must_change_password INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        device_mode TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_active_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    `);

    // Backward-compatible column check for existing SQLite databases
    const columns = this.db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    if (!columns.some((col) => col.name === 'must_change_password')) {
      this.db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;');
    }
  }

  bootstrapUser(input: {
    identifier: string;
    password: string;
    name?: string;
    mustChangePassword?: boolean;
  }): { created: boolean; user: UserRecord } {
    const normalizedId = input.identifier.trim().toLowerCase();
    const displayName = (input.name ?? input.identifier).trim();
    if (!isValidAccountIdentifier(normalizedId)) {
      throw new Error('Identificador de usuario o correo inválido.');
    }
    if (!input.password || input.password.length < 8) {
      throw new Error('La contraseña debe tener al menos 8 caracteres.');
    }
    if (input.password.length > MAX_PASSWORD_LENGTH) {
      throw new Error(`La contraseña no puede superar los ${MAX_PASSWORD_LENGTH} caracteres.`);
    }

    const existing = this.db
      .prepare(
        'SELECT id, email, name, created_at, must_change_password FROM users WHERE email = ?'
      )
      .get(normalizedId) as
      | {
          id: string;
          email: string;
          name: string;
          created_at: string;
          must_change_password: number;
        }
      | undefined;

    if (existing) {
      return {
        created: false,
        user: {
          id: existing.id,
          email: existing.email,
          name: existing.name,
          createdAt: existing.created_at,
          mustChangePassword: existing.must_change_password === 1,
        },
      };
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);
    const mustChange = input.mustChangePassword ? 1 : 0;

    this.db
      .prepare(
        'INSERT INTO users (id, email, name, password_hash, created_at, must_change_password) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, normalizedId, displayName, passwordHash, now, mustChange);

    return {
      created: true,
      user: {
        id,
        email: normalizedId,
        name: displayName,
        createdAt: now,
        mustChangePassword: mustChange === 1,
      },
    };
  }

  register(input: {
    email: string;
    password: string;
    name: string;
    deviceMode: DeviceMode;
  }): { user: UserRecord; session: SessionRecord; token: string } {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    if (!isValidAccountIdentifier(email)) {
      throw new Error('Usuario o correo electrónico inválido (usa un correo o un ID de 3–64 caracteres).');
    }
    if (!name) {
      throw new Error('El nombre es obligatorio.');
    }
    if (!input.password || input.password.length < 8) {
      throw new Error('La contraseña debe tener al menos 8 caracteres.');
    }
    if (input.password.length > MAX_PASSWORD_LENGTH) {
      throw new Error(`La contraseña no puede superar los ${MAX_PASSWORD_LENGTH} caracteres.`);
    }

    const existing = this.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined;
    if (existing) {
      throw new Error('Ya existe una cuenta registrada con ese identificador.');
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);

    this.db
      .prepare(
        'INSERT INTO users (id, email, name, password_hash, created_at, must_change_password) VALUES (?, ?, ?, ?, ?, 0)'
      )
      .run(id, email, name, passwordHash, now);

    const user: UserRecord = { id, email, name, createdAt: now, mustChangePassword: false };
    const { session, token } = this.createSession(user.id, input.deviceMode);
    return { user, session, token };
  }

  login(input: {
    email: string;
    password: string;
    deviceMode: DeviceMode;
  }): { user: UserRecord; session: SessionRecord; token: string } {
    const email = input.email.trim().toLowerCase();
    const row = this.db
      .prepare(
        'SELECT id, email, name, password_hash, created_at, must_change_password FROM users WHERE email = ?'
      )
      .get(email) as
      | {
          id: string;
          email: string;
          name: string;
          password_hash: string;
          created_at: string;
          must_change_password: number;
        }
      | undefined;

    if (!input.password || input.password.length > MAX_PASSWORD_LENGTH) {
      throw new Error('Credenciales inválidas.');
    }
    if (!row) {
      // Mitigate account-existence timing side-channel
      verifyPassword(input.password, DUMMY_PASSWORD_HASH);
      throw new Error('Credenciales inválidas.');
    }
    if (!verifyPassword(input.password, row.password_hash)) {
      throw new Error('Credenciales inválidas.');
    }

    const user: UserRecord = {
      id: row.id,
      email: row.email,
      name: row.name,
      createdAt: row.created_at,
      mustChangePassword: row.must_change_password === 1,
    };
    const { session, token } = this.createSession(user.id, input.deviceMode);
    return { user, session, token };
  }

  private createSession(
    userId: string,
    deviceMode: DeviceMode
  ): { session: SessionRecord; token: string } {
    const id = randomUUID();
    const token = randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(token);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const maxAge = deviceMode === 'public' ? this.publicMaxAgeMs : this.personalMaxAgeMs;
    const expiresAt = new Date(nowMs + maxAge).toISOString();

    this.db
      .prepare(
        `INSERT INTO sessions (id, token_hash, user_id, device_mode, created_at, last_active_at, expires_at, revoked)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(id, tokenHash, userId, deviceMode, now, now, expiresAt);

    return {
      token,
      session: {
        id,
        userId,
        deviceMode,
        createdAt: now,
        lastActiveAt: now,
        expiresAt,
        revoked: false,
      },
    };
  }

  verifySession(
    token: string | undefined,
    nowMs = Date.now()
  ): { user: UserRecord; session: SessionRecord } | null {
    if (!token) return null;
    const tokenHash = hashSessionToken(token);
    const row = this.db
      .prepare(
        `SELECT s.id, s.user_id, s.device_mode, s.created_at, s.last_active_at, s.expires_at, s.revoked,
                u.email, u.name, u.created_at AS user_created_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          id: string;
          user_id: string;
          device_mode: DeviceMode;
          created_at: string;
          last_active_at: string;
          expires_at: string;
          revoked: number;
          email: string;
          name: string;
          user_created_at: string;
        }
      | undefined;

    if (!row || row.revoked === 1) return null;

    const expiresMs = Date.parse(row.expires_at);
    const lastActiveMs = Date.parse(row.last_active_at);
    const idleLimit =
      row.device_mode === 'public' ? this.publicIdleTimeoutMs : this.personalIdleTimeoutMs;

    if (nowMs >= expiresMs || nowMs - lastActiveMs >= idleLimit) {
      this.db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(row.id);
      return null;
    }

    const updatedActiveAt = new Date(nowMs).toISOString();
    this.db
      .prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?')
      .run(updatedActiveAt, row.id);

    return {
      user: {
        id: row.user_id,
        email: row.email,
        name: row.name,
        createdAt: row.user_created_at,
      },
      session: {
        id: row.id,
        userId: row.user_id,
        deviceMode: row.device_mode,
        createdAt: row.created_at,
        lastActiveAt: updatedActiveAt,
        expiresAt: row.expires_at,
        revoked: false,
      },
    };
  }

  revokeSessionByToken(token: string | undefined): void {
    if (!token) return;
    const tokenHash = hashSessionToken(token);
    this.db.prepare('UPDATE sessions SET revoked = 1 WHERE token_hash = ?').run(tokenHash);
  }

  revokeSessionById(userId: string, sessionId: string): boolean {
    const result = this.db
      .prepare('UPDATE sessions SET revoked = 1 WHERE id = ? AND user_id = ?')
      .run(sessionId, userId);
    return Number(result.changes) > 0;
  }

  revokeAllSessions(userId: string): void {
    this.db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(userId);
  }

  /**
   * Verifies the user's current password in constant time, hashes the new password
   * with scrypt + fresh salt, clears `must_change_password`, and revokes all other sessions.
   */
  changePassword(input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    keepSessionId?: string;
  }): void {
    if (!input.newPassword || input.newPassword.length < 8) {
      throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
    }
    if (input.newPassword.length > MAX_PASSWORD_LENGTH) {
      throw new Error('La nueva contraseña excede la longitud máxima permitida.');
    }
    const row = this.db
      .prepare('SELECT id, password_hash FROM users WHERE id = ?')
      .get(input.userId) as { id: string; password_hash: string } | undefined;
    if (!row || !verifyPassword(input.currentPassword, row.password_hash)) {
      throw new Error('La contraseña actual es incorrecta.');
    }
    const nextHash = hashPassword(input.newPassword);
    this.db
      .prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(nextHash, input.userId);
    if (input.keepSessionId) {
      this.db
        .prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ? AND id != ?')
        .run(input.userId, input.keepSessionId);
    } else {
      this.revokeAllSessions(input.userId);
    }
  }

  listUserSessions(userId: string): SessionRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, user_id, device_mode, created_at, last_active_at, expires_at, revoked
         FROM sessions
         WHERE user_id = ? AND revoked = 0
         ORDER BY created_at DESC`
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      device_mode: DeviceMode;
      created_at: string;
      last_active_at: string;
      expires_at: string;
      revoked: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      deviceMode: r.device_mode,
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at,
      expiresAt: r.expires_at,
      revoked: r.revoked === 1,
    }));
  }

  close(): void {
    this.db.close();
  }
}
