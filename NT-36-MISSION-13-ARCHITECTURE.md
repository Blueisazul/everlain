# NT-36 — Mission 13: Arquitectura Definitiva, GitHub App Broker y Despliegue Autohospedado

- **Fecha:** 2026-12-29
- **Commit base auditado:** `90c44c1` (`main`, PR #12 integrado)
- **Rama de trabajo:** `feat/mission13-broker-and-selfhost`
- **Backup previo:** `backup/pre-mission13-90c44c1`
- **Presupuesto operativo:** USD 0 · **Dependencias externas nuevas:** 0

---

## 1. Resumen por bloques (A–G)

| Bloque | Alcance | Estado | Evidencia |
| --- | --- | --- | --- |
| **A — Auditoría y estabilización** | Inspección de `main` (`90c44c1`), PRs #8–#12, worktree único, backup previo `backup/pre-mission13-90c44c1` | **Verified** | Git limpio, 0 regresiones, migración RxDB v0→v1 no destructiva |
| **B — Autenticación sencilla (`ID + Contraseña`)** | Evaluación Better Auth vs `EverlainAuthService` (ADR-010), `ALLOW_SELF_REGISTRATION`, `POST /api/auth/change-password`, `SelfHostAuthCard` autodetectado en mismo origen | **Verified (automatizado)** | `authBootstrap.test.ts`, `api.test.ts`, `githubAppBroker.test.ts` |
| **C — GitHub App Broker** | JWT `RS256` nativo (`node:crypto`), tokens temporales (`contents: write`, repo único), caché + renovación automática, revocación y aislamiento por usuario | **Verified (mocks + RSA 2048 real)** | `apps/api/src/github/githubAppBroker.ts`, `githubAppBroker.test.ts` |
| **D — Sincronización y protección de datos** | `cache: 'no-store'`, cola serializada sin cierres de sesión, merge por timestamp, tombstones, deduplicación de semillas y backups v2 | **Verified (automatizado/simulado)** | `githubSyncManager.test.ts`, `backupRestore.test.ts`, `githubSync.test.ts`, CI CouchDB 3.4 |
| **E — Cifrado y privacidad** | Separación explícita autenticación ≠ cifrado, transparencia total de qué lee el servidor | **Verified (documentado y probado)** | `ADR-010`, `docs/SELFHOST-GUIDE.md`, `crypto.test.ts` |
| **F — Backend autohospedado** | Serving estático same-origin (`npm run start:selfhost`), `.env.example`, `Caddyfile.example`, `everlain.service`, `start-everlain.ps1`, `docs/SELFHOST-GUIDE.md` | **Implemented (listo para equipo propio)** | `deploy/selfhost/*`, `docs/SELFHOST-GUIDE.md` |
| **G — Validación integral** | Typecheck, tests unitarios/integración/seguridad/cifrado/broker, build web/PWA, CI 3/3 (incl. CouchDB 3.4 + MSI/NSIS) | **Verified (ver matriz abajo)** | CI GitHub Actions + despliegue Pages |

---

## 2. Clasificación honesta de pruebas

1. **Pruebas automatizadas reales (sin mocks externos):**
   - `packages/core`: cifrado AES-256-GCM + PBKDF2-HMAC-SHA256 (`crypto.test.ts`), validación jerárquica (`core.test.ts`), respaldos v1/v2 (`backup.test.ts`), documento compuesto (`compositeDocument.test.ts`), rendimiento 5,000 notas (`performance.test.ts`).
   - `apps/web`: persistencia RxDB/Dexie + modo público (`persistence.test.ts`), restauración transaccional + deduplicación y merge por timestamp (`backupRestore.test.ts`), bóveda local cifrada (`githubVault.test.ts`), UI y E2E local (`App.test.tsx`, `mission05PersonalE2E.test.tsx`, `etapa4.test.tsx`, `uxEvolution.test.tsx`, `components.test.tsx`, `brand.test.tsx`, `githubSyncUi.test.tsx`, `mission02RemoteLocal.test.tsx`, `mission03Closure.test.ts`).
   - `apps/api`: `EverlainAuthService` (`scrypt`, sesiones, CSRF, CORS, rate limiting, `change-password`, `ALLOW_SELF_REGISTRATION`), `SqliteSyncStore`, firma/verificación criptográfica real RS256 2048-bit, y **Apache CouchDB 3.4 vivo en CI** (`couchdbLive.test.ts`).
2. **Pruebas con mocks:**
   - `githubSync.test.ts`, `githubSyncManager.test.ts` (`InMemoryGitHubApiAdapter`) y `githubAppBroker.test.ts` (`mockFetch` para endpoints `/app/installations/:id/access_tokens` y `DELETE /installation/token`).
3. **Pruebas reales contra GitHub (PENDIENTES de intervención del propietario):**
   - Emisión real de token de instalación con una GitHub App registrada en la cuenta del propietario (`GITHUB_APP_ID` + clave privada `.pem` en su servidor propio).
   - Prueba E2E desde dos dispositivos físicos distintos contra el servidor autohospedado HTTPS del propietario.
4. **QA manual pendiente:**
   - Instalación interactiva del `.msi` / `.exe` en Windows y verificación visual manual del propietario según `docs/RC1-OWNER-QA.md`.

---

## 3. Acciones concretas que requieren intervención del propietario

1. **Elegir el equipo propio para el backend (Windows o Linux):** debe permanecer encendido y accesible para sincronizar desde fuera de casa. Seguir `docs/SELFHOST-GUIDE.md`.
2. **Registrar e instalar la GitHub App (opcional, solo si deseas que el servidor actúe como broker hacia `Blueisazul/everlain-private-data`):**
   - En GitHub → *Settings → Developer settings → GitHub Apps → New GitHub App*.
   - Permisos mínimos: **Repository permissions → Contents: Read and write** (ningún otro permiso).
   - Instalar la App únicamente en el repositorio privado `Blueisazul/everlain-private-data`.
   - Descargar la clave privada `.pem` y colocar su ruta en `GITHUB_APP_PRIVATE_KEY_PATH` junto con `GITHUB_APP_ID` en el archivo `.env` local del servidor (nunca compartir ni subir al repositorio).
3. **Provisionar tu cuenta personal en el servidor propio:** ejecutar localmente `npm run bootstrap:user --workspace=@everlain/api` con tus variables de entorno locales.
