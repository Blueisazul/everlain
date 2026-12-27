# Estrategia de Pruebas y Criterios de Aceptación — Everlain

## Pirámide de pruebas (32 pruebas locales + suite live CouchDB 3.4 en CI)

1. **Pruebas unitarias y rendimiento (`packages/core`) — 12 pruebas**:
   - `packages/core/src/__tests__/core.test.ts` (11): integridad jerárquica, importador delimitado (`rizaga | miyoshi | marset | alina.01 blue | red` → 5 notas exactas), escapes, CSV/JSON/TXT, detección no destructiva de duplicados, MiniSearch global/contextual, tags vs filas, respaldo JSON.
   - `packages/core/src/__tests__/performance.test.ts` (1): importación, indexación MiniSearch, búsqueda filtrada y respaldo de **5,000 notas** (`~143 ms`).
2. **Pruebas web, persistencia, UI y sincronización (`apps/web`) — 11 pruebas**:
   - `apps/web/src/db/__tests__/persistence.test.ts` (3): RxDB + Dexie cierre/reapertura, integridad + tombstones, modo público en memoria sin persistencia.
   - `apps/web/src/sync/__tests__/sync.test.ts` (1): dos instancias RxDB, conflicto offline y resolución por fusión.
   - `apps/web/src/__tests__/multiInstanceSync.test.ts` (1): desconexión, reconexión, propagación de tombstones y parada limpia en `401`.
   - `apps/web/src/__tests__/App.test.tsx` (1): creación de nota con comentario entre paréntesis y búsqueda contextual.
   - `apps/web/src/__tests__/components.test.tsx` (5): `resolveApiBaseUrl`, `LockScreen` PIN salado SHA-256, `ImporterModal`, `CollectionEditor`, `ConflictModal`.
3. **Pruebas de API, seguridad y CouchDB (`apps/api`) — 9 pruebas locales + 1 prueba live CouchDB 3.4**:
   - `apps/api/src/__tests__/api.test.ts` (4): cookies seguras, CSRF, rate limit, revocación, modo público efímero, sync multi-cliente, idempotencia y conflictos.
   - `apps/api/src/__tests__/security.test.ts` (4): timeouts de sesión, CORS Tauri, `Sec-Fetch-Site` + `Origin: http://tauri.localhost`, validación/tope de payloads (`413`) y protección contra spoofing `X-Forwarded-For`.
   - `apps/api/src/__tests__/couchStore.test.ts` (1): protocolo CouchDB 3.x (índice Mango, `_rev` 409, idempotencia, aislamiento, cero fuga de credenciales).
   - `apps/api/src/__tests__/couchdbLive.test.ts` (1): sincronización multi-instancia, conflictos y aislamiento contra **Apache CouchDB 3.4 vivo** (se ejecuta en CI/Docker cuando `COUCHDB_URL` está definido).

## Matriz de criterios de aceptación

| # | Criterio | Estado | Verificación |
| --- | --- | --- | --- |
| 1 | CRUD completo de categorías, subcategorías y notas | **Verificado** | `core.test.ts`, `persistence.test.ts`, `App.test.tsx`, `components.test.tsx` |
| 2 | Integridad jerárquica | **Verificado** | `core.test.ts`, `persistence.test.ts` |
| 3 | Importación correcta de contenido delimitado | **Verificado** | `core.test.ts`, `components.test.tsx` |
| 4 | Conservación de espacios dentro de notas | **Verificado** | `core.test.ts`, `components.test.tsx` (`alina.01 blue`) |
| 5 | Búsqueda global y contextual | **Verificado** | `core.test.ts`, `App.test.tsx` |
| 6 | Edición individual y por colección | **Verificado** | `NoteEditorModal.tsx`, `components.test.tsx` |
| 7 | Persistencia offline | **Verificado (automatizado)** | `persistence.test.ts` (RxDB + Dexie) + creación perfil WebView2 |
| 8 | Funcionamiento de escritorio (Tauri 2) | **Verificado (build + arranque; QA manual pendiente)** | MSI (`2.84 MiB`) + NSIS (`1.95 MiB`) + `everlain-desktop.exe` |
| 9 | Funcionamiento web / PWA | **Verificado** | Vite build (`/` y `/everlain/`), SW `NetworkOnly` en `/api/*` |
| 10 | Sincronización bidireccional | **Verificado (SQLite/mock + suite live CI)** | `sync.test.ts`, `multiInstanceSync.test.ts`, `couchdbLive.test.ts` |
| 11 | Resolución de conflictos | **Verificado** | `sync.test.ts`, `components.test.tsx`, `couchStore.test.ts` |
| 12 | Autenticación propia | **Verificado** | `api.test.ts`, `security.test.ts` |
| 13 | Revocación de sesiones | **Verificado** | `api.test.ts`, `AuthModal.tsx` |
| 14 | Modo público sin persistencia privada | **Verificado** | `persistence.test.ts`, `api.test.ts`, `App.tsx` |
| 15 | Ausencia de dependencias de pago obligatorias | **Verificado** | `docs/DEPENDENCIES.md` |
| 16 | Licencias verificadas | **Verificado** | `docs/DEPENDENCIES.md` |
| 17 | Pruebas automatizadas satisfactorias | **Verificado** | `npm test` + GitHub Actions CI |
| 18 | Exportación y respaldo de datos | **Verificado** | `core.test.ts`, `performance.test.ts`, `App.tsx` |
