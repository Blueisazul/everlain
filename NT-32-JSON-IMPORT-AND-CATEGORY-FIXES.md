# NT-32 — Correcciones de Importación JSON y Gestión de Categorías

- **Fecha:** 2026-12-27

## 1. Causa raíz y solución de la importación JSON (Bloque C)

- **Problema real:**
  1. Al cargar un respaldo `everlain-backup` (v1/v2) desde **Importación masiva** (`ImporterModal.tsx`), el importador solo ejecutaba `parseImportInput()`, ignorando `categories` y `subcategories` y aplanando las notas dentro de una sola subcategoría.
  2. Archivos JSON guardados en Windows con marca UTF-8 BOM (`\uFEFF`) fallaban en `JSON.parse()`.
- **Correcciones aplicadas:**
  - `packages/core/src/backup.ts` y `packages/core/src/importer.ts`: eliminación automática de UTF-8 BOM antes de parsear JSON.
  - `apps/web/src/components/ImporterModal.tsx`: detección automática de respaldos `everlain-backup` (v1/v2), mostrando vista previa estructural completa (categorías, subcategorías, notas, modos `Combinar` / `Instalación vacía` / `Reemplazo controlado`) y ejecutando `onRestoreBackup` transaccionalmente con rollback automático ante fallo.
  - **Verificado en E2E UI (`mission05PersonalE2E.test.tsx`):** respaldo v2 con UTF-8 BOM, caracteres especiales (`Ñandú | alina.01 blue`) y comentarios se detecta y restaura íntegramente.

## 2. Causa raíz y solución de la creación de categorías (Bloque D)

- **Problema real:**
  1. Mientras `init()` esperaba `authClient.getSession()`, `repoRef.current` permanecía `null`, haciendo que `repoRef.current?.createCategory(name)` no hiciera nada ni mostrara error.
  2. `Sidebar.tsx` carecía de `dbReady` y manejo `try/catch` con alerta visible en el formulario de creación/subcategorías.
- **Correcciones aplicadas:**
  - Inicialización inmediata de RxDB/Dexie con estado `dbReady` propagado a `Sidebar.tsx`.
  - Validación y `try/catch` con banner de error inline en `Sidebar.tsx`.
  - Selección automática y confirmación visual (`Categoría "<nombre>" creada.` / `Subcategoría "<nombre>" creada.`) en `App.tsx`.
  - **Verificado en E2E UI (`mission05PersonalE2E.test.tsx`):** creación de categoría → creación de subcategoría → creación de nota con espacios exactos en el mismo flujo real de interfaz.
