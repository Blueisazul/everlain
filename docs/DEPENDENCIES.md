# Auditoría de Dependencias y Licencias OSS — Everlain

Todas las dependencias seleccionadas cumplen la restricción de **coste USD 0**, código abierto verificado y ausencia de plugins comerciales o APIs de pago.

## Dependencias principales verificadas

| Tecnología / Paquete | Rol | Licencia | Coste / Restricciones | Estado |
| --- | --- | --- | --- | --- |
| **React 19** (`react`, `react-dom`) | UI declarativa | MIT | USD 0, permisiva | Aprobada |
| **TypeScript** (`typescript`) | Tipado estático | Apache-2.0 | USD 0, permisiva | Aprobada |
| **Vite** (`vite`, `@vitejs/plugin-react`) | Empaquetado y dev server | MIT | USD 0, permisiva | Aprobada |
| **Tailwind CSS v4** (`tailwindcss`, `@tailwindcss/vite`) | Estilos utilitarios | MIT | USD 0, permisiva | Aprobada |
| **Lucide React** (`lucide-react`) | Iconografía ligera | ISC | USD 0, permisiva (equivalente a MIT) | Aprobada |
| **Tauri 2** (`@tauri-apps/cli`, `tauri`) | Escritorio nativo Windows/WebView2 | MIT / Apache-2.0 | USD 0, dual permisiva | Aprobada |
| **RxDB Core** (`rxdb`) | Base de datos reactiva offline-first | Apache-2.0 | USD 0 en core. **Límite gratuito**: máx. 13 colecciones abiertas en paralelo (Everlain usa 4). No se usan plugins premium. | Aprobada con control |
| **Dexie.js** (`dexie`) | Motor IndexedDB gratuito para RxDB (`storage-dexie`) | Apache-2.0 | USD 0, permisiva | Aprobada |
| **MiniSearch** (`minisearch`) | Búsqueda full-text local | MIT | USD 0, permisiva | Aprobada |
| **Hono** (`hono`, `@hono/node-server`) | API HTTP ligera | MIT | USD 0, permisiva | Aprobada |
| **Apache CouchDB 3.x** | Almacenamiento remoto de sincronización (Docker) | Apache-2.0 | USD 0, autohospedado | Aprobada |
| **Node.js `node:sqlite` + `node:crypto`** | Almacenamiento SQLite y autenticación/sesiones propias (ADR-007) | MIT (Node.js) | USD 0, integrado en Node 24 sin compilación nativa | Aprobada |
| **Vitest** (`vitest`, `@testing-library/react`, `jsdom`) | Pruebas automatizadas | MIT | USD 0, permisiva | Aprobada |
| **`fake-indexeddb`** | Simulación de IndexedDB en pruebas de persistencia | Apache-2.0 | USD 0, permisiva | Aprobada |
| **`vite-plugin-pwa`** | Soporte PWA (Service Worker sin caché de `/api/*`) | MIT | USD 0, permisiva | Aprobada |

## Obligaciones de licencias

- **MIT / ISC**: conservar avisos de copyright y licencia en distribuciones.
- **Apache-2.0** (`RxDB`, `Dexie`, `TypeScript`, `CouchDB`, `Tauri`): conservar avisos de licencia/NOTICE y señalar modificaciones si se alteran archivos originales (no se modifican archivos internos de terceros).

## Dependencias explícitamente descartadas

- **RxDB Premium** (`storage-indexeddb`, `storage-opfs`, cifrado comercial): descartadas por licencia comercial de pago.
- **Servicios SaaS** (Auth0, Clerk, Supabase Cloud, Cloudant, Firebase): descartados por restricción de independencia y coste cero.
- **Tiptap** (en MVP): pospuesto como opcional (ver ADR-006) para evitar complejidad y preservar exactamente espacios y texto plano.
