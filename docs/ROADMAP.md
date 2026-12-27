# Roadmap de Desarrollo — Everlain

## Estado por fases (reconciliado en Mission 01)

| Fase | Objetivo | Estado | Evidencia y notas |
| --- | --- | --- | --- |
| **Fase 0** | Auditoría, entorno, estructura, ADRs y verificación OSS | **Completada (`Verified`)** | Monorepo `npm workspaces`, 100 % OSS (MIT/Apache-2.0/ISC), USD 0, 7 ADRs documentados. |
| **Fase 1** | PoC de persistencia offline (React + TS + Tailwind + RxDB + Dexie) | **Completada (`Verified`)** | `persistence.test.ts` (3/3): cierre/reapertura en Dexie, cascada con tombstones y modo público en memoria (`storage-memory`). |
| **Fase 2** | Escritorio Tauri 2 + WebView2 (Windows) | **Completada (`Implemented`, QA manual pendiente)** | Identificador `com.everlain.notes`, binario `everlain-desktop.exe` ejecutado con perfil WebView2, instaladores `.msi` (2.84 MiB) y NSIS (1.95 MiB) generados. |
| **Fase 3** | Sincronización bidireccional y conflictos | **Completada (mock/SQLite `Verified`, CouchDB vivo `Blocked`)** | `sync.test.ts`, `api.test.ts`, `couchStore.test.ts` aprobados; contenedor Docker CouchDB bloqueado por ausencia de Docker en host. |
| **Fase 4** | MVP funcional completo | **Completada (`Verified` + pruebas UI ampliadas)** | CRUD completo, sidebar jerárquico, filtros acoplados, búsqueda global/contextual, importador delimitado con escapes, tags/filas, editor individual y editor de colección. |
| **Fase 5** | Seguridad, API propia, sesiones y modo público/personal | **Completada (`Verified` + endurecimiento Mission 01)** | `EverlainAuthService` (`node:sqlite` + `node:crypto`, ADR-007), cookies seguras, CSRF, CORS, rate limiting endurecido, revocación, PIN de bloqueo con hash salado y corrección de fugas en modo público. |
| **Fase 6** | Sincronización completa autenticada y pruebas E2E | **Completada (`Verified` local, CouchDB vivo `Blocked`)** | Push/pull idempotente, detención en `401`, validación de payloads, adaptadores `SqliteSyncStore` y `CouchDbSyncStore` con índice Mango + `docker-compose.yml`. |
| **Fase 7** | Estabilización y Release Candidate (NT-02 / Mission 01) | **En progreso — RC1 NO DECLARADO** | Ver [docs/RC1-CHECKLIST.md](RC1-CHECKLIST.md) para los criterios verificados y bloqueos restantes. |

## Deuda técnica Post-RC1 (no bloqueante)

1. Migración de `rxdb@16.21.1` → `rxdb@17.8.0+` (cambio mayor) para limpiar avisos transitivos en `npm audit` de conectores opcionales no usados (`firebase`, `mongodb`, `ws`, `ajv`).
2. Cifrado opcional en reposo del lado cliente (Web Crypto API) como capa adicional al cifrado de disco del SO.
3. Evaluación opcional de editor enriquecido (Tiptap, ADR-006) si en el futuro se requiere formato rico.
