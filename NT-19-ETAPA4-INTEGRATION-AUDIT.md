# NT-19 — Auditoría e Integración de Etapa 4 (PR #2) y Verificación UX-06 / UX-07

- **Fecha:** 2026-12-27
- **Pull Request auditado e integrado:** https://github.com/Blueisazul/everlain/pull/2
- **Commit de merge en `main`:** `21c6704` (`Merge pull request #2 from Blueisazul/feat/etapa4-settings-document-auth`)

## 1. Resultados de auditoría del PR #2

- **Estado previo:** `OPEN`, `MERGEABLE`, sin conflictos.
- **Checks de CI verificados en Run `52151163384`:**
  - `Typecheck, Tests & Web/PWA Build`: **SUCCESS** (`1m9s`)
  - `Live Apache CouchDB 3.4 Multi-Instance Sync`: **SUCCESS** (`48s`)
  - `Windows Desktop Installers (MSI + NSIS)`: **SUCCESS** (`2m29s`)
- **Seguridad y presupuesto:** cero secretos en el diff, cero dependencias de pago, cero Tiptap Pro/Cloud.

## 2. Verificación funcional integrada en `main`

| Área | Estado | Evidencia |
| --- | --- | --- |
| Registro y API JSON estricta (`NT-13`) | **Verificado** | `authBootstrap.test.ts` + `etapa4.test.tsx` (`HTML_RESPONSE`, `API_UNREACHABLE`, `409`/`401`/`404` JSON) |
| Bootstrap idempotente cuenta `Santi` | **Verificado en código; ejecución local pendiente de contraseña del propietario** | `EverlainAuthService.bootstrapUser()` con `scryptSync` + sal aleatoria + `must_change_password`. La contraseña no estaba presente en el contexto recibido; no se inventaron credenciales. |
| Sección Configuración y barra limpia (`NT-14`) | **Verificado** | `SettingsModal.tsx` (8 secciones, carga diferida `React.lazy`, badge de Papelera) |
| Vista Documento / Blog (`UX-07` + `UX-06`, `NT-15`) | **Verificado** | `compositeDocument.ts` (3/3), `DocumentView.tsx`, `RichBlockEditor.tsx` (Tiptap MIT diferido), `blockKind?: 'structured' | 'freeform'`, reordenamiento persistente, exportación `.md`, respaldo v2 |
| Descargas de escritorio (`NT-16`) | **Verificado** | `SettingsModal` → `Descargas de escritorio` con MSI/NSIS, SHA-256 copiables y aviso transparente de artefactos CI (90 días / login GitHub). Sin tags ni Releases creados. |
| Preservación de ramas PoC | **Verificado** | `poc/ux-06-tiptap` (`d1a7ce7`) y `poc/ux-07-composite-doc` (`0a975ed`) intactas en Git |
