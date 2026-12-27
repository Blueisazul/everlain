# NT-22 — Paridad de Escritorio Windows y QA Automatizado / Manual

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/mission02-remote-local-parity`

---

## 1. Diagnóstico de desfase en la aplicación de escritorio

- **Causa identificada:** La instalación de escritorio previa en Windows correspondía a una compilación anterior a Etapa 4/5 (todas compartían `version: "0.1.0"` en `tauri.conf.json` sin mostrar el commit compilado en la interfaz). Por eso el usuario veía la app de escritorio operativa pero sin el logo oficial, sin `Configuración`, sin `Vista Documento` y sin las correcciones de Etapa 4/5.
- **Solución de paridad implementada:**
  1. `apps/web/vite.config.ts` inyecta ahora `__EVERLAIN_COMMIT__` (`GITHUB_SHA` o `git rev-parse --short HEAD`) y `__EVERLAIN_BUILD_TIME__` en tiempo de compilación, expuestos mediante `apps/web/src/config/buildInfo.ts`.
  2. **Configuración → Información y versión** muestra ahora `v0.1.0 (<commit>)` y la fecha de compilación, permitiendo verificar al instante si el escritorio coincide exactamente con la versión web publicada.
  3. **Configuración → Descargas de escritorio** corrige el aviso de retención de artefactos CI a **30 días** (coincidente con `.github/workflows/ci.yml`) y aclara explícitamente que actualizar el instalador MSI/NSIS conserva los datos locales en `%LOCALAPPDATA%\com.everlain.notes\EBWebView\Default\IndexedDB\`.
  4. **Sin actualizador externo:** se respeta el principio USD 0 y cero dependencias externas obligatorias.

## 2. Procedimiento reproducible para actualizar la app de escritorio Windows

- **Opción 1 (artefacto CI sin compilar localmente):**
  1. Abrir la ejecución verde más reciente en `https://github.com/Blueisazul/everlain/actions/workflows/ci.yml` sobre `main`.
  2. Descargar `everlain-windows-installers.zip` (incluye `Everlain_0.1.0_x64-setup.exe`, `Everlain_0.1.0_x64_en-US.msi` y `SHA256SUMS.txt` con el logo oficial `everlain-logo.png`, `Configuración` y `Vista Documento`).
  3. Verificar el SHA-256 con `Get-FileHash` y ejecutar el instalador.
- **Opción 2 (compilación local 100 % autónoma):**
  ```powershell
  npm ci
  npm run tauri --workspace=@everlain/web -- build
  ```

## 3. Cobertura QA automatizada (Mission 02)

Nuevas pruebas añadidas:
- `apps/api/src/__tests__/remoteAccess.test.ts` (2 tests): autenticación cross-site HTTPS desde `https://blueisazul.github.io` con `SameSite=None; Secure; HttpOnly`, limpieza de cookie en logout, bloqueo CSRF `403` para orígenes no confiables, y verificación end-to-end de `runBootstrapFromEnv()` sobre el archivo `everlain-auth.db` compartido con `apps/api/src/index.ts`.
- `apps/web/src/__tests__/mission02RemoteLocal.test.tsx` (3 tests): diagnóstico explícito HTTP 405 en Pages, persistencia de URL API solo en modo personal (cero escritura en modo público) y visualización de `v0.1.0 (<commit>)` + retención 30 días en `SettingsModal`.

## 4. QA manual pendiente del propietario (no sustituible por automatización)

1. Instalar el último artefacto `everlain-windows-installers` de `main` y confirmar en **Configuración → Información y versión** que coincide con el commit de GitHub Pages.
2. Verificar en Windows el icono oficial en escritorio/barra de tareas, persistencia tras cerrar/reabrir, modo offline y PIN de bloqueo ([docs/RC1-OWNER-QA.md](docs/RC1-OWNER-QA.md)).
3. Cuando el propietario despliegue su servidor autohospedado, ejecutar `npm run bootstrap:user --workspace=@everlain/api` y probar inicio de sesión remoto desde `https://blueisazul.github.io/everlain/`.
