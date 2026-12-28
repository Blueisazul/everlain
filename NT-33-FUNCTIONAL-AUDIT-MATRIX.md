# NT-33 — Matriz de Auditoría Funcional Integral (Mission 05)

- **Fecha:** 2026-12-27
- **Criterio de honestidad:** `PASS` solo para flujos verificados funcionalmente mediante pruebas ejecutadas; `NOT TESTED` para pruebas que requieren hardware Windows/cuenta GitHub real del propietario.

| Área | Funcionalidades auditadas | Estado | Evidencia / Notas |
| --- | --- | --- | --- |
| **Acceso** | Inicio sin servidor, espacio personal inmediato, bloqueo PIN local | `PASS` | `mission05PersonalE2E.test.tsx`, `components.test.tsx` (`LockScreen`) |
| **Categorías** | Crear, renombrar, eliminar con confirmación, seleccionar | `PASS` | `mission05PersonalE2E.test.tsx`, `persistence.test.ts` |
| **Subcategorías** | Crear, renombrar, eliminar con confirmación, mover notas | `PASS` | `mission05PersonalE2E.test.tsx`, `uxEvolution.test.tsx` |
| **Notas** | Crear, editar individual/colección, duplicados, eliminar, restaurar | `PASS` | `App.test.tsx`, `components.test.tsx`, `uxEvolution.test.tsx` |
| **Organización** | Tags (`Auto`/`Compacto`), `Filas`, agrupación, orden | `PASS` | `core.test.ts`, `App.test.tsx` |
| **Búsqueda** | Global (`Ctrl+K`), contextual y filtros acoplados | `PASS` | `core.test.ts`, `App.test.tsx` |
| **Importación** | Delimitado con escapes, líneas, TXT, CSV, JSON lista y JSON `everlain-backup` v1/v2 con BOM | `PASS` | `core.test.ts`, `mission05PersonalE2E.test.tsx` |
| **Exportación** | JSON respaldo v2, selección JSON, Markdown `.md` | `PASS` | `backup.test.ts`, `compositeDocument.test.ts` |
| **Restauración** | v1, v2, `merge`, `restore_empty`, `controlled_replace` y rollback transaccional | `PASS` | `backupRestore.test.ts` |
| **Papelera** | Enviar a papelera, restaurar en cascada, vaciar con confirmación | `PASS` | `uxEvolution.test.tsx`, `mission03Closure.test.ts` |
| **Productividad** | Selección múltiple, copiar, exportar selección, mover, menú contextual | `PASS` | `App.tsx`, `uxEvolution.test.tsx` |
| **Vista Documento** | Bloques estructurados + bloques libres Markdown + reordenamiento | `PASS` | `compositeDocument.test.ts`, `etapa4.test.tsx` |
| **Editor enriquecido** | Tiptap 100 % MIT diferido (`React.lazy`), Markdown roundtrip | `PASS` | `etapa4.test.tsx`, `vite build` chunk separado |
| **Seguridad** | PIN salado SHA-256, modo público en RAM, AES-256-GCM + PBKDF2 600k | `PASS` | `components.test.tsx`, `persistence.test.ts`, `crypto.test.ts` |
| **Persistencia** | IndexedDB/Dexie tras cierre/reapertura (simulado en `fake-indexeddb`) | `PASS` (automatizado) / `NOT TESTED` (manual Windows) | `persistence.test.ts`; falta QA manual en Windows (`NT-35`) |
| **GitHub Sync** | Cifrado, subida, descarga, conflictos, fallo de red, historial snapshots | `PASS` (prototipo aislado) / `NOT TESTED` (repo real del propietario) | `githubSync.test.ts`, `githubSyncUi.test.tsx`; prueba real pendiente en `NT-35` |
| **PWA** | Manifiesto, iconos oficiales, Service Worker `NetworkOnly` en `/api/*` | `PASS` (build + HTTP 200) / `NOT TESTED` (instalación manual navegador) | `vite build`, GitHub Pages verificación HTTP |
| **Escritorio Windows** | Compilación Tauri 2 MSI + NSIS + `SHA256SUMS.txt` | `PASS` (CI Windows) / `NOT TESTED` (instalación manual en PC del propietario) | Job `Windows Desktop Installers (MSI + NSIS)` en CI |
| **Configuración** | 8 apartados, trazabilidad `v0.1.0 (<commit>)`, descargas, GitHub Sync | `PASS` | `etapa4.test.tsx`, `mission02RemoteLocal.test.tsx` |
