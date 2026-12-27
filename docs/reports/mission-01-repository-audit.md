# Mission 01 — Repository & Architecture Audit Report

**Date:** 2026-12-26  
**Sources:** Agent A (Repository Explorer), Agent B (Architecture Auditor), Independent Verification Reviewer  
**Specifications audited against:** NT-01, NT-02, `AGENTS.md`, `docs/DECISIONS.md`

---

## 1. Repository & Git State (`Verified`)

| Check | Status | Evidence |
| --- | --- | --- |
| Branch & tracking | **Verified** | `main` tracking `origin/main` (`https://github.com/Blueisazul/everlain`) |
| Working tree (at audit start) | **Verified** | Clean (`nothing to commit, working tree clean`) |
| Local vs. Remote divergence | **Incomplete (unpushed)** | `origin/main` is at `7aaaa5a` (`Initial commit`, 1 file: `README.md`). Local `main` is **4 commits ahead / 0 behind** (`8616c92`, `7476d35`, `6848062`, `d446633`; 77 files changed, +22,830 / -1 lines). |
| Monorepo workspaces | **Verified** | `npm workspaces`: `packages/core` (`@everlain/core`), `apps/web` (`@everlain/web` + `src-tauri`), `apps/api` (`@everlain/api`). |
| Zero-cost / 100% OSS compliance | **Verified** | Zero paid dependencies, zero commercial APIs, zero RxDB premium plugins (`better-auth` removed in NT-02). |
| CI / Automation (`.github/workflows/`) | **Incomplete** | `.github/` directory does not exist at audit time. |

---

## 2. Architecture Verification Against NT-01 & NT-02

| Component | Status | Evidence & Notes |
| --- | --- | --- |
| `@everlain/core` (hierarchy, importer, MiniSearch, display, backup) | **Verified** | Full implementation in `packages/core/src/*` with 12/12 passing tests including 5,000-note benchmark (`145 ms`). |
| RxDB + Dexie (`personal`) & Memory (`public`) | **Verified** | `apps/web/src/db/database.ts` opens 5 collections (`categories`, `subcategories`, `notes`, `conflicts`, `pending_mutations`), within RxDB's free 13-collection cap. |
| Self-hosted API (`Hono` + `EverlainAuthService`) | **Verified** | `apps/api/src/auth/authService.ts` (`node:sqlite` + `scryptSync`/`timingSafeEqual`, ADR-007) + `SqliteSyncStore` + `CouchDbSyncStore` (Mango index `idx_everlain_sync_pull`, `_rev` 409, `clientMutationId`). |
| PWA Service Worker privacy | **Verified** | `apps/web/vite.config.ts` excludes `/api/` from navigation fallback and forces `NetworkOnly` runtime caching. |
| Tauri 2 Desktop shell & Windows installers | **Implemented but not verified** | `Everlain_0.1.0_x64_en-US.msi` (`2.84 MiB`) and `Everlain_0.1.0_x64-setup.exe` (`1.95 MiB`) built on disk; interactive installer + GUI persistence QA not yet run. |
| Live Apache CouchDB 3.4 container sync | **Blocked** | `docker`, `podman`, and `couchdb` are not installed on the Windows host (`127.0.0.1:5984` unreachable). Protocol verified only against in-process HTTP mock (`couchStore.test.ts`). |
| Tiptap rich-text editor (`ADR-006`) | **Not applicable** | Intentionally deferred for MVP to preserve exact plain-text whitespace. |

---

## 3. Defects & Architectural Deviations Identified by Audit + Independent Reviewer

1. **CRITICAL — Tauri 2 Desktop ↔ API Connectivity & Cross-Site CSRF (`Incomplete` → fixed in Mission 01 remediation)**:
   - `App.tsx` instantiated `EverlainAuthClient()` and `HttpSyncTransport()` with `baseUrl = ''`, which fails on `http://tauri.localhost` (no Vite proxy).
   - `apps/api/src/middleware/csrf.ts` rejected `Sec-Fetch-Site: cross-site` *before* checking `trustedOrigins`, blocking legitimate Tauri WebView2 `POST` requests to `http://127.0.0.1:3001`.
2. **HIGH — Rule 5 Public Mode Privacy Leaks (`Incomplete` → fixed in Mission 01 remediation)**:
   - `App.tsx` defaulted to `deviceMode = 'personal'` on mount without syncing `sessionInfo.session.deviceMode`.
   - Public-mode logout destroyed `dbRef.current` without disposing/recreating `syncRef.current` or clearing transient UI input state.
   - Self-session revocation in `AuthModal.tsx` did not trigger `onAuthChanged(null)` / RAM wipe.
3. **HIGH — `LockScreen` PIN Hardcoded Empty (`Incomplete` → fixed in Mission 01 remediation)**:
   - `App.tsx` had `const [lockPin] = useState('')` with no setter/UI, making lock unlockable with one click.
4. **MEDIUM — `EverlainSyncEngine` Infinite Retry on `401 Unauthorized` (`Incomplete` → fixed in Mission 01 remediation)**:
   - `syncEngine.ts` retried indefinitely on `401` instead of halting retries when a session expires or is revoked.
5. **MEDIUM — Documentation Drift (`Incomplete` → reconciled in Mission 01 remediation)**:
   - Stale references to "Better Auth", `com.everlain.app`, "4 colecciones" (actual: 5), and outdated test counts (20 vs. 25) remained across `README.md`, `AGENTS.md`, and `docs/*`.
