# Roadmap de Desarrollo — Everlain

## Estado por fases

| Fase | Objetivo | Estado | Notas y riesgos |
| --- | --- | --- | --- |
| **Fase 0** | Auditoría, entorno, estructura, ADRs y verificación OSS | **Completada** | Node 24, npm 11, Rust 1.100 MSVC, VS 2022 y WebView2 159 verificados. Docker no instalado localmente (mitigado con `SqliteSyncStore` + `docker-compose.yml` para CouchDB). |
| **Fase 1** | PoC de persistencia offline (React + TS + Tailwind + RxDB + Dexie) | **Completada** | 3/3 pruebas aprobadas (`persistence.test.ts`): cierre/reapertura en Dexie, cascada con tombstones y modo público sin persistencia. |
| **Fase 2** | Prueba de escritorio con Tauri 2 + WebView2 | **Completada** | Proyecto `apps/web/src-tauri` con `identifier: com.everlain.app`, CSP, icono Windows y `cargo check` aprobado con `tauri 2.13.1` + `webview2-com 0.39.1` en Windows MSVC. |
| **Fase 3** | Prueba de sincronización bidireccional y conflictos | **Completada** | Verificada con dos instancias RxDB independientes (`sync.test.ts`) y API (`api.test.ts`), incluyendo conflictos offline y resolución por fusión. |
| **Fase 4** | MVP funcional completo | **Completada** | CRUD completo, sidebar jerárquico, filtros acoplados, búsqueda global/contextual, importador delimitado con escapes, tags/filas, editor individual y editor de colección. |
| **Fase 5** | Seguridad, API propia, sesiones y modo público/personal | **Completada** | Sesiones verificadas en servidor (`node:sqlite`), cookies `HttpOnly`/`Secure`/`SameSite`, CSRF, rate limiting, revocación individual/masiva, bloqueo de interfaz y modo público efímero. |
| **Fase 6** | Sincronización completa autenticada y pruebas E2E | **Completada** | Push/pull idempotente, backoff exponencial, tombstones, adaptadores `SqliteSyncStore` y `CouchDbSyncStore` + `docker-compose.yml`. |
| **Fase 7** | Estabilización, exportación/respaldo y verificación final | **En progreso (NT-02)** | Instaladores Windows `.msi` (2.84 MiB) y NSIS (1.95 MiB) generados, 25/25 pruebas aprobadas (incl. benchmark 5,000 notas y `CouchDbSyncStore` mock). Bloqueo RC1 documentado en `NT-02.md`: Docker/CouchDB real no instalado en el host. |

## Riesgos conocidos

1. **Ausencia de Docker en el host actual**: impide levantar un contenedor real de Apache CouchDB localmente. *Mitigación*: `docker-compose.yml` + `CouchDbSyncStore` listos para despliegue y `SqliteSyncStore` verificado en pruebas reales.
2. **Límite de colecciones en RxDB gratuito (13 colecciones abiertas)**: *Mitigación*: Everlain usa 5 colecciones (`categories`, `subcategories`, `notes`, `conflicts`, `pending_mutations`), muy por debajo del límite.
3. **Persistencia en IndexedDB / WebView2**: un cambio de `identifier` o esquema en Tauri cambia la carpeta de IndexedDB. *Mitigación*: `identifier: "com.everlain.app"` fijado + exportación/restauración JSON.
4. **Seguridad en reposo en dispositivos personales**: el bloqueo visual de UI no cifra IndexedDB. *Mitigación*: documentado en `docs/SECURITY.md` y visible en `LockScreen.tsx`.
