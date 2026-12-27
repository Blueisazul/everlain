import { describe, expect, it } from 'vitest';
import { createEverlainApp } from '../app.js';
import { EverlainAuthService } from '../auth/authService.js';

const ORIGIN = 'http://localhost:5173';

describe('Etapa 4 Auth Registration, JSON API Consistency & Santi Bootstrap', () => {
  it('registers with username ID or email, rejects duplicates with 409 JSON, and returns 404 JSON for unknown routes', async () => {
    const { app } = createEverlainApp({ authRateLimitMax: 50 });

    // Register with username ID
    const regRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        email: 'santi_test',
        password: 'TestPassword123!',
        name: 'Santi',
        deviceMode: 'personal',
      }),
    });
    expect(regRes.status).toBe(201);
    expect(regRes.headers.get('content-type')).toContain('application/json');
    const regBody = (await regRes.json()) as { authenticated: boolean; user: { email: string } };
    expect(regBody.authenticated).toBe(true);
    expect(regBody.user.email).toBe('santi_test');

    // Duplicate registration returns 409 JSON
    const dupRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        email: 'santi_test',
        password: 'TestPassword123!',
        name: 'Santi',
        deviceMode: 'personal',
      }),
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.headers.get('content-type')).toContain('application/json');

    // Wrong password returns 401 JSON
    const badLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        email: 'santi_test',
        password: 'WrongPassword999!',
        deviceMode: 'personal',
      }),
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.headers.get('content-type')).toContain('application/json');

    // Unknown endpoint returns 404 JSON (never HTML)
    const notFound = await app.request('/api/does-not-exist', { method: 'GET' });
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get('content-type')).toContain('application/json');
    const notFoundBody = (await notFound.json()) as { code: string; error: string };
    expect(notFoundBody.code).toBe('ENDPOINT_NOT_FOUND');
  });

  it('provisions personal account Santi idempotently using scrypt without overwriting existing credentials', () => {
    const auth = new EverlainAuthService({ dbPath: ':memory:' });
    try {
      const first = auth.bootstrapUser({
        identifier: 'Santi',
        password: 'EphemeralTestPass#2026',
        name: 'Santi',
        mustChangePassword: true,
      });
      expect(first.created).toBe(true);
      expect(first.user.email).toBe('santi');
      expect(first.user.mustChangePassword).toBe(true);

      // Idempotent second call must NOT overwrite password or duplicate account
      const second = auth.bootstrapUser({
        identifier: 'Santi',
        password: 'DifferentPassword#9999',
        name: 'Santi',
        mustChangePassword: false,
      });
      expect(second.created).toBe(false);
      expect(second.user.id).toBe(first.user.id);

      // Login works with original password and rejects the second one
      const loginOk = auth.login({
        email: 'Santi',
        password: 'EphemeralTestPass#2026',
        deviceMode: 'personal',
      });
      expect(loginOk.user.id).toBe(first.user.id);
      expect(loginOk.user.mustChangePassword).toBe(true);

      expect(() =>
        auth.login({
          email: 'Santi',
          password: 'DifferentPassword#9999',
          deviceMode: 'personal',
        })
      ).toThrow();
    } finally {
      auth.close();
    }
  });
});
