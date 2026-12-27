# Seguridad y Privacidad — Everlain

## Objetivos de seguridad

- Autenticación propia (usuario/email y contraseña) sin proveedores externos.
- Sesiones verificadas en servidor mediante `EverlainAuthService` sobre `node:sqlite` + `node:crypto` (ver ADR-007).
- Protección contra XSS, CSRF, fuerza bruta, fuga de sesiones y persistencia accidental en equipos compartidos.

## Controles implementados en la API (`apps/api`)

1. **Hashing de contraseñas**: `scryptSync` (`node:crypto`) con sal aleatoria de 16 bytes por usuario y comparación en tiempo constante (`timingSafeEqual`).
2. **Cookies de sesión**:
   - `HttpOnly: true` (inaccesibles desde JavaScript).
   - `Secure: true` en producción HTTPS (configurable en desarrollo HTTP local).
   - `SameSite: "Lax"` (o `"Strict"` en despliegues mismo origen).
3. **Protección CSRF**:
   - Validación de `Origin` / Fetch Metadata en todas las peticiones mutables (`POST`, `PUT`, `PATCH`, `DELETE`).
   - Lista blanca explícita de `trustedOrigins`.
4. **Rate limiting**:
   - Límite global de API y límites estrictos en endpoints sensibles (`/api/auth/sign-in/*`, `/api/auth/sign-up/*`).
5. **Ciclo de vida de sesiones**:
   - Expiración por inactividad (`updateAge` / TTL deslizante) y duración máxima absoluta (`expiresIn`).
   - En **modo público/compartido**, se fuerza una sesión temporal de duración reducida y sin persistencia prolongada.
   - Revocación de sesiones individuales y cierre de todas las sesiones activas en servidor.
   - El cierre de sesión invalida el registro en la base de datos de sesiones y limpia la cookie.
6. **Autorización por usuario**:
   - Todo documento sincronizado está vinculado a `ownerId = session.user.id`.
   - El cliente nunca recibe credenciales de CouchDB ni acceso directo a puertos de base de datos.
7. **Cabeceras de seguridad y no-cache**:
   - Respuestas privadas de `/api/*` envían `Cache-Control: no-store, no-cache, must-revalidate, private` y `Pragma: no-cache`.

## Modalidades de dispositivo

### Dispositivo personal (y escritorio Tauri)

- Almacenamiento local persistente mediante RxDB + `storage-dexie` (IndexedDB).
- Soporte completo offline con sincronización automática al reconectar.
- **Bloqueo automático de interfaz**: tras un periodo configurable de inactividad (por defecto 15 minutos) o de forma manual, la interfaz se bloquea visualmente y solicita desbloqueo (PIN local o reautenticación de contraseña).

### Dispositivo público o compartido

- Almacenamiento estrictamente en memoria (`storage-memory` de RxDB): **cero notas privadas en IndexedDB, `localStorage` o caché del Service Worker**.
- No recuerda sesión ni preferencias sensibles.
- Sesión temporal en servidor.
- Al cerrar sesión (o expirar inactividad), se destruye la instancia en memoria, se limpia `sessionStorage` y se purga cualquier caché en memoria de búsqueda (`MiniSearch`).

## Límites de seguridad documentados (transparencia técnica)

> **Importante**: el **bloqueo visual de interfaz** NO equivale a cifrado en reposo.

- En navegador web y en WebView2 (`%LOCALAPPDATA%\<app-id>\EBWebView\Default\IndexedDB\`), IndexedDB almacena los datos en archivos LevelDB legibles por cualquier proceso con acceso al perfil del usuario del sistema operativo.
- La protección real en reposo en un dispositivo personal depende del cifrado de disco del sistema operativo (BitLocker en Windows, FileVault en macOS, LUKS en Linux) y del aislamiento de cuentas del SO.
- En el futuro (post-MVP), puede evaluarse cifrado cliente opcional con Web Crypto API (AES-GCM + PBKDF2/Argon2) sin depender de plugins de pago.
