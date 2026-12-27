# NT-21 — Acceso Remoto Autohospedado, Diagnóstico HTTP 405 y Modo Local Independiente

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/mission02-remote-local-parity`
- **Commit base verificado:** `6a11954`
- **Coste operativo:** USD 0 (100 % OSS, autohospedable)

---

## 1. Diagnóstico del error `/api/auth/login` → HTTP 405 y HTML en GitHub Pages

1. **Qué ocurre exactamente:**
   - En `https://blueisazul.github.io/everlain/`, cuando `VITE_API_BASE_URL` y la URL autohospedada en `Configuración → Sincronización` están vacías, `resolveApiBaseUrl()` devuelve `''` (mismo origen).
   - Al pulsar *Iniciar sesión*, el navegador envía `POST https://blueisazul.github.io/api/auth/login`.
   - GitHub Pages es un servidor Nginx **estrictamente estático** (sin runtime de backend): rechaza peticiones `POST` con **HTTP 405 Method Not Allowed** y cuerpo HTML (`<html><head><title>405 Not Allowed</title>...`).
2. **Separación conceptual obligatoria:**
   - **Aplicación estática (GitHub Pages):** entrega el frontend React/PWA (`HTML/JS/CSS/logo`). No ejecuta la API ni almacena notas de usuarios.
   - **Persistencia local (Modo Local):** RxDB + Dexie (IndexedDB) en el propio navegador o WebView2. Funciona **100 % sin cuenta y sin backend**.
   - **Autenticación remota:** API Hono (`apps/api`) ejecutada en tu propio servidor/equipo.
   - **Sincronización entre dispositivos:** `EverlainSyncEngine` contra tu API Hono (`SqliteSyncStore` o `CouchDbSyncStore` con Apache CouchDB 3.4).
3. **Corrección aplicada (sin ocultar el error ni simular login):**
   - `parseApiJsonResponse()` en `apps/web/src/auth/authClient.ts` detecta explícitamente HTTP 405 + HTML y explica por qué ocurrió y cómo continuar en modo local o configurar una API autohospedada.
   - `AuthModal.tsx` incluye el botón directo **«Continuar en modo local (sin cuenta)»** cuando se detecta GitHub Pages sin API configurada.
   - En `apps/api/src/app.ts` se añadió soporte para cookies cross-site seguras (`COOKIE_SAME_SITE=none` junto a `SECURE_COOKIES=true`) y `Accept` en CORS `allowHeaders`, resolviendo el bloqueo de cookies `SameSite=Lax` cuando GitHub Pages (`https://blueisazul.github.io`) se conecta a una API HTTPS autohospedada en otro dominio.

---

## 2. Modo Local Independiente (sin backend)

- Cualquier persona puede abrir `https://blueisazul.github.io/everlain/` y trabajar de inmediato sin cuenta ni servidor:
  - Creación, edición, búsqueda, vista Documento, Papelera, Duplicados e importación/exportación `everlain-backup` v2 funcionan 100 % offline.
  - Los datos se persisten en IndexedDB del navegador en modo **Personal** (o solo RAM en modo **Público / Compartido**, donde tampoco se persiste la URL de API en `localStorage`).
  - Al conectarse a una cuenta sincronizada, el repositorio asigna `ownerId` de la sesión verificada sin mezclar silenciosamente sesiones de modo público en IndexedDB.

---

## 3. Diseño de Acceso Remoto Autohospedado (USD 0)

```mermaid
flowchart LR
    Web["GitHub Pages / PWA\n(https://blueisazul.github.io/everlain/)"]
    Desk["Everlain Escritorio\n(Windows Tauri 2 · WebView2)"]
    Proxy["Proxy TLS propio\n(Caddy / Nginx · HTTPS)\no túnel VPN WireGuard"]
    API["Everlain API (Hono)\n127.0.0.1:3001\nAuth scrypt + Sync Gateway"]
    DB["SQLite (1 archivo)\no Apache CouchDB 3.4"]

    Web -- "HTTPS + CORS + CSRF + SameSite=None" --> Proxy
    Desk -- "HTTPS / LAN / Localhost" --> Proxy
    Proxy --> API
    API --> DB
```

### Comparativa de alternativas autohospedadas

| Criterio | Opción A: API HTTPS autohospedada en Internet (Caddy/Nginx + Let's Encrypt) | Opción B: VPN autogestionada (WireGuard) |
| --- | --- | --- |
| **Acceso desde cualquier dispositivo** | Directo desde cualquier navegador (incluso equipos sin cliente VPN) | Requiere tener el perfil WireGuard activo en el dispositivo cliente |
| **Configuración única del servidor** | Dominio + Caddy TLS automático + `TRUSTED_ORIGINS=https://blueisazul.github.io`, `SECURE_COOKIES=true`, `COOKIE_SAME_SITE=none`, `TRUST_PROXY=true` | Servidor WireGuard en router/mini-PC + HTTPS interno o HTTP en LAN privada |
| **Superficie de exposición** | Expone solo el puerto 443 del proxy inverso (CouchDB y SQLite permanecen en `127.0.0.1`) | Cero puertos HTTP expuestos a Internet; solo puerto UDP de WireGuard |
| **Coste operativo** | USD 0 (usando hardware propio / subdominio DDNS gratuito + Let's Encrypt) | USD 0 (100 % OSS) |
| **Riesgos y mitigación** | Requiere TLS obligatorio, rate limiting activo (ya incluido en Hono), contraseñas fuertes y actualizaciones de SO | Sin acceso si el dispositivo prestado no permite instalar WireGuard |

### Configuración única del servidor (resumen)

1. Copiar `.env.example` a `.env` en tu servidor propio y configurar:
   - `EVERLAIN_SYNC_BACKEND=sqlite` (más sencillo) o `couchdb`
   - `TRUSTED_ORIGINS=http://localhost:5173,http://tauri.localhost,https://tauri.localhost,https://blueisazul.github.io`
   - `SECURE_COOKIES=true`, `COOKIE_SAME_SITE=none`, `TRUST_PROXY=true`
2. Provisionar la cuenta `Santi` una sola vez (ver sección 4).
3. Arrancar `apps/api` como servicio persistente (systemd / NSSM en Windows / Docker Compose) detrás de Caddy/Nginx con HTTPS.
4. En Everlain (GitHub Pages o escritorio), ir a **Configuración → Sincronización**, guardar `https://api.tu-dominio.tld` y autenticarse con `Santi`.

---

## 4. Auditoría de la cuenta `Santi` y corrección de ruta SQLite

- **Hallazgo corregido:** `apps/api/src/index.ts` abría `data/everlain-auth.db`, mientras `apps/api/src/scripts/bootstrapUser.ts` apuntaba por defecto a `data/everlain-auth.sqlite`. Se unificó ambos para usar `resolve(EVERLAIN_DATA_DIR || './data', 'everlain-auth.db')` (respetando `EVERLAIN_AUTH_DB_PATH` si se define).
- **Verificación (`remoteAccess.test.ts` + `authBootstrap.test.ts`):**
  - Idempotencia estricta (no duplica ni sobrescribe).
  - `scryptSync` + sal aleatoria de 16 bytes + `timingSafeEqual`.
  - `must_change_password = 1` por defecto.
  - Cero contraseñas en código, documentación, commits o logs.
- **Estado actual:** El backend remoto del propietario aún no está desplegado en una URL pública, y la contraseña personal de `Santi` no figura en el contexto seguro de esta sesión (no se inventaron credenciales). En el servidor propio, ejecutar una sola vez:

```powershell
$env:EVERLAIN_BOOTSTRAP_USER="Santi"
$env:EVERLAIN_BOOTSTRAP_PASSWORD="<tu-contraseña-segura>"
npm run bootstrap:user --workspace=@everlain/api
```

---

## 5. Auditoría real de GitHub Pages (Bloque 7)

Consulta verificada contra la API de GitHub (`gh api repos/Blueisazul/everlain/pages`):
- `html_url`: `https://blueisazul.github.io/everlain/` (`HTTP 200`, `https_enforced: true`, `status: built`).
- `build_type`: **`legacy`** en el metadato del repositorio, aunque `actions/deploy-pages@v4` despliega correctamente el artefacto de `apps/web/dist` en cada push a `main`. Recomendación no destructiva: confirmar en **GitHub → Settings → Pages → Source** la selección **GitHub Actions** para eliminar el estado `legacy`.
