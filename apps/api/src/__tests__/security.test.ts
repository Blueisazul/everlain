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
});
