# NT-27 — Seguridad y Modelo de Amenazas de la Sincronización GitHub

- **Fecha:** 2026-12-27

## 1. Cifrado autenticado verificado (`packages/core/src/crypto.ts`)

- **Motor:** Web Crypto API estándar (`crypto.subtle`, integrada en Node.js 24, navegadores modernos y WebView2; cero dependencias criptográficas externas).
- **Derivación de claves (KDF):** `PBKDF2-HMAC-SHA256`, **600,000 iteraciones** (recomendación OWASP), sal aleatoria de 16 bytes por sobre.
- **Cifrado autenticado:** `AES-256-GCM` con nonce/IV único de 12 bytes por operación, etiqueta de autenticación de 128 bits y `AAD` (`everlain-enc-v1:manifest` vs `everlain-enc-v1:snapshot`) impidiendo sustitución de archivos.
- **Integridad:** cualquier alteración de ciphertext, AAD, truncamiento, versión incompatible o clave incorrecta falla determinísticamente al descifrar.

## 2. Separación estricta de credenciales (3 claves independientes)

| Credencial | Uso exclusivo | Almacenamiento en Web/PWA | Almacenamiento futuro recomendado en Windows/Tauri |
| --- | --- | --- | --- |
| **Token GitHub** (Fine-Grained PAT limitado a `Contents: Read & Write` solo en el repo privado de datos) | Autorizar llamadas a `api.github.com` | **Solo en RAM** durante la sesión (nunca en `localStorage` ni IndexedDB; borrado al desconectar o cerrar pestaña) | Almacén seguro del SO (Windows Credential Manager vía crate OSS `keyring` en iteración nativa futura) |
| **Clave de cifrado AES-256-GCM** | Cifrar/descifrar `manifest.enc` y `snapshots/*.enc` | **Solo en RAM** (nunca persistida en disco ni enviada a GitHub) | Introducida por sesión o gestor de contraseñas del usuario |
| **Cuenta Everlain (`Santi`)** | Autenticación contra `apps/api` propio | Cookie `HttpOnly` verificada por servidor | Cookie `HttpOnly` en WebView2 |

## 3. Límites honestos y amenazas

- **Riesgo de pérdida de clave:** si el usuario pierde su clave de cifrado AES-256-GCM, **los datos cifrados en GitHub son irrecuperables** (no existe recuperación en servidor). Conservar respaldos locales `everlain-backup` v2.
- **Límite del navegador (XSS):** ningún almacenamiento de navegador es inmune a XSS si la aplicación está desbloqueada; mantener credenciales exclusivamente en RAM minimiza la persistencia en disco, y el cifrado protege la confidencialidad en reposo frente a GitHub.
- **OAuth App / GitHub App / Device Flow en SPA pura:** GitHub OAuth estándar requiere `client_secret` (incompatible con frontend estático sin backend intermediario) y Device Flow presenta restricciones CORS desde navegadores; por ello, en cliente 100 % local sin backend comercial, el token Fine-Grained en RAM (alcance mínimo de 1 repositorio privado) es la opción oficial de menor privilegio sin servidores de terceros.
