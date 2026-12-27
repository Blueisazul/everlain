# Auditoría de Independencia Tecnológica y Operación Autónoma (`docs/INDEPENDENCE-AUDIT.md`)

**Fecha:** 2026-12-27  
**Principio verificado:** Everlain debe poder desplegarse, ejecutarse, sincronizarse y respaldarse al 100 % en infraestructura controlada por su propietario, con **coste operativo USD 0**, incluso si GitHub o GitHub Pages dejan de estar disponibles.

---

## 1. Matriz de Componentes: Opcionales vs. Imprescindibles

| Componente | Clasificación | ¿Imprescindible para ejecutar Everlain? | Alternativa 100 % Autohospedada (USD 0) |
| --- | --- | --- | --- |
| **GitHub (Repositorio Git)** | Servicio de desarrollo opcional | **NO** | Cualquier servidor Git propio (Forgejo / Gitea / Git bare sobre SSH). El repositorio es estándar Git sin hooks propietarios. |
| **GitHub Pages (`deploy-pages.yml`)** | Hosting estático opcional | **NO** | Servir `apps/web/dist` desde Nginx, Caddy, Apache HTTP Server o un servidor Node estático en LAN/VPS propio con `VITE_BASE_PATH=/`. |
| **GitHub Actions (`ci.yml`)** | CI/CD gratuito opcional | **NO** | Compilar localmente con `npm run build`, `npm test`, `npm run tauri build` o usar Forgejo Actions / Woodpecker CI autohospedado. |
| **Apache CouchDB 3.4** | Almacenamiento de sincronización autohospedado | **Solo para sincronización remota** (opcional para uso local) | Contenedor propio (`docker compose up -d`), instalación nativa Linux/Windows, o `EVERLAIN_SYNC_BACKEND=sqlite` (sin CouchDB ni Docker). |
| **Everlain API (`apps/api` — Hono + Node 24)** | Backend propio | **Solo para sincronización multi-dispositivo** | Proceso Node.js 24 puro (`npm run start --workspace=@everlain/api`), systemd, PM2 o contenedor Docker propio. |
| **Almacenamiento Local (RxDB + Dexie / Memory)** | Núcleo offline-first | **SÍ (100 % local)** | IndexedDB nativo del navegador / WebView2 (`personal`) o RAM efímera (`public`). Cero llamadas de red externas. |
| **Runtime de Escritorio (Tauri 2 + WebView2)** | Empaquetado nativo Windows | **Solo para app de escritorio** | Binario compilado localmente con Rust + Cargo + MSVC; WebView2 viene integrado en Windows 10/11. Sin telemetría ni auto-updater comercial. |
| **Respaldos (`everlain-backup` v2 JSON)** | Portabilidad de datos | **SÍ (100 % local)** | Archivos JSON abiertos y legibles por humanos con manifiesto v2, validables y restaurables sin conexión ni servidores externos. |
| **Instalación y Actualizaciones** | Distribución | **Independiente** | Instaladores MSI y NSIS generables en cualquier PC Windows con `npm run tauri build`, distribuibles por LAN, USB o servidor HTTP propio. |

---

## 2. Auditoría de Dependencias de Red en Tiempo de Ejecución

- **Cero llamadas a CDNs externos:** Fuentes, iconos (`lucide-react`), CSS (Tailwind v4 compilado) y JS están 100 % empaquetados dentro de `apps/web/dist`.
- **Cero telemetría o analítica:** Ningún SDK de tracking, Sentry, Google Analytics o Firebase Runtime está importado ni ejecutado.
- **CSP en Tauri (`tauri.conf.json`):** `default-src 'self'`; las únicas conexiones externas permitidas son hacia el endpoint de Everlain API configurado por el propietario (`VITE_API_BASE_URL` o `http://127.0.0.1:3001`).
- **PWA Service Worker (`vite.config.ts`):** Precachea únicamente assets propios locales y fuerza `NetworkOnly` en `/api/*` (nunca cachea datos privados ni depende de CDNs de Workbox).

---

## 3. Veredicto de Independencia

**APROBADO (`USD 0`, 100 % Autohospedable).** Si GitHub, GitHub Pages y GitHub Actions desaparecieran mañana, Everlain seguiría funcionando offline en escritorio y web, compilando localmente (`npm run build` / `tauri build`) y sincronizando entre dispositivos mediante `Everlain API` + `Apache CouchDB` (o `SQLite`) en cualquier máquina del propietario.
