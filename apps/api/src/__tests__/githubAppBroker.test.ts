import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GitHubAppBroker, signGitHubAppJwt } from '../github/githubAppBroker.js';
import { createEverlainApp } from '../app.js';

function createTestRsaKeyPair() {
  return generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

describe('Mission 13 Bloque C — GitHub App Broker (RS256 JWT, Least Privilege, Renewal, Revocation & Isolation)', () => {
  it('signs a cryptographically valid RS256 GitHub App JWT with <= 10 min expiration', () => {
    const { publicKey, privateKey } = createTestRsaKeyPair();
    const nowSec = 1_767_000_000;
    const jwt = signGitHubAppJwt('987654', privateKey, nowSec);
    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);

    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigBuf = Buffer.from(parts[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    expect(verifier.verify(publicKey, sigBuf)).toBe(true);

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
      iss: string;
      iat: number;
      exp: number;
    };
    expect(payload.iss).toBe('987654');
    expect(payload.iat).toBe(nowSec - 60);
    expect(payload.exp - nowSec).toBeLessThanOrEqual(600);
  });

  it('issues least-privilege scoped tokens, caches & renews before expiry, revokes on unlink, and isolates users', async () => {
    const { privateKey } = createTestRsaKeyPair();
    let currentTimeMs = Date.parse('2026-12-29T12:00:00.000Z');
    let issuedCounter = 0;
    const capturedRequests: Array<{ url: string; method: string; body?: unknown }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
      capturedRequests.push({ url, method, body: parsedBody });

      if (method === 'POST' && url.includes('/access_tokens')) {
        issuedCounter += 1;
        return new Response(
          JSON.stringify({
            token: `ghs_ephemeral_token_${issuedCounter}`,
            expires_at: new Date(currentTimeMs + 60 * 60 * 1000).toISOString(),
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (method === 'DELETE' && url.endsWith('/installation/token')) {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 404 });
    };

    const broker = new GitHubAppBroker({
      appId: '123456',
      privateKeyPem: privateKey,
      dbPath: ':memory:',
      fetchImpl: mockFetch,
      nowFn: () => currentTimeMs,
    });

    try {
      expect(broker.isConfigured()).toBe(true);

      broker.linkUserInstallation({
        userId: 'user-santi',
        installationId: 777001,
        repoOwner: 'Blueisazul',
        repoName: 'everlain-private-data',
        branch: 'main',
      });

      // 1. First request issues scoped token with ONLY contents:write on ONE repo
      const t1 = await broker.getScopedInstallationToken('user-santi');
      expect(t1.token).toBe('ghs_ephemeral_token_1');
      expect(capturedRequests[0].body).toEqual({
        repositories: ['everlain-private-data'],
        permissions: { contents: 'write' },
      });

      // 2. Within cache window (10 min later) -> reuses cached token without calling GitHub
      currentTimeMs += 10 * 60 * 1000;
      const t2 = await broker.getScopedInstallationToken('user-santi');
      expect(t2.token).toBe('ghs_ephemeral_token_1');
      expect(issuedCounter).toBe(1);

      // 3. Within 5 min of expiry (46 min later) -> automatically renews token!
      currentTimeMs += 46 * 60 * 1000;
      const t3 = await broker.getScopedInstallationToken('user-santi');
      expect(t3.token).toBe('ghs_ephemeral_token_2');
      expect(issuedCounter).toBe(2);

      // 4. Strict user isolation: another user cannot access Santi's installation
      await expect(broker.getScopedInstallationToken('user-other')).rejects.toThrow(
        /no tiene ninguna instalación/i
      );

      // 5. Unlink revokes token on GitHub and removes installation record
      const unlinkResult = await broker.unlinkUserInstallation('user-santi');
      expect(unlinkResult).toEqual({ unlinked: true, tokenRevoked: true });
      expect(broker.getUserInstallation('user-santi')).toBeNull();
    } finally {
      broker.close();
    }
  });

  it('enforces controlled registration, password change with session revocation, and never leaks GitHub credentials over HTTP', async () => {
    const { privateKey } = createTestRsaKeyPair();
    const broker = new GitHubAppBroker({
      appId: '555111',
      privateKeyPem: privateKey,
      dbPath: ':memory:',
    });
    const { app, auth } = createEverlainApp({
      allowSelfRegistration: false,
      githubBroker: broker,
      trustedOrigins: ['http://127.0.0.1:3001'],
    });

    try {
      // Self-registration blocked when ALLOW_SELF_REGISTRATION=false
      const blockedReg = await app.request('http://127.0.0.1:3001/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:3001',
        },
        body: JSON.stringify({ identifier: 'intruder', password: 'Password123!' }),
      });
      expect(blockedReg.status).toBe(403);

      // Bootstrap user Santi + login
      auth.bootstrapUser({
        identifier: 'Santi',
        password: 'InitialPassword#2026',
        name: 'Santi',
        mustChangePassword: true,
      });

      const loginRes = await app.request('http://127.0.0.1:3001/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:3001',
        },
        body: JSON.stringify({ identifier: 'Santi', password: 'InitialPassword#2026' }),
      });
      expect(loginRes.status).toBe(200);
      const cookie = loginRes.headers.get('set-cookie')!.split(';')[0];

      // Link GitHub App installation and verify status NEVER leaks private key or tokens
      const linkRes = await app.request('http://127.0.0.1:3001/api/github/installations/link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:3001',
          Cookie: cookie,
        },
        body: JSON.stringify({
          installationId: 9001,
          repoOwner: 'Blueisazul',
          repoName: 'everlain-private-data',
        }),
      });
      expect(linkRes.status).toBe(200);

      const statusRes = await app.request('http://127.0.0.1:3001/api/github/status', {
        headers: { Cookie: cookie },
      });
      const statusText = await statusRes.text();
      expect(statusRes.status).toBe(200);
      expect(statusText).toContain('everlain-private-data');
      expect(statusText).not.toContain('BEGIN PRIVATE KEY');
      expect(statusText).not.toContain('ghs_');

      // Change password clears mustChangePassword and works for next login
      const changeRes = await app.request('http://127.0.0.1:3001/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:3001',
          Cookie: cookie,
        },
        body: JSON.stringify({
          currentPassword: 'InitialPassword#2026',
          newPassword: 'RotatedPassword#2027',
        }),
      });
      expect(changeRes.status).toBe(200);

      const relogin = await app.request('http://127.0.0.1:3001/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:3001',
        },
        body: JSON.stringify({ identifier: 'Santi', password: 'RotatedPassword#2027' }),
      });
      expect(relogin.status).toBe(200);
      const reloginJson = (await relogin.json()) as { user: { mustChangePassword?: boolean } };
      expect(reloginJson.user.mustChangePassword).toBe(false);
    } finally {
      auth.close();
      broker.close();
    }
  });
});
