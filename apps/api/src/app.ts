import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type {
  Category,
  DeviceMode,
  Note,
  Subcategory,
  SyncPullRequest,
  SyncPushRequest,
} from '@everlain/core';
import { EverlainAuthService, type AuthServiceOptions } from './auth/authService.js';
import { GitHubAppBroker } from './github/githubAppBroker.js';
import { createCsrfMiddleware } from './middleware/csrf.js';
import { createRateLimitMiddleware } from './middleware/rateLimit.js';
import type { SyncStoreAdapter } from './sync/types.js';
import { SqliteSyncStore } from './sync/sqliteStore.js';

export const SESSION_COOKIE_NAME = 'everlain_session';

export interface CreateAppOptions {
  authService?: EverlainAuthService;
  authOptions?: AuthServiceOptions;
  syncStore?: SyncStoreAdapter;
  githubBroker?: GitHubAppBroker;
  allowSelfRegistration?: boolean;
  trustedOrigins?: string[];
  secureCookies?: boolean;
  cookieSameSite?: 'Lax' | 'None' | 'Strict';
  authRateLimitMax?: number;
}

export function createEverlainApp(options: CreateAppOptions = {}) {
  const app = new Hono();
  const auth = options.authService ?? new EverlainAuthService(options.authOptions);
  const syncStore = options.syncStore ?? new SqliteSyncStore(':memory:');
  const githubBroker = options.githubBroker ?? new GitHubAppBroker();
  const allowSelfRegistration =
    options.allowSelfRegistration ??
    (process.env.ALLOW_SELF_REGISTRATION !== undefined
      ? process.env.ALLOW_SELF_REGISTRATION === 'true'
      : true);
  const secureCookies =
    options.secureCookies ??
    (process.env.SECURE_COOKIES !== undefined
      ? process.env.SECURE_COOKIES === 'true'
      : process.env.NODE_ENV === 'production');
  const envSameSite = (process.env.COOKIE_SAME_SITE ?? '').toLowerCase();
  const cookieSameSite: 'Lax' | 'None' | 'Strict' =
    options.cookieSameSite ??
    (envSameSite === 'none' && secureCookies
      ? 'None'
      : envSameSite === 'strict'
        ? 'Strict'
        : 'Lax');
  const trustedOrigins = options.trustedOrigins ?? [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://tauri.localhost',
    'https://tauri.localhost',
    'tauri://localhost',
  ];

  // Strict allow-listed CORS for web/Tauri trusted origins with credentials
  const allowedOriginSet = new Set(trustedOrigins.map((o) => o.replace(/\/$/, '')));
  app.use(
    '/api/*',
    cors({
      origin: (origin) => (origin && allowedOriginSet.has(origin.replace(/\/$/, '')) ? origin : ''),
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Accept'],
    })
  );

  // Security headers + strict no-cache for private API responses
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    c.header('Pragma', 'no-cache');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  // CSRF Origin & Fetch Metadata validation
  app.use('/api/*', createCsrfMiddleware(trustedOrigins));

  // Strict rate limit for auth endpoints
  app.use(
    '/api/auth/login',
    createRateLimitMiddleware({
      windowMs: 60_000,
      max: options.authRateLimitMax ?? 10,
      keyPrefix: 'auth-login',
    })
  );
  app.use(
    '/api/auth/register',
    createRateLimitMiddleware({
      windowMs: 60_000,
      max: options.authRateLimitMax ?? 10,
      keyPrefix: 'auth-register',
    })
  );
  app.use(
    '/api/sync/*',
    createRateLimitMiddleware({
      windowMs: 60_000,
      max: 120,
      keyPrefix: 'sync',
    })
  );

  // Healthcheck
  app.get('/api/health', (c) => {
    return c.json({
      status: 'ok',
      service: 'everlain-api',
      allowSelfRegistration,
      githubBrokerConfigured: githubBroker.isConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  const applySessionCookie = (c: Context, token: string, deviceMode: DeviceMode) => {
    setCookie(c, SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: secureCookies,
      sameSite: cookieSameSite,
      path: '/',
      // Public/shared device: session cookie without Max-Age (cleared when browser closes)
      ...(deviceMode === 'personal' ? { maxAge: 7 * 24 * 60 * 60 } : {}),
    });
  };

  const clearSessionCookie = (c: Context) => {
    deleteCookie(c, SESSION_COOKIE_NAME, {
      path: '/',
      secure: secureCookies,
      sameSite: cookieSameSite,
    });
  };

  // Auth routes
  app.post('/api/auth/register', async (c) => {
    if (!allowSelfRegistration) {
      return c.json(
        {
          error:
            'El registro público está desactivado en este servidor personal. Crea cuentas mediante el script administrativo bootstrap:user.',
          code: 'REGISTRATION_DISABLED',
        },
        403
      );
    }
    let body: {
      email?: string;
      identifier?: string;
      password?: string;
      name?: string;
      deviceMode?: DeviceMode;
    };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Cuerpo JSON inválido en la solicitud de registro.' }, 400);
    }

    try {
      const deviceMode: DeviceMode = body.deviceMode === 'public' ? 'public' : 'personal';
      const { user, session, token } = auth.register({
        email: body.email ?? body.identifier ?? '',
        password: body.password ?? '',
        name: body.name ?? '',
        deviceMode,
      });
      applySessionCookie(c, token, deviceMode);
      return c.json({ authenticated: true, user, session }, 201);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al registrar.';
      const status = message.includes('Ya existe una cuenta') ? 409 : 400;
      return c.json({ error: message }, status);
    }
  });

  app.post('/api/auth/login', async (c) => {
    let body: {
      email?: string;
      identifier?: string;
      password?: string;
      deviceMode?: DeviceMode;
    };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Cuerpo JSON inválido en la solicitud de inicio de sesión.' }, 400);
    }

    try {
      const deviceMode: DeviceMode = body.deviceMode === 'public' ? 'public' : 'personal';
      const { user, session, token } = auth.login({
        email: body.email ?? body.identifier ?? '',
        password: body.password ?? '',
        deviceMode,
      });
      applySessionCookie(c, token, deviceMode);
      return c.json({ authenticated: true, user, session });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Credenciales inválidas.' }, 401);
    }
  });

  app.get('/api/auth/me', (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) {
      return c.json({ authenticated: false, user: null, session: null });
    }
    return c.json({ authenticated: true, user: verified.user, session: verified.session });
  });

  app.post('/api/auth/logout', (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    auth.revokeSessionByToken(token);
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

  app.get('/api/auth/sessions', (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);
    return c.json({ sessions: auth.listUserSessions(verified.user.id) });
  });

  app.delete('/api/auth/sessions/:id', (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);
    const sessionId = c.req.param('id');
    const revoked = auth.revokeSessionById(verified.user.id, sessionId);
    if (sessionId === verified.session.id) {
      clearSessionCookie(c);
    }
    return c.json({ ok: revoked });
  });

  app.post('/api/auth/sessions/revoke-all', (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);
    auth.revokeAllSessions(verified.user.id);
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

  app.post('/api/auth/change-password', async (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);
    let body: { currentPassword?: string; newPassword?: string };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Cuerpo JSON inválido.' }, 400);
    }
    try {
      auth.changePassword({
        userId: verified.user.id,
        currentPassword: body.currentPassword ?? '',
        newPassword: body.newPassword ?? '',
        keepSessionId: verified.session.id,
      });
      return c.json({ ok: true });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.' },
        400
      );
    }
  });

  // GitHub App Broker routes (server-side only; private key & tokens NEVER leave backend)
  app.get('/api/github/status', (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);
    const installation = githubBroker.getUserInstallation(verified.user.id);
    return c.json({
      configured: githubBroker.isConfigured(),
      linked: Boolean(installation),
      installation: installation
        ? {
            installationId: installation.installationId,
            repoOwner: installation.repoOwner,
            repoName: installation.repoName,
            branch: installation.branch,
            updatedAt: installation.updatedAt,
          }
        : null,
    });
  });

  app.post('/api/github/installations/link', async (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);
    let body: { installationId?: number; repoOwner?: string; repoName?: string; branch?: string };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Cuerpo JSON inválido.' }, 400);
    }
    try {
      const linked = githubBroker.linkUserInstallation({
        userId: verified.user.id,
        installationId: Number(body.installationId),
        repoOwner: body.repoOwner ?? '',
        repoName: body.repoName ?? '',
        branch: body.branch,
      });
      return c.json({ linked: true, installation: linked });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Error al vincular instalación.' },
        400
      );
    }
  });

  app.post('/api/github/installations/unlink', async (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);
    const result = await githubBroker.unlinkUserInstallation(verified.user.id);
    return c.json({ ok: true, ...result });
  });

  // Sync Gateway routes (strictly authorized per authenticated user)
  app.post('/api/sync/pull', async (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);

    let body: SyncPullRequest;
    try {
      body = (await c.req.json()) as SyncPullRequest;
    } catch {
      return c.json({ error: 'Cuerpo JSON inválido.' }, 400);
    }
    if (!body || typeof body !== 'object') {
      return c.json({ error: 'Solicitud de sincronización inválida.' }, 400);
    }

    const limit = typeof body.limit === 'number' ? Math.max(1, Math.min(body.limit, 500)) : 200;
    const ownerId = verified.user.id;

    const [categories, subcategories, notes] = await Promise.all([
      syncStore.pull(ownerId, 'categories', Number(body.checkpoints?.categories ?? 0) || 0, limit),
      syncStore.pull(ownerId, 'subcategories', Number(body.checkpoints?.subcategories ?? 0) || 0, limit),
      syncStore.pull(ownerId, 'notes', Number(body.checkpoints?.notes ?? 0) || 0, limit),
    ]);

    return c.json({
      categories: categories as { documents: Category[]; checkpoint: number; hasMore: boolean },
      subcategories: subcategories as { documents: Subcategory[]; checkpoint: number; hasMore: boolean },
      notes: notes as { documents: Note[]; checkpoint: number; hasMore: boolean },
      serverTime: new Date().toISOString(),
    });
  });

  app.post('/api/sync/push', async (c) => {
    const token = getCookie(c, SESSION_COOKIE_NAME);
    const verified = auth.verifySession(token);
    if (!verified) return c.json({ error: 'No autenticado.' }, 401);

    let body: SyncPushRequest;
    try {
      body = (await c.req.json()) as SyncPushRequest;
    } catch {
      return c.json({ error: 'Cuerpo JSON inválido.' }, 400);
    }
    if (!body || !Array.isArray(body.mutations)) {
      return c.json({ error: 'El campo "mutations" debe ser un arreglo.' }, 400);
    }
    if (body.mutations.length > 500) {
      return c.json({ error: 'Lote de sincronización excede el máximo permitido (500).' }, 413);
    }

    const results = await syncStore.push(verified.user.id, body.mutations);

    return c.json({
      results,
      serverTime: new Date().toISOString(),
    });
  });

  // Strict JSON responses for unknown endpoints and unhandled errors (never HTML)
  app.notFound((c) => {
    return c.json(
      {
        error: `Endpoint de API no encontrado (${c.req.method} ${c.req.path}).`,
        code: 'ENDPOINT_NOT_FOUND',
      },
      404
    );
  });

  app.onError((err, c) => {
    return c.json(
      {
        error: err instanceof Error ? err.message : 'Error interno del servidor.',
        code: 'INTERNAL_SERVER_ERROR',
      },
      500
    );
  });

  return { app, auth, syncStore };
}
