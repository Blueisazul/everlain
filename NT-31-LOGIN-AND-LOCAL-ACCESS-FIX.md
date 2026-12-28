# NT-31 — Corrección de Acceso Personal y Eliminación de Bloqueo por Servidor

- **Fecha:** 2026-12-27

## 1. Causas raíz reales encontradas

1. **Bloqueo síncrono de arranque en `App.tsx`:** `init()` esperaba `await authClient.getSession()` (`/api/auth/me`) **antes** de abrir RxDB/Dexie y asignar `repoRef.current`. Si no existía backend (GitHub Pages) o el servidor local tardaba/no estaba encendido, el arranque quedaba frenado y cualquier acción temprana sobre `repoRef.current` se perdía silenciosamente.
2. **Fricción innecesaria de login de servidor:** El botón principal «Cuenta» en la barra superior llevaba al usuario a intentar autenticarse con `Santi` contra una API inexistente en GitHub Pages o sin aprovisionar localmente.

## 2. Solución implementada

- `App.tsx` abre `openEverlainDatabase({ deviceMode })` **de inmediato** sin llamar a `/api/auth/me` salvo que el usuario haya configurado explícitamente una URL de servidor propio (`customApiUrl`).
- Se reemplazó el botón de login de servidor en la barra superior por **Bloquear** (bloqueo local opcional con PIN salado SHA-256 en `LockScreen`), dejando el acceso al espacio personal 100 % inmediato y sin errores de red.
- La sincronización personal cifrada con GitHub es completamente independiente de `Santi` y del bloqueo local.
- **Verificado en E2E UI (`mission05PersonalE2E.test.tsx`):** `<App />` con `fetch` bloqueado (sin backend) abre inmediatamente y permite crear categorías, subcategorías y notas.
