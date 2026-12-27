import type { MiddlewareHandler } from 'hono';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createCsrfMiddleware(trustedOrigins: string[]): MiddlewareHandler {
  const allowed = new Set(trustedOrigins.map((o) => o.replace(/\/$/, '')));

  return async (c, next) => {
    if (MUTATING_METHODS.has(c.req.method)) {
      const origin = c.req.header('origin');
      const secFetchSite = c.req.header('sec-fetch-site');

      if (origin !== undefined) {
        const normalized = origin.trim().replace(/\/$/, '');
        if (!normalized || !allowed.has(normalized)) {
          return c.json({ error: 'Origen no autorizado (CSRF).' }, 403);
        }
        // Explicitly allow-listed Origin (including Tauri http://tauri.localhost) is permitted
        await next();
        return;
      }

      if (secFetchSite && secFetchSite === 'cross-site') {
        return c.json({ error: 'Solicitud cross-site bloqueada por protección CSRF.' }, 403);
      }
    }
    await next();
  };
}
