# Roadmap de Desarrollo — Everlain

## Estado por fases (reconciliado en Mission 01)

| Fase | Objetivo | Estado | Evidencia y notas |
| --- | --- | --- | --- |
| **Fase 0** | Auditoría, entorno, estructura, ADRs y verificación OSS | **Completada (`Verified`)** | Monorepo `npm workspaces`, 100 % OSS (MIT/Apache-2.0/ISC), USD 0, 7 ADRs documentados. |
| **Fase 1** | PoC de persistencia offline (React + TS + Tailwind + RxDB + Dexie) | **Completada (`Verified`)** | `persistence.test.ts` (3/3): cierre/reapertura en Dexie, cascada con tombstones y modo público en memoria (`storage-memory`). |
| **Fase 2** | Escritorio Tauri 2 + WebView2 (Windows) | **Completada (`Implemented`, QA manual pendiente)** | Identificador `com.everlain.notes`, binario `everlain-desktop.exe` ejecutado con perfil WebView2, instaladores `.msi` (2.84 MiB) y NSIS (1.95 MiB) generados. |
| **Fase 3** | Sincronización bidireccional y conflictos | **Completada (`Verified` en CI con Apache CouchDB 3.4 vivo)** | `sync.test.ts`, `multiInstanceSync.test.ts`, `api.test.ts`, `couchStore.test.ts` y `couchdbLive.test.ts` aprobados en GitHub Actions (`52051505235`) sobre contenedor real `apache/couchdb:3.4`. |
| **Fase 4** | MVP funcional completo | **Completada (`Verified` + pruebas UI ampliadas)** | CRUD completo, sidebar jerárquico, filtros acoplados, búsqueda global/contextual, importador delimitado con escapes, tags/filas, editor individual y editor de colección. |
| **Fase 5** | Seguridad, API propia, sesiones y modo público/personal | **Completada (`Verified` + endurecimiento Mission 01)** | `EverlainAuthService` (`node:sqlite` + `node:crypto`, ADR-007), cookies seguras, CSRF, CORS, rate limiting endurecido, revocación, PIN de bloqueo con hash salado y corrección de fugas en modo público. |
| **Fase 6** | Sincronización completa autenticada y pruebas E2E | **Completada (`Verified` en CI con CouchDB 3.4 vivo)** | Push/pull idempotente, detención en `401`, validación de payloads, adaptadores `SqliteSyncStore` y `CouchDbSyncStore` con índice Mango + `docker-compose.yml` + `couchdbLive.test.ts`. |
| **Fase 7** | Estabilización, distribución y Release Candidate 1 (NT-02 / Mission 01 / Mission 02) | **En progreso — RC1 NO DECLARADO** | GitHub Pages desplegando la app real, artefactos Windows MSI+NSIS en CI, 45/45 pruebas locales + CouchDB 3.4 vivo en CI. Pendiente QA manual interactivo en Windows y aprobación final del propietario. Ver [NT-05.md](../NT-05.md) y [docs/RC1-CHECKLIST.md](RC1-CHECKLIST.md). |
| **Fase 8 (Missions 06–09)** | Evolución UX: Protección/Recuperación (`UX-01` + `UX-01.2`), Duplicados (`UX-02`), Productividad (`UX-03`), Agrupación (`UX-04`), Almacenamiento (`UX-05`) | **Completada (`Verified`, 45/45 tests)** | Documentada en [NT-06.md](../NT-06.md), [NT-07.md](../NT-07.md), [NT-08.md](../NT-08.md) y [NT-09.md](../NT-09.md). |
| **Fase 9 (Missions 10–11)** | Editor enriquecido Tiptap PoC (`UX-06`) y Vista de Documento Compuesto (`UX-07`) | **PoCs validadas e integradas en rama Etapa 4 (`feat/etapa4-settings-document-auth`)** | Documentadas en [NT-10.md](../NT-10.md), [NT-11.md](../NT-11.md) y [NT-15-DOCUMENT-VIEW.md](../NT-15-DOCUMENT-VIEW.md); independencia tecnológica auditada en [docs/INDEPENDENCE-AUDIT.md](INDEPENDENCE-AUDIT.md) y guía QA propietario en [docs/RC1-OWNER-QA.md](RC1-OWNER-QA.md). |
| **Fase 10 (Etapa 4)** | Reparación de registro JSON/API, bootstrap `Santi`, Configuración (`SettingsModal`), Vista Documento/Blog y Descargas de escritorio | **Integrada en `main` (PR #2, `21c6704`, CI 3/3 verde)** | Documentada en [NT-13](../NT-13-AUTH-REGISTRATION-FIX.md), [NT-14](../NT-14-SETTINGS-AND-NAVIGATION.md), [NT-15](../NT-15-DOCUMENT-VIEW.md), [NT-16](../NT-16-DESKTOP-DISTRIBUTION.md) y [NT-19](../NT-19-ETAPA4-INTEGRATION-AUDIT.md). |
| **Fase 11 (Etapa 5)** | Consolidación de worktrees, identidad visual `everlain-logo.png` (Web/PWA/Tauri) y auditoría integral de independencia | **Completada (`Verified` en `feat/etapa5-brand-consolidation`)** | Documentada en [NT-17](../NT-17-REPOSITORY-CONSOLIDATION.md), [NT-18](../NT-18-EVERLAIN-BRAND-ASSETS.md), [NT-19](../NT-19-ETAPA4-INTEGRATION-AUDIT.md) y [NT-20](../NT-20-ARCHITECTURE-INDEPENDENCE-REVIEW.md). |

## Deuda técnica Post-RC1 (no bloqueante)

1. Migración de `rxdb@16.21.1` → `rxdb@17.8.0+` (cambio mayor) para limpiar avisos transitivos en `npm audit` de conectores opcionales no usados (`firebase`, `mongodb`, `ws`, `ajv`).
2. Cifrado opcional en reposo del lado cliente (Web Crypto API) como capa adicional al cifrado de disco del SO.
3. Evaluación opcional de editor enriquecido (Tiptap, ADR-006) si en el futuro se requiere formato rico.
