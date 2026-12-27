import type { DeviceMode } from '@everlain/core';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  mustChangePassword?: boolean;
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

export type ApiErrorCode =
  | 'HTML_RESPONSE'
  | 'API_UNREACHABLE'
  | 'ENDPOINT_NOT_FOUND'
  | 'INVALID_JSON'
  | 'HTTP_ERROR';

export class EverlainApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'EverlainApiError';
  }
}

/**
 * Validates Content-Type and HTTP status before parsing JSON so static HTML pages
 * (such as GitHub Pages 404 or SPA fallbacks) produce an actionable diagnostic error
 * instead of `Unexpected token '<', "<html>..." is not valid JSON`.
 */
export async function parseApiJsonResponse<T>(
  res: Response,
  endpoint: string,
  fallbackError: string
): Promise<T> {
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trimStart();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<HTML');

  if (looksLikeHtml) {
    const reason =
      res.status === 405
        ? `El servidor estático rechazó la petición POST en ${endpoint} con HTTP 405 (Method Not Allowed) y devolvió HTML.`
        : `El endpoint ${endpoint} devolvió HTML (HTTP ${res.status}) en lugar de JSON.`;
    throw new EverlainApiError(
      'HTML_RESPONSE',
      res.status,
      `${reason} GitHub Pages solo aloja la interfaz estática sin backend: puedes usar Everlain 100 % en modo local sin iniciar sesión, o configurar la URL de tu servidor Everlain API autohospedado en Configuración → Sincronización.`
    );
  }

  let parsed: (T & { error?: string }) | null = null;
  if (trimmed.length > 0) {
    if (!contentType.includes('application/json') && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
      throw new EverlainApiError(
        'INVALID_JSON',
        res.status,
        `Respuesta inesperada de la API en ${endpoint} (HTTP ${res.status}, tipo "${contentType || 'desconocido'}").`
      );
    }
    try {
      parsed = JSON.parse(rawText) as T & { error?: string };
    } catch {
      throw new EverlainApiError(
        'INVALID_JSON',
        res.status,
        `La API devolvió un cuerpo JSON inválido en ${endpoint} (HTTP ${res.status}).`
      );
    }
  }

  if (!res.ok) {
    if (res.status === 404) {
      throw new EverlainApiError(
        'ENDPOINT_NOT_FOUND',
        404,
        parsed?.error ?? `Endpoint de autenticación no encontrado (${endpoint}). Verifica la URL de tu API Everlain.`
      );
    }
    throw new EverlainApiError('HTTP_ERROR', res.status, parsed?.error ?? fallbackError);
  }

  if (parsed === null) {
    throw new EverlainApiError(
      'INVALID_JSON',
      res.status,
      `La API respondió sin contenido JSON en ${endpoint}.`
    );
  }

  return parsed;
}

async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new EverlainApiError(
      'API_UNREACHABLE',
      0,
      `No se pudo conectar con la API de Everlain (${url}). Comprueba que tu servidor autohospedado esté encendido y accesible, o continúa trabajando 100% offline.`
    );
  }
}

export class EverlainAuthClient {
  constructor(private readonly baseUrl = '') {}

  getBaseUrl(): string {
    return this.baseUrl;
  }

  async getSession(): Promise<AuthMeResponse> {
    try {
      const endpoint = `${this.baseUrl}/api/auth/me`;
      const res = await fetch(endpoint, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        return { authenticated: false, user: null, session: null };
      }
      return await parseApiJsonResponse<AuthMeResponse>(
        res,
        endpoint,
        'No se pudo verificar la sesión.'
      );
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
    const endpoint = `${this.baseUrl}/api/auth/register`;
    const res = await safeFetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(input),
    });
    return await parseApiJsonResponse<AuthMeResponse>(
      res,
      endpoint,
      'Error al registrar la cuenta.'
    );
  }

  async signIn(input: {
    email: string;
    password: string;
    deviceMode: DeviceMode;
  }): Promise<AuthMeResponse> {
    const endpoint = `${this.baseUrl}/api/auth/login`;
    const res = await safeFetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(input),
    });
    return await parseApiJsonResponse<AuthMeResponse>(
      res,
      endpoint,
      'Credenciales inválidas.'
    );
  }

  async signOut(): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Allow local sign-out even if API is currently unreachable
    }
  }

  async listSessions(): Promise<AuthSessionInfo[]> {
    try {
      const endpoint = `${this.baseUrl}/api/auth/sessions`;
      const res = await fetch(endpoint, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const body = await parseApiJsonResponse<{ sessions: AuthSessionInfo[] }>(
        res,
        endpoint,
        'No se pudieron consultar las sesiones.'
      );
      return body.sessions;
    } catch {
      return [];
    }
  }

  async revokeSession(sessionId: string): Promise<void> {
    await safeFetch(`${this.baseUrl}/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
  }

  async revokeAllSessions(): Promise<void> {
    await safeFetch(`${this.baseUrl}/api/auth/sessions/revoke-all`, {
      method: 'POST',
      credentials: 'include',
    });
  }
}
