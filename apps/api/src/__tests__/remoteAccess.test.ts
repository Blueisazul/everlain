import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEverlainApp } from '../app.js';
import { runBootstrapFromEnv } from '../scripts/bootstrapUser.js';
import { EverlainAuthService } from '../auth/authService.js';

describe('Mission 02 — Remote Access from GitHub Pages (CORS, CSRF, SameSite=None) & Bootstrap Path Parity', () => {
  it('supports cross-site HTTPS authentication from GitHub Pages origin and blocks untrusted origins', async () => {
    const pagesOrigin = 'https://blueisazul.github.io';
    const { app, auth } = createEverlainApp({
      trustedOrigins: [pagesOrigin, 'http://tauri.localhost'],
      secureCookies: true,
      cookieSameSite: 'None',
      authRateLimitMax: 50,
    });

    auth.bootstrapUser({
      identifier: 'Santi',
      password: 'RemoteTestPass#2026',
      name: 'Santi',
      mustChangePassword: true,
    });

    // Authorized GitHub Pages origin succeeds with SameSite=None; Secure; HttpOnly cookie
    const loginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: pagesOrigin,
      },
      body: JSON.stringify({
        email: 'Santi',
        password: 'RemoteTestPass#2026',
        deviceMode: 'personal',
      }),
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get('access-control-allow-origin')).toBe(pagesOrigin);
    expect(loginRes.headers.get('access-control-allow-credentials')).toBe('true');
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('everlain_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=None');

    // Logout clears cookie with matching attributes
    const logoutRes = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: { Origin: pagesOrigin, Cookie: setCookie.split(';')[0] },
    });
    expect(logoutRes.status).toBe(200);
    const clearCookie = logoutRes.headers.get('set-cookie') ?? '';
    expect(clearCookie).toContain('SameSite=None');
    expect(clearCookie).toContain('Secure');

    // Untrusted origin is rejected by CSRF protection
    const evilRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://untrusted.example.invalid',
      },
      body: JSON.stringify({
        email: 'Santi',
        password: 'RemoteTestPass#2026',
        deviceMode: 'personal',
      }),
    });
    expect(evilRes.status).toBe(403);
  });

  it('provisions Santi in the exact default everlain-auth.db path shared with apps/api/src/index.ts', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'everlain-m02-'));
    try {
      const first = runBootstrapFromEnv({
        EVERLAIN_DATA_DIR: tempDir,
        EVERLAIN_BOOTSTRAP_USER: 'Santi',
        EVERLAIN_BOOTSTRAP_PASSWORD: 'TempBootstrapPass#2026',
        EVERLAIN_MUST_CHANGE_PASSWORD: 'true',
      });
      expect(first.created).toBe(true);
      expect(first.dbPath.replace(/\\/g, '/')).toContain('everlain-auth.db');
      expect(first.mustChangePassword).toBe(true);

      // Idempotent second run
      const second = runBootstrapFromEnv({
        EVERLAIN_DATA_DIR: tempDir,
        EVERLAIN_BOOTSTRAP_USER: 'Santi',
        EVERLAIN_BOOTSTRAP_PASSWORD: 'AnotherPass#9999',
      });
      expect(second.created).toBe(false);

      // Verify apps/api can authenticate against that exact SQLite file
      const auth = new EverlainAuthService({ dbPath: first.dbPath });
      try {
        const loggedIn = auth.login({
          email: 'Santi',
          password: 'TempBootstrapPass#2026',
          deviceMode: 'personal',
        });
        expect(loggedIn.user.email).toBe('santi');
      } finally {
        auth.close();
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
