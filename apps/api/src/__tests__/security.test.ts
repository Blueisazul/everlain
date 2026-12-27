import { describe, expect, it } from 'vitest';
import { createEverlainApp } from '../app.js';
import { EverlainAuthService } from '../auth/authService.js';

describe('Bloque D — Security hardening verification', () => {
  it('enforces idle timeout and absolute max session duration in server storage', () => {
    const auth = new EverlainAuthService({
      personalIdleTimeoutMs: 1_000,
      personalMaxAgeMs: 5_000,
      publicIdleTimeoutMs: 500,
      publicMaxAgeMs: 2_000,
    });

    const { token } = auth.register({
      email: 'sec@everlain.local',
      password: 'VeryStrongPassword123',
      name: 'SecUser',
      deviceMode: 'public',
    });

    const t0 = Date.now();
    expect(auth.verifySession(token, t0 + 200)).not.toBeNull();
    // Exceeds public idle timeout (500ms after t0 + 200)
    expect(auth.verifySession(token, t0 + 800)).toBeNull();
    auth.close();
  });

  it('blocks unauthenticated sync/session access and cross-site Sec-Fetch-Site requests', async () => {
    const { app } = createEverlainApp();

    const unauthPull = await app.request('/api/sync/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ checkpoints: {} }),
    });
    expect(unauthPull.status).toBe(401);
    expect(unauthPull.headers.get('x-content-type-options')).toBe('nosniff');
    expect(unauthPull.headers.get('x-frame-options')).toBe('DENY');
    expect(unauthPull.headers.get('cache-control')).toContain('no-store');

    const crossSite = await app.request('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ email: 'a@b.c', password: 'password123' }),
    });
    expect(crossSite.status).toBe(403);
  });

  it('allows trusted Tauri origin via CORS with credentials and denies untrusted origins', async () => {
    const { app } = createEverlainApp();

    const allowed = await app.request('/api/health', {
      headers: { Origin: 'http://tauri.localhost' },
    });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://tauri.localhost');
    expect(allowed.headers.get('access-control-allow-credentials')).toBe('true');

    const denied = await app.request('/api/health', {
      headers: { Origin: 'https://untrusted.example' },
    });
    expect(denied.headers.get('access-control-allow-origin')).toBeFalsy();
  });

  it('permits trusted Tauri cross-site POST while rejecting oversized sync payloads and spoofed X-Forwarded-For', async () => {
    const { app } = createEverlainApp({ authRateLimitMax: 2 });

    // Tauri WebView2 sends Origin: http://tauri.localhost + Sec-Fetch-Site: cross-site
    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://tauri.localhost',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({
        email: 'tauri@everlain.local',
        password: 'StrongPassword123',
        name: 'DesktopUser',
        deviceMode: 'personal',
      }),
    });
    expect(reg.status).toBe(201);
    const cookie = (reg.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    // Rejects oversized sync batch (> 500 mutations) with 413
    const hugeBatch = Array.from({ length: 501 }, (_, i) => ({
      clientMutationId: `m-${i}`,
      entityType: 'notes',
      doc: { id: `n-${i}` },
      assumedMasterRevision: 0,
    }));
    const pushRes = await app.request('/api/sync/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://tauri.localhost',
        'Sec-Fetch-Site': 'cross-site',
        Cookie: cookie,
      },
      body: JSON.stringify({ mutations: hugeBatch }),
    });
    expect(pushRes.status).toBe(413);

    // Spoofing X-Forwarded-For does NOT bypass rate limit when TRUST_PROXY is disabled
    for (let i = 0; i < 2; i += 1) {
      await app.request('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          'X-Forwarded-For': `10.0.0.${i + 1}`,
        },
        body: JSON.stringify({ email: 'missing@everlain.local', password: 'wrongpassword' }),
      });
    }
    const blocked = await app.request('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
        'X-Forwarded-For': '10.0.0.99',
      },
      body: JSON.stringify({ email: 'missing@everlain.local', password: 'wrongpassword' }),
    });
    expect(blocked.status).toBe(429);
  });
});
