# NT-20 — Revisión Integral de Arquitectura e Independencia Tecnológica (Etapa 5)

- **Fecha:** 2026-12-27
- **Restricción verificada:** **USD 0 de coste operativo y cero dependencias obligatorias de servicios de terceros.**

## 1. Auditoría de componentes y licencias

| Capa | Tecnología | Licencia | Dependencia externa obligatoria | Estado |
| --- | --- | --- | --- | --- |
| Core / Lógica | TypeScript + MiniSearch | MIT | Ninguna | **Verificado** |
| Web / PWA | React 19, Vite 6, Tailwind CSS v4, `lucide-react`, `vite-plugin-pwa` | MIT / ISC | Ninguna (100 % estático autohospedable) | **Verificado** |
| Persistencia local | RxDB Open Core + Dexie (`storage-dexie` / `storage-memory`) | Apache-2.0 | Ninguna (cero plugins premium RxDB) | **Verificado** |
| Editor enriquecido | `@tiptap/core`, `@tiptap/pm`, `@tiptap/react`, `@tiptap/starter-kit`, `extension-task-*`, `extension-table*` | MIT | Ninguna (cero Tiptap Pro / Cloud / AI) | **Verificado** |
| Escritorio | Tauri 2 + WebView2 | MIT / Apache-2.0 | Ninguna | **Verificado** |
| Backend API | Hono + `@hono/node-server` + `node:sqlite` + `node:crypto` (`scrypt`) | MIT / Node built-in | Ninguna | **Verificado** |
| Sincronización | `SqliteSyncStore` / `CouchDbSyncStore` (Apache CouchDB 3.4) | Apache-2.0 | Ninguna (Docker Compose / servidor propio) | **Verificado** |

## 2. Verificación de red, CDN, telemetría y privacidad

- **Llamadas externas / CDN / Tracking:** 0 CDNs externos en `index.html`, 0 scripts de analítica, 0 telemetría obligatoria. Todos los iconos y el logo oficial `everlain-logo.png` se sirven localmente desde el propio bundle/directorio `public/`.
- **Service Worker (`vite.config.ts`):** `navigateFallbackDenylist: [/^\/api\//]` y `NetworkOnly` en `/api/*`, impidiendo cachear respuestas privadas.
- **Modo público/compartido:** almacenamiento exclusivo en RAM (`storage-memory`) y limpieza completa al cerrar sesión.
- **Desacoplamiento de GitHub:** GitHub Pages y GitHub Actions se utilizan dentro de su capa gratuita como canales opcionales de publicación/CI. Toda la aplicación web (`apps/web/dist`), la API (`apps/api`) y CouchDB (`docker-compose.yml`) son 100 % desplegables en infraestructura propia (Nginx/Caddy + Node.js + CouchDB/SQLite) sin depender de GitHub.

## 3. Veredicto

Everlain mantiene **coste operativo USD 0**, soberanía total de datos, funcionamiento offline-first real y arquitectura 100 % OSS autohospedable tras la consolidación de Etapa 4 y Etapa 5.
