# Mission 01 — Security Audit Report

**Date:** 2026-12-26  
**Sources:** Agent D (Security Auditor), Independent Verification Reviewer  
**Scope:** Local static & runtime audit (no code or secrets transmitted to external services).

---

## 1. Verified Positive Controls (`Verified`)

- **Password & Session Hashing (`authService.ts`):** 16-byte random salt + `scryptSync` (64B) + `timingSafeEqual`; 256-bit random session tokens stored exclusively as SHA-256 hashes; `HttpOnly` cookies; ephemeral session cookies (no `Max-Age`) + 2h max / 15m idle timeouts in `public` mode.
- **CouchDB Boundary (`couchStore.ts`, `app.ts`):** CouchDB admin credentials never leave the API server; all sync queries enforce `ownerId === session.user.id`.
- **Security Headers & SW Isolation (`app.ts`, `vite.config.ts`):** `Cache-Control: no-store, no-cache, must-revalidate, private`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and Service Worker `NetworkOnly` on `/api/*`.
- **Secrets Scan (`git ls-files` + `git grep`):** Clean — zero real secrets, private keys, `.env`, or `.db` files tracked.

---

## 2. Open Security Findings & Remediation Status

| ID | Severity | Finding | Status | Remediation |
| --- | --- | --- | --- | --- |
| SEC-01 | **Critical (Transitive)** | `rxdb@16.21.1` pulls optional unused `mongodb`/`firebase`/`ws`/`ajv` packages flagged by `npm audit --omit=dev`. | **Open (Mitigated by non-use)** | Everlain never imports those connectors; upgrade to `rxdb@17.8.0` scheduled as Post-RC1 breaking migration. |
| SEC-02 | **High (Direct Dep)** | `@hono/node-server <= 1.19.17` tenía 4 avisos High (`GHSA-wc8c-qw6v-h7f6`, etc.). | **Verified (Fixed)** | Actualizado a `^1.19.18` (0 avisos High en dependencias directas). |
| SEC-03 | **High (Code)** | `LockScreen` PIN fijo en cadena vacía (`App.tsx:81`). | **Verified (Fixed)** | PIN configurable con hash SHA-256 salado (`LockScreen.tsx`), validado en `components.test.tsx`. |
| SEC-04 | **High (Code)** | `rateLimit.ts` confiaba en `X-Forwarded-For` sin `TRUST_PROXY` y crecía sin límite; `/api/sync/*` sin límite. | **Verified (Fixed)** | `TRUST_PROXY`, poda con tope `10,000` buckets y rate limit en `/api/sync/*`, verificado en `security.test.ts`. |
| SEC-05 | **High (Code)** | `csrf.ts` bloqueaba `Sec-Fetch-Site: cross-site` de Tauri antes de validar `trustedOrigins`. | **Verified (Fixed)** | Orígenes en lista blanca (`http://tauri.localhost`) permitidos explícitamente y verificados en `security.test.ts`. |
| SEC-06 | **Medium (Code)** | Fugas de privacidad en modo público (Regla 5): recarga en `'personal'`, `syncRef` obsoleto y auto-revocación en `AuthModal`. | **Verified (Fixed)** | Sesión verificada antes de abrir/sincronizar DB; recreación de `syncRef` + limpieza de estado UI/storage y auto-revocación en `App.tsx`/`AuthModal.tsx`. |
| SEC-07 | **Medium (Code)** | Payloads `/api/sync/*` sin validación/tope, `SECURE_COOKIES` fijo en Docker HTTP, contraseña CouchDB fallback en `index.ts` y bind `0.0.0.0`. | **Verified (Fixed)** | Validación JSON + tope 500 mutaciones (`413`), `SECURE_COOKIES` env var, fail-fast sin credenciales CouchDB y bind `HOST ?? 127.0.0.1`. |
| SEC-08 | **Low (Code)** | Canal lateral de tiempo en `login()` y sin límite superior de contraseña. | **Verified (Fixed)** | Verificación `scryptSync` dummy en correos desconocidos y máximo `256` caracteres en `authService.ts`. |
| SEC-09 | **Info (Documented)** | Local IndexedDB at-rest encryption is not implemented; visual lock is not disk encryption. | **Verified (Documented)** | Explicitly documented in `docs/SECURITY.md` and `LockScreen.tsx`. |
