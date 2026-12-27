import { describe, expect, it } from 'vitest';
import { createEverlainApp } from '../app.js';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') ?? '';
  return raw.split(';')[0] ?? '';
}

describe('Everlain API — Security, Auth, Sessions & Multi-Instance Sync/Conflicts', () => {
  it('enforces HttpOnly/SameSite cookies, no-cache headers, CSRF origin check, and session revocation', async () => {
    const { app } = createEverlainApp({ secureCookies: true });

    // Register user
    const regRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({
        email: 'owner@everlain.local',
        password: 'SuperSecurePassword123',
        name: 'Propietario',
        deviceMode: 'personal',
      }),
    });

    expect(regRes.status).toBe(201);
    expect(regRes.headers.get('cache-control')).toContain('no-store');
    const setCookieHeader = regRes.headers.get('set-cookie') ?? '';
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('Secure');
    expect(setCookieHeader).toContain('SameSite=Lax');

    const cookie = extractCookie(regRes);

    // Untrusted origin blocked by CSRF middleware
    const csrfRes = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        Cookie: cookie,
      },
    });
    expect(csrfRes.status).toBe(403);

    // Session works on /api/auth/me
    const meRes = await app.request('/api/auth/me', {
      headers: { Cookie: cookie },
    });
    const meBody = (await meRes.json()) as { authenticated: boolean; user: { email: string } };
    expect(meBody.authenticated).toBe(true);
    expect(meBody.user.email).toBe('owner@everlain.local');

    // Revoke all sessions on server
    const revokeRes = await app.request('/api/auth/sessions/revoke-all', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:5173',
        Cookie: cookie,
      },
    });
    expect(revokeRes.status).toBe(200);

    // Reusing old cookie after server revocation fails
    const afterRevoke = await app.request('/api/auth/me', {
      headers: { Cookie: cookie },
    });
    const afterBody = (await afterRevoke.json()) as { authenticated: boolean };
    expect(afterBody.authenticated).toBe(false);
  });

  it('issues ephemeral session cookies without Max-Age in public device mode', async () => {
    const { app } = createEverlainApp({ secureCookies: false });
    const regRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        email: 'pub@everlain.local',
        password: 'SuperSecurePassword123',
        name: 'PublicUser',
        deviceMode: 'public',
      }),
    });
    expect(regRes.status).toBe(201);
    const setCookieHeader = regRes.headers.get('set-cookie') ?? '';
    expect(setCookieHeader).not.toContain('Max-Age=');
  });

  it('enforces rate limiting on login attempts', async () => {
    const { app } = createEverlainApp({ authRateLimitMax: 2 });
    for (let i = 0; i < 2; i += 1) {
      const res = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ email: 'x@y.z', password: 'wrong' }),
      });
      expect(res.status).toBe(401);
    }
    const blocked = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'x@y.z', password: 'wrong' }),
    });
    expect(blocked.status).toBe(429);
  });

  it('syncs two independent clients, isolates users, preserves idempotency, and detects concurrent conflicts', async () => {
    const { app } = createEverlainApp();

    // Register User A
    const regA = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        email: 'usera@everlain.local',
        password: 'SuperSecurePassword123',
        name: 'User A',
        deviceMode: 'personal',
      }),
    });
    const cookieA = extractCookie(regA);

    // Register User B (to verify isolation)
    const regB = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        email: 'userb@everlain.local',
        password: 'SuperSecurePassword123',
        name: 'User B',
        deviceMode: 'personal',
      }),
    });
    const cookieB = extractCookie(regB);

    const noteDoc = {
      id: 'note-1',
      ownerId: 'local',
      categoryId: 'cat-1',
      subcategoryId: 'sub-1',
      content: 'alina.01 blue',
      comment: 'inicial',
      sortOrder: 0,
      revision: 0,
      createdAt: '2026-12-26T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
      _deleted: false,
    };

    // Device 1 pushes initial note (rev 0 -> rev 1)
    const push1 = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'mut-1',
            entityType: 'notes',
            doc: noteDoc,
            assumedMasterRevision: 0,
          },
        ],
      }),
    });
    const push1Body = (await push1.json()) as { results: Array<{ status: string; serverDoc: { revision: number } }> };
    expect(push1Body.results[0].status).toBe('accepted');
    expect(push1Body.results[0].serverDoc.revision).toBe(1);

    // Idempotent retry of mut-1 returns accepted rev 1 without conflict
    const retry1 = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'mut-1',
            entityType: 'notes',
            doc: noteDoc,
            assumedMasterRevision: 0,
          },
        ],
      }),
    });
    const retry1Body = (await retry1.json()) as { results: Array<{ status: string; serverDoc: { revision: number } }> };
    expect(retry1Body.results[0].status).toBe('accepted');
    expect(retry1Body.results[0].serverDoc.revision).toBe(1);

    // User B cannot pull User A's notes
    const pullB = await app.request('/api/sync/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieB },
      body: JSON.stringify({ checkpoints: { notes: 0 } }),
    });
    const pullBBody = (await pullB.json()) as { notes: { documents: unknown[] } };
    expect(pullBBody.notes.documents).toHaveLength(0);

    // Device 1 updates note to rev 2 while Device 2 is offline at rev 1
    const pushDev1 = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'mut-2',
            entityType: 'notes',
            doc: { ...noteDoc, content: 'alina.01 blue — editado en dispositivo 1' },
            assumedMasterRevision: 1,
          },
        ],
      }),
    });
    const pushDev1Body = (await pushDev1.json()) as { results: Array<{ status: string; serverDoc: { revision: number } }> };
    expect(pushDev1Body.results[0].status).toBe('accepted');
    expect(pushDev1Body.results[0].serverDoc.revision).toBe(2);

    // Device 2 reconnects and pushes stale assumedMasterRevision = 1 -> CONFLICT detected!
    const pushDev2 = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: cookieA },
      body: JSON.stringify({
        mutations: [
          {
            clientMutationId: 'mut-3',
            entityType: 'notes',
            doc: { ...noteDoc, content: 'alina.01 blue — editado en dispositivo 2' },
            assumedMasterRevision: 1,
          },
        ],
      }),
    });
    const pushDev2Body = (await pushDev2.json()) as {
      results: Array<{ status: string; serverDoc: { content: string; revision: number } }>;
    };
    expect(pushDev2Body.results[0].status).toBe('conflict');
    expect(pushDev2Body.results[0].serverDoc.revision).toBe(2);
    expect(pushDev2Body.results[0].serverDoc.content).toBe('alina.01 blue — editado en dispositivo 1');
  });
});
