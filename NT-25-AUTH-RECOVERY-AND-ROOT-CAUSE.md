# NT-25 — Recuperación de Acceso y Causa Raíz del Fallo de Login (`Santi`)

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/mission04-github-sync`
- **Commit base verificado:** `6cec178` (`backup/pre-mission04-main`)

## 1. Causa raíz real del fallo al ingresar con `Santi`

1. **La cuenta `Santi` no existe aún en ningún servidor activo:**
   - La auditoría local confirmó que **no existe ningún archivo `everlain-auth.db`** en el directorio de trabajo y **GitHub Pages (`https://blueisazul.github.io/everlain/`) es alojamiento estático sin backend**.
   - Por seguridad (Regla 6), ninguna misión anterior inventó ni escribió una contraseña ficticia para `Santi`.
2. **Confusión entre los tres modelos de acceso:**
   - En **GitHub Pages**, `POST /api/auth/login` choca con el servidor estático (HTTP 405 HTML).
   - En **Escritorio Windows (Tauri)**, `resolveApiBaseUrl()` apunta por defecto a `http://127.0.0.1:3001`, que responde error de red (`API_UNREACHABLE`) si `apps/api` no está encendido localmente con `Santi` previamente aprovisionado.

## 2. Separación explícita implementada (Bloque 2)

| Modalidad | ¿Requiere cuenta `Santi`? | ¿Requiere backend? | Persistencia |
| --- | --- | --- | --- |
| **A. Modo Local** | **No** | **No** | IndexedDB local (`Personal`) o RAM (`Público`). Activo inmediatamente al abrir Everlain. |
| **B. Cuenta personal Everlain API (`Santi`)** | **Sí** (aprovisionada en `everlain-auth.db` del servidor propio) | **Sí** (`apps/api` ejecutándose) | Local + sincronización bidireccional contra SQLite o CouchDB. |
| **C. Sincronización opcional GitHub (cifrada)** | **No** (autorización GitHub + clave AES-256-GCM propias) | **No** (cliente directo a GitHub REST/Git Data API) | Local + snapshots cifrados en repositorio privado separado (`everlain-private-data`). |

## 3. Mejoras aplicadas y pruebas

- Añadido botón **«Probar»** (`/api/health`) y leyenda de los 3 modos independientes en `apps/web/src/components/AuthModal.tsx`.
- **Verificado automáticamente:** `authBootstrap.test.ts` + `remoteAccess.test.ts` + `mission02RemoteLocal.test.tsx` + `mission03Closure.test.ts` (login correcto en base aislada, contraseña incorrecta `401`, usuario inexistente `401`, API apagada `API_UNREACHABLE`, HTTP 405 estático, modo local sin servidor y persistencia tras reinicio).
- **Pendiente de acción del propietario:** aprovisionar `Santi` con su contraseña real en su servidor propio (ver `NT-29-OWNER-ACTION-PLAN.md`).
