# Changelog — Everlain

Todos los cambios relevantes del proyecto se documentan en este archivo siguiendo [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Unreleased — Preparación RC1] - 2026-12-26

### Added
- **Monorepo OSS (coste USD 0)** con `npm workspaces`: `@everlain/core`, `@everlain/web` (React 19 + Vite 6 + Tailwind CSS v4 + RxDB/Dexie + MiniSearch + PWA + Tauri 2) y `@everlain/api` (Hono + `node:sqlite` + `node:crypto` + Sync Gateway).
- **Organización jerárquica estricta**: `Categorías → Subcategorías → Notas` con validación de integridad y cascada de tombstones (`_deleted`).
- **Visualización inteligente y editores**: tags visuales vs filas compactas (`Auto`, `Compacto`, `Filas`), comentarios opcionales en segundo plano entre paréntesis, editor individual y editor de colección sobre los mismos registros sin duplicar datos.
- **Importador masivo configurable**: texto delimitado con escapes (`\|`), líneas, TXT, CSV, JSON, vista previa, omisión de vacíos y detección no destructiva de duplicados.
- **Búsqueda global (`Ctrl+K`) y contextual** con `MiniSearch` respetando filtros acoplados de categoría y subcategoría.
- **Respaldo y restauración JSON** versionados (`everlain-backup` v1).
- **Seguridad y modalidades de dispositivo**: `EverlainAuthService` (ADR-007) con `scryptSync`/`timingSafeEqual`, cookies `HttpOnly`/`SameSite=Lax`/`Secure`, sesión efímera en modo público (`storage-memory`, cero IndexedDB, Service Worker `NetworkOnly` en `/api/*`), protección CSRF, CORS por lista blanca, rate limiting con `TRUST_PROXY` y poda de buckets, revocación individual/total y `LockScreen` con PIN salado SHA-256.
- **Sincronización bidireccional**: `EverlainSyncEngine` (push/pull por checkpoints, idempotencia por `clientMutationId`, tombstones, detección y resolución explícita de conflictos sin sobrescritura silenciosa, detención limpia en `401`), con adaptadores `SqliteSyncStore` y `CouchDbSyncStore` (índice Mango `idx_everlain_sync_pull` + `docker-compose.yml`).
- **Escritorio Windows (Tauri 2)**: binario `everlain-desktop.exe` e instaladores `Everlain_0.1.0_x64_en-US.msi` y `Everlain_0.1.0_x64-setup.exe` con identificador `com.everlain.notes` y resolución automática de API (`resolveApiBaseUrl`).
- **CI y pruebas automatizadas**: `.github/workflows/ci.yml` (typecheck, tests, build y servicio vivo `apache/couchdb:3.4`), pruebas unitarias, persistencia, seguridad, rendimiento (5,000 notas en ~151 ms), UI y sincronización multi-instancia.
- **Documentación e informes**: `NT-02.md`, `NT-03.md`, `docs/RC1-CHECKLIST.md`, `docs/reports/mission-01-*.md`, `docs/DECISIONS.md` (ADR-001 a ADR-007) y documentación técnica completa en `docs/`.

### Security
- Actualizado `@hono/node-server` a `^1.19.18` eliminando los 4 avisos High de dependencias directas.
- Eliminada dependencia sin uso `better-auth` (21 paquetes transitivos retirados).
- Endurecidos CSRF para orígenes Tauri, validación/tope de payloads `/api/sync/*` (`400`/`413`), fail-fast sin credenciales CouchDB y mitigación de canal lateral temporal en `login()`.
- Corregidas fugas de privacidad en modo público (Regla 5): verificación de sesión antes de abrir/sincronizar DB, recreación de `syncRef` y limpieza de estado UI en logout/auto-revocación.
