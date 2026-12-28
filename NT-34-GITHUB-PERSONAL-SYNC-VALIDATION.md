# NT-34 — Validación de Sincronización Personal Cifrada con GitHub

- **Fecha:** 2026-12-27
- **Estado:** Validado automáticamente con datos sintéticos (`crypto.test.ts`, `githubSync.test.ts`, `githubSyncUi.test.tsx`); prueba contra repositorio privado real pendiente de ejecución del propietario (sin crear repositorios ni tokens automáticamente).

## 1. Revisión de seguridad crítica (Bloque E)

- **KDF y cifrado:** `PBKDF2-HMAC-SHA256` (600,000 iteraciones, sal 16 bytes) + `AES-256-GCM` (IV 12 bytes único por operación + `AAD` diferenciado para `manifest` y `snapshot`).
- **Separación de claves:** Token GitHub ≠ Clave de cifrado AES-256-GCM ≠ PIN local.
- **Límite XSS en Web/PWA (declarado con honestidad):** Mantener el token solo en RAM evita persistencia en disco (`localStorage`/IndexedDB), pero ningún navegador es inmune a XSS mientras la pestaña está desbloqueada; al recargar/cerrar pestaña el usuario debe reintroducir el token.
- **Windows / Tauri futuro:** Almacenamiento nativo del token evaluado vía Windows Credential Manager (`keyring` crate OSS en Rust) en una futura iteración nativa, evitando siempre persistencia en texto plano.

## 2. Procedimiento exacto de validación real (para el propietario)

1. Crear manualmente repositorio **privado** `Blueisazul/everlain-private-data` (nunca público).
2. Crear Fine-Grained PAT en GitHub con permiso exclusivo `Contents: Read and write` sobre `everlain-private-data`.
3. Abrir **Configuración → Sincronización (GitHub)** → **Activar** → ingresar repo, token y clave de cifrado AES-256-GCM propia.
4. Pulsar **Conectar y comprobar** → **Sincronizar ahora (subir cifrado)** → verificar en GitHub web que solo existen `metadata/format-version.json`, `manifest.enc` y `snapshots/*.enc` (cero texto plano).
5. Abrir Everlain en otro navegador/dispositivo → introducir repo, token y misma clave → pulsar **Conectar y comprobar** → revisar vista previa → **Combinar sin sobrescribir notas locales**.
