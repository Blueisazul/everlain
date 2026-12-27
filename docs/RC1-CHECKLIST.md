# Everlain — RC1 Acceptance Checklist

**Última actualización:** 2026-12-27 (Mission 03)  
**Estado global de RC1:** **NO DECLARADO** (pendiente QA manual interactivo del propietario en Windows y aprobación explícita para etiquetar RC1).

---

## Matriz de Criterios de Aceptación RC1

| ID | Criterio | Evidencia requerida | Estado |
| --- | --- | --- | --- |
| **RC1-01** | **TypeScript y Build Web/PWA limpios** | `npm run typecheck` y `npm run build` con código `0`, 0 advertencias de chunks >500 kB, SW `NetworkOnly` en `/api/*` e identidad visual `everlain-logo.png`. | **Verificado automáticamente** |
| **RC1-02** | **Suite de pruebas unitarias, integración, UI, seguridad y rendimiento** | 100 % de pruebas aprobadas en `@everlain/core` (21/21), `@everlain/web` (31/31) y `@everlain/api` (13/13 + suite live CouchDB 3.4 en CI). | **Verificado automáticamente (65/65 + CI CouchDB)** |
| **RC1-03** | **Conectividad Tauri Desktop ↔ API y paridad Web/Escritorio** | URL base de API configurable, trazabilidad `v0.1.0 (<commit>)` en Configuración y CSRF/CORS compatibles con WebView2. | **Verificado automáticamente** |
| **RC1-04** | **Bloqueo local con PIN real** | PIN guardado solo como hash salado SHA-256 en modo personal; `LockScreen` rechaza PIN incorrecto y desbloquea con coincidencia. | **Verificado automáticamente** |
| **RC1-05** | **Privacidad estricta en modo público (Regla 5) y aislamiento de checkpoints** | Modo público en RAM (`storage-memory`), sin escritura de URL API ni notas en `localStorage`/IndexedDB; checkpoints de sincronización aislados por `ownerId`. | **Verificado automáticamente** |
| **RC1-06** | **Endurecimiento de seguridad API y acceso remoto** | `EverlainAuthService` (`scryptSync` + `timingSafeEqual`), respuestas JSON estrictas (`404`/`409`/`401`/`500`), soporte `SameSite=Lax`/`None; Secure`, `TRUST_PROXY`, `permissions: contents: read` en CI y 0 secretos en Git. | **Verificado automáticamente** |
| **RC1-07** | **Independencia tecnológica (sin servicios comerciales obligatorios)** | 100 % dependencias OSS permisivas (MIT/Apache-2.0/ISC), sin SaaS obligatorio, sin CDNs externos ni plugins premium de RxDB/Tiptap. | **Verificado automáticamente** |
| **RC1-08** | **Integración real con Apache CouchDB 3.4 en CI** | Job `Live Apache CouchDB 3.4 Multi-Instance Sync` en verde sobre contenedor vivo `apache/couchdb:3.4` (`couchdbLive.test.ts`). | **Verificado automáticamente (CI)** |
| **RC1-09** | **GitHub Pages configurado en modo GitHub Actions (`workflow`)** | `build_type: "workflow"` confirmado vía API de GitHub; `https://blueisazul.github.io/everlain/` sirve la app React/PWA + `everlain-logo.png` (`HTTP 200`). | **Verificado automáticamente** |
| **RC1-10** | **Instalación y QA manual en Windows (QA-01 a QA-08)** | Instalar último artefacto `everlain-windows-installers` de `main` y completar [docs/RC1-OWNER-QA.md](RC1-OWNER-QA.md) en equipo Windows real. | **Pendiente (QA manual del propietario)** |
| **RC1-11** | **Aprobación y publicación de etiqueta RC1 / GitHub Release** | Requiere aprobación expresa del propietario tras completar QA manual. | **Pendiente (Aprobación del propietario)** |
