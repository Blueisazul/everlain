# Despliegue y Distribución — Everlain

Everlain opera **sin costes obligatorios de servicios comerciales ni dependencias SaaS** (únicamente el hardware, electricidad, conexión o dominio opcional que ya posea el propietario) y puede desplegarse completamente en infraestructura propia o ejecutarse localmente.

---

## 1. Aplicación Web / PWA en GitHub Pages

- **URL pública:** `https://blueisazul.github.io/everlain/`
- **Workflow:** [.github/workflows/deploy-pages.yml](../.github/workflows/deploy-pages.yml)
- **Cómo se compila:**
  - Ejecuta `VITE_BASE_PATH=/everlain/ npm run build --workspace=@everlain/web`.
  - Copia `apps/web/dist/index.html` a `apps/web/dist/404.html` para soportar acceso directo a rutas SPA.
  - Añade `.nojekyll` para evitar procesamiento Jekyll de GitHub Pages.
  - Despliega `apps/web/dist` mediante `actions/deploy-pages@v4`.
- **Requisito en el repositorio de GitHub:** En **Settings → Pages → Build and deployment → Source**, debe estar seleccionado **GitHub Actions** (en lugar de *Deploy from a branch*, que renderiza `README.md` con Jekyll).
- **Seguridad:** GitHub Pages sirve únicamente el frontend estático (offline-first). No se publican credenciales, secretos ni la API backend.

---

## 2. Instaladores de Escritorio Windows (Tauri 2 — MSI y NSIS)

### Compilación local reproducible
```bash
npm ci
npm run tauri --workspace=@everlain/web -- build
```
Salida generada:
- MSI: `apps/web/src-tauri/target/release/bundle/msi/Everlain_0.1.0_x64_en-US.msi`
- NSIS: `apps/web/src-tauri/target/release/bundle/nsis/Everlain_0.1.0_x64-setup.exe`

### Descarga desde artefactos de GitHub Actions (sin crear Release oficial)
El workflow [.github/workflows/ci.yml](../.github/workflows/ci.yml) incluye el job **`Windows Desktop Installers (MSI + NSIS)`**, que compila ambos instaladores en `windows-latest`, genera `SHA256SUMS.txt` y los publica durante 30 días como artefacto **`everlain-windows-installers`**.

**Pasos para descargar e instalar:**
1. Abre `https://github.com/Blueisazul/everlain/actions/workflows/ci.yml`.
2. Selecciona la ejecución más reciente aprobada en `main`.
3. En la sección **Artifacts**, descarga `everlain-windows-installers.zip`.
4. Descomprime el archivo y verifica el hash SHA-256 contra `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\Everlain_0.1.0_x64-setup.exe -Algorithm SHA256
   ```
5. Ejecuta `Everlain_0.1.0_x64-setup.exe` (NSIS) o `Everlain_0.1.0_x64_en-US.msi` (MSI).
6. En Windows, Everlain almacena los datos locales persistentes (modo personal) en `%LOCALAPPDATA%\com.everlain.notes\EBWebView\Default\IndexedDB\`.

---

## 3. Backend Autohospedado (Everlain API + Apache CouchDB 3.4)

```bash
cp .env.example .env
# Edita .env con una contraseña fuerte para COUCHDB_PASSWORD
docker compose up -d
```

- **CouchDB 3.4:** `http://127.0.0.1:5984` (nunca exponer a Internet ni con credenciales en el frontend).
- **Everlain API:** `http://127.0.0.1:3001` (`GET /api/health`).
- **HTTPS / Producción (acceso remoto desde GitHub Pages u otro dominio):**
  1. Colocar un proxy inverso con TLS (Caddy / Nginx) delante de `everlain-api` (`127.0.0.1:3001`) o exponer la API mediante una VPN autogestionada (WireGuard).
  2. En `.env` definir:
     ```env
     TRUSTED_ORIGINS=http://localhost:5173,http://tauri.localhost,https://tauri.localhost,https://blueisazul.github.io
     SECURE_COOKIES=true
     COOKIE_SAME_SITE=none
     TRUST_PROXY=true
     ```
  3. Provisionar la cuenta personal una sola vez (sin escribir contraseñas en archivos versionados):
     ```powershell
     $env:EVERLAIN_BOOTSTRAP_USER="Santi"
     $env:EVERLAIN_BOOTSTRAP_PASSWORD="<tu-contraseña-segura>"
     npm run bootstrap:user --workspace=@everlain/api
     ```
  4. En la interfaz web o de escritorio, abrir **Configuración → Sincronización** y guardar la URL HTTPS de tu API propia. Ver arquitectura completa y advertencia sobre cookies de terceros en [NT-21-REMOTE-ACCESS-AND-LOCAL-MODE.md](../NT-21-REMOTE-ACCESS-AND-LOCAL-MODE.md) y [NT-23-REPOSITORY-CLOSURE-AND-RELEASE-READINESS.md](../NT-23-REPOSITORY-CLOSURE-AND-RELEASE-READINESS.md).

### Recomendación de despliegue remoto fiable (Escenario A — Mismo Origen)

> **Importante sobre cookies de terceros:** Los navegadores modernos (Safari ITP, Firefox ETP Strict, Brave y políticas de privacidad en Chrome) pueden bloquear cookies `SameSite=None` cuando el frontend está en `blueisazul.github.io` y la API en un dominio distinto. Para **fiabilidad del 100 % en todos los navegadores**, sirve `apps/web/dist` y `/api/*` bajo **el mismo dominio propio** mediante Caddy o Nginx (cookies `SameSite=Lax` de primer origen, cero dependencia de GitHub en tiempo de ejecución).

### Ejecución persistente de la API como servicio (sin comandos manuales diarios)

- **Linux (`systemd`):** crear `/etc/systemd/system/everlain-api.service` apuntando a `npm run start --workspace=@everlain/api` con `WorkingDirectory=/ruta/a/everlain`, `EnvironmentFile=/ruta/a/everlain/.env`, `Restart=always`, y activar con `sudo systemctl enable --now everlain-api`.
- **Windows (`NSSM` — Non-Sucking Service Manager, dominio público / OSS):** instalar el servicio apuntando a `node.exe` / `tsx src/index.ts` en `apps/api`, definir variables de entorno (`EVERLAIN_DATA_DIR`, `EVERLAIN_SYNC_BACKEND=sqlite`, `TRUSTED_ORIGINS`) y configurar inicio automático.
- **Docker Compose (Linux/Windows con Docker):** `docker compose up -d` incluye `restart: unless-stopped` y healthchecks en `couchdb` y `api`.
