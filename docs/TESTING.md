# Estrategia de Pruebas y Criterios de Aceptación — Everlain

## Pirámide de pruebas

1. **Pruebas unitarias (`packages/core/src/__tests__/core.test.ts`)**: 11 pruebas — integridad jerárquica, importador delimitado (`rizaga | miyoshi | marset | alina.01 blue | red` → 5 notas exactas), escapes, CSV/JSON/TXT, detección no destructiva de duplicados, MiniSearch global y contextual, tags vs filas, respaldo JSON.
2. **Pruebas de persistencia offline (`apps/web/src/db/__tests__/persistence.test.ts`)**: 3 pruebas — RxDB + Dexie (cierre/reapertura), integridad y tombstones, modo público en memoria sin persistencia.
3. **Pruebas de sincronización bidireccional y conflictos (`apps/web/src/sync/__tests__/sync.test.ts`)**: 1 prueba end-to-end con dos instancias RxDB independientes, conflicto offline y resolución por fusión.
4. **Pruebas de interfaz MVP (`apps/web/src/__tests__/App.test.tsx`)**: 1 prueba — creación de notas, comentario entre paréntesis y búsqueda contextual.
5. **Pruebas de API, seguridad y sincronización (`apps/api/src/__tests__/api.test.ts`)**: 4 pruebas — cookies `HttpOnly`/`Secure`/`SameSite`, cabeceras `no-store`, CSRF por `Origin`, rate limiting, revocación de sesiones en servidor, sesión efímera pública, idempotencia, aislamiento entre usuarios y detección de conflictos.

## Matriz de criterios de aceptación

| # | Criterio | Estado | Verificación |
| --- | --- | --- | --- |
| 1 | CRUD completo de categorías, subcategorías y notas | **Verificado** | `core.test.ts`, `persistence.test.ts`, `App.tsx`, `Sidebar.tsx` |
| 2 | Integridad jerárquica | **Verificado** | `core.test.ts`, `persistence.test.ts` |
| 3 | Importación correcta de contenido delimitado | **Verificado** | `core.test.ts`, `ImporterModal.tsx` |
| 4 | Conservación de espacios dentro de notas | **Verificado** | `core.test.ts` (`alina.01 blue`) |
| 5 | Búsqueda global y contextual | **Verificado** | `core.test.ts`, `App.test.tsx` |
| 6 | Edición individual y por colección | **Verificado** | `NoteEditorModal.tsx`, `CollectionEditor.tsx` |
| 7 | Persistencia offline | **Verificado** | `persistence.test.ts` (RxDB + Dexie) |
| 8 | Funcionamiento de escritorio (Tauri 2) | **Verificado (build check)** | `apps/web/src-tauri` + `cargo check` OK (`tauri 2.13.1` + WebView2) |
| 9 | Funcionamiento web / PWA | **Verificado** | Vite build + `vite-plugin-pwa` (NetworkOnly en `/api/*`) |
| 10 | Sincronización bidireccional | **Verificado** | `sync.test.ts`, `api.test.ts` |
| 11 | Resolución de conflictos | **Verificado** | `sync.test.ts`, `ConflictModal.tsx` |
| 12 | Autenticación propia | **Verificado** | `api.test.ts`, `AuthModal.tsx` |
| 13 | Revocación de sesiones | **Verificado** | `api.test.ts`, `AuthModal.tsx` |
| 14 | Modo público sin persistencia privada | **Verificado** | `persistence.test.ts`, `api.test.ts` |
| 15 | Ausencia de dependencias de pago obligatorias | **Verificado** | `docs/DEPENDENCIES.md` |
| 16 | Licencias verificadas | **Verificado** | `docs/DEPENDENCIES.md` |
| 17 | Pruebas automatizadas satisfactorias | **Verificado** | `npm test` |
| 18 | Exportación y respaldo de datos | **Verificado** | `core.test.ts`, `App.tsx` |
