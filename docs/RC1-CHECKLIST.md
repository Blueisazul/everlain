# Everlain — RC1 Acceptance Checklist

**Última actualización:** 2026-12-26 (Mission 01)  
**Estado global de RC1:** **NO DECLARADO** (2 bloqueos externos/manuales + autorización de publicación pendientes).

---

## Matriz de Criterios de Aceptación RC1

| ID | Criterio | Evidencia requerida | Estado |
| --- | --- | --- | --- |
| **RC1-01** | **TypeScript y Build Web/PWA limpios** | `npm run typecheck` y `npm run build` salen con código `0`, sin advertencias de chunks >500 kB y con SW `NetworkOnly` en `/api/*`. | **Verified** |
| **RC1-02** | **Suite de pruebas unitarias, integración, UI y rendimiento** | 100 % de pruebas aprobadas en `@everlain/core` (12/12, incl. 5,000 notas), `@everlain/web` (10/10, incl. `LockScreen`, `ImporterModal`, `CollectionEditor`, `ConflictModal`, `apiBaseUrl`) y `@everlain/api` (9/9, seguridad + CouchDB mock). | **Verified (31/31)** |
| **RC1-03** | **Conectividad Tauri Desktop ↔ API** | URL base de API configurable (`VITE_API_BASE_URL` + defecto `http://127.0.0.1:3001` en `tauri.localhost`) y CSRF/CORS compatibles con WebView2. | **Verified (unit/API)** |
| **RC1-04** | **Bloqueo local con PIN real** | PIN configurable guardado solo como hash salado en modo personal; `LockScreen` rechaza PIN incorrecto y desbloquea solo con coincidencia. | **Verified** |
| **RC1-05** | **Privacidad estricta en modo público (Regla 5)** | Sincronización de `deviceMode` desde sesión del servidor al recargar, recreación de `syncRef`, limpieza de estado UI/storage en logout y auto-revocación. | **Verified** |
| **RC1-06** | **Endurecimiento de seguridad API y dependencias directas** | `@hono/node-server` actualizado (`1.19.18`, 0 High advisories), `rateLimit.ts` acotado con `TRUST_PROXY`, payloads `/api/sync/*` validados (`400`/`413`), sin contraseña CouchDB por defecto, `SECURE_COOKIES` configurable, 0 secretos en Git. | **Verified** |
| **RC1-07** | **Independencia tecnológica y coste USD 0** | 100 % dependencias OSS permisivas (MIT/Apache-2.0/ISC), sin servicios SaaS ni plugins premium de RxDB. | **Verified** |
| **RC1-08** | **Integración real con Apache CouchDB 3.4 vía Docker / CI** | `apache/couchdb:3.4` (`/_up` saludable) + 2 instancias sincronizando create/update/delete, desconexión/reconexión, conflictos y aislamiento A vs B. | **Verified (CI)** *(GitHub Actions run `52051505235` aprobó `Live Apache CouchDB 3.4 Multi-Instance Sync` ejecutando `couchdbLive.test.ts` sobre `apache/couchdb:3.4` vivo)* |
| **RC1-09** | **Instalación y QA manual en Windows** | Instalar `Everlain_0.1.0_x64-setup.exe` o `.msi` (descargables desde artefacto CI `17952557319` o locales), validar CRUD, cierre/reapertura con persistencia WebView2 y edición offline en ventana gráfica. | **Blocked (Manual)** *(Artefacto CI publicado y binario lanzado; requiere prueba interactiva del propietario)* |
| **RC1-10** | **Publicación en GitHub (`main`) y etiqueta RC1** | `main` reconciliado en GitHub con CI verde y GitHub Pages desplegando la app real. Se requiere aprobación explícita del propietario para declarar y etiquetar `v0.1.0-rc.1`. | **Blocked (Owner Approval)** |
