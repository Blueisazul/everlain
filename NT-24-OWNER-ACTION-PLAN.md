# NT-24 — Plan de Acciones Exclusivas del Propietario

Este documento contiene **únicamente** las acciones que requieren tu intervención física, infraestructura propia, credenciales privadas o decisión de producto. Todo lo automatizable (reparaciones técnicas, CI, GitHub Pages `workflow`, consolidación de worktrees, logo oficial y pruebas automatizadas) ya fue ejecutado y verificado.

---

## Prioridad 1 — Validación manual en Windows (requisito para RC1)

1. Abre la ejecución verde más reciente en `main` en `https://github.com/Blueisazul/everlain/actions/workflows/ci.yml`.
2. Descarga el artefacto `everlain-windows-installers.zip` (retención 30 días).
3. Descomprime y verifica el hash SHA-256 en PowerShell:
   ```powershell
   Get-FileHash .\Everlain_0.1.0_x64-setup.exe -Algorithm SHA256
   Get-Content .\SHA256SUMS.txt
   ```
4. Instala `Everlain_0.1.0_x64-setup.exe` (o `.msi`). Tus notas existentes en `%LOCALAPPDATA%\com.everlain.notes` se conservan.
5. Abre Everlain y confirma en **Configuración → Información y versión** que el commit coincide con `main`.
6. Completa los casos **QA-01 a QA-07** (y **QA-08** si levantas el backend) en [docs/RC1-OWNER-QA.md](docs/RC1-OWNER-QA.md).

---

## Prioridad 2 — Despliegue de tu servidor propio y provisión de la cuenta `Santi` (si deseas sincronización remota)

> **Recomendación de arquitectura (NT-23):** Para evitar bloqueos de cookies de terceros en Safari/Firefox/Brave, despliega `apps/web/dist` y `/api/*` bajo **el mismo dominio propio** mediante Caddy o Nginx (Escenario A).

1. En tu equipo/servidor propio, copia `.env.example` a `.env` y configura `EVERLAIN_SYNC_BACKEND=sqlite` (sencillo, sin Docker) o `couchdb` (`docker compose up -d`).
2. Provisiona tu cuenta personal `Santi` una sola vez (sin escribir tu contraseña en archivos versionados):
   ```powershell
   $env:EVERLAIN_BOOTSTRAP_USER="Santi"
   $env:EVERLAIN_BOOTSTRAP_PASSWORD="<tu-contraseña-segura>"
   $env:EVERLAIN_MUST_CHANGE_PASSWORD="true"
   npm run bootstrap:user --workspace=@everlain/api
   ```
3. Configura `apps/api` como servicio persistente (`systemd` en Linux, `NSSM` en Windows o `docker compose up -d`) siguiendo [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Prioridad 3 — Decisión de aprobación RC1 y distribución pública permanente

Una vez completada la Prioridad 1 sin errores bloqueantes:
1. Autoriza expresamente la creación de la etiqueta **`v0.1.0-rc.1`** y la publicación de la **GitHub Release** con `Everlain_0.1.0_x64-setup.exe`, `Everlain_0.1.0_x64_en-US.msi` y `SHA256SUMS.txt` (enlaces permanentes, gratuitos y sin inicio de sesión en GitHub).
2. Tras esa autorización, actualizaremos **Configuración → Descargas de escritorio** para apuntar a los enlaces permanentes de la Release.
