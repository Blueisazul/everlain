# NT-23 — Cierre de Repositorio, Validación de Seguridad y Preparación de Release (Mission 03)

- **Fecha:** 2026-12-27
- **Commit base verificado:** `6ae659e` (`main`)
- **Backup de recuperación creado:** `backup/pre-mission03-main` (`6ae659e`)
- **Rama de trabajo:** `feat/mission03-repository-closure`
- **Condición operativa:** **Sin costes obligatorios de servicios comerciales ni dependencias SaaS** (100 % OSS autohospedable; los costes de hardware, electricidad, conexión a Internet o dominio opcional corren por cuenta de la infraestructura propia del propietario).

---

## 1. Estado inicial y final del repositorio

- **Inicial:** `main` limpio en `6ae659e`, único directorio físico `everlain`, PRs #1–#4 fusionados, todas las ramas PoC y de recuperación preservadas. GitHub Pages estaba en `build_type: "legacy"`.
- **Final:** `build_type` de GitHub Pages migrado limpiamente a **`workflow` (GitHub Actions)** mediante la API oficial de GitHub; endurecimientos aplicados en `.github/workflows/ci.yml`, `docker-compose.yml` y `syncEngine.ts`; documentación reconciliada; **65/65 pruebas locales aprobadas** + CouchDB 3.4 vivo + instaladores Windows MSI/NSIS en CI.

## 2. Hallazgos clasificados por severidad y correcciones

| Severidad | Hallazgo | Estado | Acción aplicada |
| --- | --- | --- | --- |
| **Alta** | Cookies de terceros bloqueadas por defecto en Safari ITP / Firefox ETP Strict / Brave si GitHub Pages (`blueisazul.github.io`) llama a una API en otro dominio (Escenario C). | **Documentado con arquitectura fiable** | Se documenta explícitamente la limitación del Escenario C y se recomienda **Escenario A (mismo origen vía proxy inverso Caddy/Nginx)** con cookies `SameSite=Lax` de primer origen. |
| **Alta** | GitHub Pages figuraba con `build_type: "legacy"` en la API del repositorio. | **Corregido y verificado** | Actualizado a `build_type: "workflow"` vía `gh api -X PUT repos/Blueisazul/everlain/pages -f build_type=workflow`. |
| **Alta** | `.github/workflows/ci.yml` no declaraba `permissions: contents: read` (mínimo privilegio). | **Corregido** | Añadido `permissions: contents: read` en el nivel superior de `ci.yml`. |
| **Media** | `docker-compose.yml` omitía `COOKIE_SAME_SITE`, `TRUST_PROXY` y `healthcheck` en el servicio `api`. | **Corregido** | Añadidos `COOKIE_SAME_SITE`, `TRUST_PROXY`, `EVERLAIN_SYNC_BACKEND` configurable y `healthcheck` contra `/api/health`. |
| **Media** | `EverlainSyncEngine` almacenaba checkpoints bajo una única clave global en `localStorage`. | **Corregido** | Aislamiento de checkpoints por `ownerId` (`everlain_sync_checkpoints_v1:<ownerId>`) con retrocompatibilidad. |
| **Media** | `npm audit`: 17 avisos (12 transitivos de conectores opcionales no usados en `rxdb@16.21.1`: `firebase`, `mongodb`, `ws`, `ajv`; 3 en devDependencies `vitest`/`jsdom`/`workbox-build`; 1 moderado en `@hono/node-server` `serveStatic` que Everlain API no utiliza). | **Auditado y documentado (deuda no bloqueante)** | No se fuerza actualización mayor a `rxdb@17.8.0`, `@hono/node-server@2.2.0` ni `vitest@5` para evitar migraciones destructivas. Documentado en sección 6. |
| **Baja** | Desfases documentales en `README.md`, `docs/RC1-CHECKLIST.md`, `docs/RC1-OWNER-QA.md` y `docs/DEPLOYMENT.md`. | **Corregido** | Reconciliación completa con estado real, cifras de pruebas (65/65), guías systemd/NSSM y separación estricta entre verificado automáticamente y pendiente manual. |

## 3. Auditoría de autenticación remota (Escenarios A, B y C)

| Escenario | Arquitectura | Cookies / Navegadores | Seguridad y Privacidad | Recomendación |
| --- | --- | --- | --- | --- |
| **A (Recomendado)** | Frontend (`apps/web/dist`) y API (`/api/*`) bajo **el mismo dominio propio** detrás de Caddy o Nginx con TLS | Cookies **primer origen** (`HttpOnly; Secure; SameSite=Lax`). **100 % fiable en Safari, Firefox, Chrome, Edge y móvil.** | Máxima. Cero dependencia de GitHub en tiempo de ejecución. | **Opción principal para uso diario remoto.** |
| **B (Alternativa)** | Subdominios del mismo dominio registrable (`app.midominio.tld` + `api.midominio.tld`) | Same-site (`SameSite=Lax` + `Domain=.midominio.tld` o proxy). Fiable en navegadores modernos. | Alta (requiere configuración cuidadosa de `Domain` y CORS). | Válida si se separan hosts bajo un mismo dominio propio. |
| **C (Limitado)** | GitHub Pages (`blueisazul.github.io`) + API en dominio externo distinto | Requiere `SameSite=None; Secure` (**cookie de terceros**). **Bloqueada por defecto en Safari ITP, Firefox ETP Strict y Brave.** | Menor fiabilidad cross-browser. No se oculta ni se sustituye con tokens inseguros en `localStorage`. | **No recomendada como arquitectura universal**; usar solo en navegadores permisivos o sustituir por Escenario A / WireGuard. |

## 4. Modo local, sincronización y superficies Web/PWA/Windows

- **Modo local independiente:** Verificado automáticamente (`mission03Closure.test.ts` + `persistence.test.ts` + `backupRestore.test.ts`): CRUD completo, Vista Documento, Papelera, Duplicados y respaldos `everlain-backup` v2 funcionan 100 % sin cuenta ni servidor, conservando los datos ante caídas de red o API apagada.
- **Sincronización y autoservicio:** SQLite funciona sin Docker (`EVERLAIN_SYNC_BACKEND=sqlite`); Apache CouchDB 3.4 es opcional y probado en vivo en CI. Guías persistentes para Linux (`systemd`), Windows (`NSSM`) y `docker compose up -d` añadidas en `docs/DEPLOYMENT.md`.
- **Paridad Web/PWA/Windows:** `EVERLAIN_BUILD_INFO` muestra `v0.1.0 (<commit>)` y fecha de compilación en `Configuración → Información y versión`. Alternativas OSS permanentes para instaladores (sin crear Releases todavía): GitHub Releases públicas (gratuitas, permanentes, sin login) o servidor estático propio (Caddy/Nginx junto al Escenario A).

## 5. Auditoría de dependencias y licencias (Bloque 7)

| Paquete | Función | Licencia | Obligatoriedad | Sustituible |
| --- | --- | --- | --- | --- |
| `react` / `react-dom` | UI SPA | MIT | Producción (Web/Desktop) | Sí (arquitectura desacoplada en `@everlain/core`) |
| `tailwindcss` / `lucide-react` | Estilos e iconos | MIT / ISC | Producción (UI) | Sí |
| `rxdb` (Open Core) + `dexie` + `rxjs` | Persistencia offline IndexedDB / RAM | Apache-2.0 | Producción (Web/Desktop) | Sí (tras interfaz `EverlainRepository`) |
| `@tiptap/*` (`core`, `pm`, `react`, `starter-kit`, `task-*`, `table*`) | Editor enriquecido diferido (`React.lazy`) | MIT | Opcional (solo en Vista Documento) | Sí (almacena Markdown plano) |
| `minisearch` | Búsqueda local full-text | MIT | Producción (Core) | Sí |
| `vite` / `vite-plugin-pwa` | Build y Service Worker PWA | MIT | Build | Sí |
| `hono` + `@hono/node-server` | API HTTP ligera | MIT | Producción (API opcional) | Sí |
| `node:sqlite` / `node:crypto` | Auth SQLite y `scrypt` | Node.js MIT | Producción (API opcional) | Nativo |
| Tauri 2 (`@tauri-apps/cli`) | Contenedor escritorio Windows WebView2 | MIT / Apache-2.0 | Build escritorio | Sí |

**Confirmación explícita:** No se añadieron servicios de pago, APIs comerciales, CDNs obligatorios, telemetría ni plugins premium.

## 6. Deuda técnica no bloqueante

1. Migración mayor `rxdb@16.21.1` → `rxdb@17.8.0+` (limpia avisos transitivos de conectores opcionales no usados `firebase`/`mongodb`/`ws`/`ajv`; requiere plan de migración y pruebas de esquemas antes de aplicar).
2. Migración mayor `@hono/node-server@1.19.18` → `2.2.0` (el aviso actual solo afecta a `serveStatic`, que `apps/api` no invoca).
3. Migración mayor `vitest@3` → `vitest@5` y `jsdom@26` → `31` (solo entorno de pruebas dev).

## 7. Estado de QA manual y recomendación técnica sobre RC1

- **Pruebas automatizadas:** 65/65 locales + CouchDB 3.4 vivo en CI + compilación Windows MSI/NSIS en CI.
- **QA manual del propietario (`QA-01` a `QA-08` en [docs/RC1-OWNER-QA.md](docs/RC1-OWNER-QA.md)):** **PENDIENTE** (no marcado como aprobado por inferencia).
- **Recomendación técnica:** Everlain está **técnicamente listo para iniciar la validación manual final previa a RC1** una vez que el propietario ejecute los pasos de [NT-24-OWNER-ACTION-PLAN.md](NT-24-OWNER-ACTION-PLAN.md). **RC1 no se declara todavía** hasta recibir esa evidencia y aprobación expresa.
