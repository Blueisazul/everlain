# AGENTS.md — Coordinación de Ingeniería Autónoma para Everlain

## Reglas innegociables

1. **Coste operativo USD 0 y 100 % OSS**: prohibido introducir dependencias de pago, APIs comerciales obligatorias, plugins premium de RxDB o telemetría obligatoria.
2. **Integridad jerárquica**: toda nota pertenece obligatoriamente a una subcategoría, y toda subcategoría a una categoría.
3. **Sin sobrescritura silenciosa**: todo conflicto concurrente durante la sincronización debe detectarse y preservar ambas versiones hasta su resolución explícita.
4. **Frontera de seguridad**: nunca exponer Apache CouchDB con privilegios administrativos al cliente. Toda sincronización pasa por la API propia autenticada y autorizada por usuario.
5. **Privacidad en dispositivo público**: en modo público/compartido no se persisten notas privadas en IndexedDB/localStorage ni en caché del Service Worker; al cerrar sesión se limpia todo estado temporal.
6. **Autorización explícita requerida antes de**: `git push`, creación de releases, merge de PR, despliegues públicos, cambios de credenciales/secretos o migraciones destructivas.

## Roles de ingeniería

| Rol | Responsabilidad | Archivos / Módulos principales |
| --- | --- | --- |
| Arquitecto principal | Coordinación, ADRs, integración, monorepo y verificación final | `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `package.json`, `packages/core` |
| Agente de persistencia y sincronización | RxDB + Dexie (gratuito), esquemas, adaptadores CouchDB/SQLite, push/pull y conflictos | `docs/SYNC.md`, `apps/web/src/db/*`, `apps/api/src/sync/*` |
| Agente de seguridad | `EverlainAuthService`, sesiones, cookies, CSRF, CORS, rate limiting, modo público/personal y bloqueo | `docs/SECURITY.md`, `apps/api/src/auth/*`, `apps/web/src/auth/*` |
| Agente UX/UI | Diseño compacto tipo Diffchecker, Tailwind CSS, sidebar, editores, tags/filas, WCAG 2.2 AA | `docs/UX.md`, `apps/web/src/components/*` |
| Agente QA | Pruebas unitarias, integración, persistencia, sincronización y criterios de aceptación | `docs/TESTING.md`, `**/*.test.ts(x)` |
| Agente de investigación OSS | Auditoría de licencias, versiones estables, mantenimiento y compatibilidad Windows/WebView2 | `docs/DEPENDENCIES.md` |

## Registro de tareas y estado

| ID | Fase | Tarea | Responsable | Estado | Dependencias |
| --- | --- | --- | --- | --- | --- |
| T-001 | Fase 0 | Inspección de repositorio y entorno local | Arquitecto principal | Completada | Ninguna |
| T-002 | Fase 0 | Auditoría OSS y licencias del stack propuesto | Agente de investigación OSS | Completada | T-001 |
| T-003 | Fase 0 | Documentación base y ADRs iniciales | Arquitecto principal | Completada | T-002 |
| T-004 | Fase 1 | PoC de persistencia offline (React + TS + Tailwind + RxDB + Dexie) | Agente de persistencia | Completada | T-003 |
| T-005 | Fase 2 | Integración de escritorio Tauri 2 y verificación WebView2 | Arquitecto principal | Completada | T-004 |
| T-006 | Fase 3 | PoC de sincronización bidireccional y resolución de conflictos | Agente de persistencia | Completada | T-004 |
| T-007 | Fase 4 | MVP funcional (CRUD, sidebar, búsqueda, importador, editores, tags/filas) | Agente UX/UI | Completada | T-004 |
| T-008 | Fase 5 | API segura, sesiones, autorización, modo personal/público y bloqueo | Agente de seguridad | Completada | T-006 |
| T-009 | Fase 6 | Sincronización completa autenticada con reintentos y pruebas E2E | Agente de persistencia + QA | Completada | T-007, T-008 |
| T-010 | Fase 7 | Estabilización, distribución (Pages + artefactos CI), QA y preparación RC1 | Agente QA + Arquitecto | En progreso (Mission 02) | T-009 |
