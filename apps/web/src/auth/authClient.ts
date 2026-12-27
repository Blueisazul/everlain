import type { DeviceMode } from '@everlain/core';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthSessionInfo {
  id: string;
  userId: string;
  deviceMode: DeviceMode;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user: AuthUser | null;
  session: AuthSessionInfo | null;
}

export class EverlainAuthClient {
  constructor(private readonly baseUrl = '') {}

  async getSession(): Promise<AuthMeResponse> {
    try {
      const res = await fetch(`${this.baseUrl}/api/auth/me`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        return { authenticated: false, user: null, session: null };
      }
      return (await res.json()) as AuthMeResponse;
    } catch {
      return { authenticated: false, user: null, session: null };
    }
  }

  async signUp(input: {
    email: string;
    password: string;
    name: string;
    deviceMode: DeviceMode;
  }): Promise<AuthMeResponse> {
    const res = await fetch(`${this.baseUrl}/api/auth/register`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as AuthMeResponse & { error?: string };
    if (!res.ok) {
      throw new Error(body.error ?? 'Error al registrar cuenta.');
    }
    return body;
  }

  async signIn(input: {
    email: string;
    password: string;
    deviceMode: DeviceMode;
  }): Promise<AuthMeResponse> {
    const res = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as AuthMeResponse & { error?: string };
    if (!res.ok) {
      throw new Error(body.error ?? 'Credenciales inválidas.');
    }
    return body;
  }

  async signOut(): Promise<void> {
    await fetch(`${this.baseUrl}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
  }

  async listSessions(): Promise<AuthSessionInfo[]> {
    const res = await fetch(`${this.baseUrl}/api/auth/sessions`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { sessions: AuthSessionInfo[] };
    return body.sessions;
  }

  async revokeSession(sessionId: string): Promise<void> {
    await fetch(`${this.baseUrl}/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
  }

  async revokeAllSessions(): Promise<void> {
    await fetch(`${this.baseUrl}/api/auth/sessions/revoke-all`, {
      method: 'POST',
      credentials: 'include',
    });
  }
}
