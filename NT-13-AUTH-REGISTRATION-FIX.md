# NT-13 — Diagnóstico y Reparación del Registro de Cuentas y Bootstrap `Santi`

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/etapa4-settings-document-auth`
- **Presupuesto operativo:** USD 0 (100 % OSS, autohospedable)

## 1. Error reportado

```text
Unexpected token '<', "<html> <he"... is not valid JSON
```

## 2. Causa raíz exacta

1. **Alojamiento estático sin backend (GitHub Pages):**
   En `https://blueisazul.github.io/everlain/`, `resolveApiBaseUrl()` devolvía `''` (mismo origen) porque `VITE_API_BASE_URL` no está definida en el despliegue estático. Al enviar `POST /api/auth/register`, el navegador llamaba a `https://blueisazul.github.io/api/auth/register`. GitHub Pages solo sirve archivos estáticos y respondió con una página HTML de error `404` (`<html><head>...`).
2. **Parseo incondicional de JSON en el cliente:**
   `EverlainAuthClient.signUp()` y `signIn()` (y `HttpSyncTransport`) llamaban directamente a `await res.json()` sin verificar `Content-Type` ni el estado HTTP, provocando `SyntaxError: Unexpected token '<'`.
3. **Ausencia de manejadores JSON de respaldo en Hono:**
   `apps/api/src/app.ts` no definía `app.notFound` ni `app.onError` en JSON estricto, por lo que rutas inexistentes devolvían texto plano en lugar de JSON estructurado.
4. **Restricción de identificador exclusivamente por correo (`@`):**
   `EverlainAuthService` exigía `email.includes('@')`, impidiendo registrar o autenticar identificadores personales tipo usuario como `Santi`.

## 3. Solución implementada

### 3.1 Cliente (`apps/web`)
- **`parseApiJsonResponse<T>()` y `EverlainApiError`** en `apps/web/src/auth/authClient.ts` (reutilizado también en `apps/web/src/sync/syncEngine.ts`):
  - Inspecciona `Content-Type` y el inicio del cuerpo antes de parsear JSON.
  - Detecta respuestas HTML (`text/html`, `<!doctype`, `<html`) y devuelve un error accionable (`HTML_RESPONSE`) explicando que GitHub Pages es alojamiento estático y cómo configurar la URL de un servidor Everlain API autohospedado.
  - Diferencia fallos de red (`API_UNREACHABLE`), rutas inexistentes (`ENDPOINT_NOT_FOUND`), JSON inválido (`INVALID_JSON`) y errores HTTP (`400`, `401`, `409`, `500`).
- **Configuración en tiempo de ejecución de la URL de API (`apps/web/src/config/apiBaseUrl.ts`):**
  - Prioridad: `VITE_API_BASE_URL` → URL autohospedada guardada por el usuario en modo personal (`localStorage`, clave `everlain_api_base_url_v1`) → `http://127.0.0.1:3001` en escritorio Tauri → `''` en proxy local Vite.
  - Editable desde `AuthModal` y desde `Configuración → Sincronización`.

### 3.2 Backend (`apps/api`)
- **Respuestas JSON estrictas (`apps/api/src/app.ts`):**
  - `app.notFound` devuelve HTTP `404` con `{ error, code: 'ENDPOINT_NOT_FOUND' }`.
  - `app.onError` devuelve HTTP `500` con `{ error, code: 'INTERNAL_SERVER_ERROR' }`.
  - Registro duplicado devuelve HTTP `409` JSON; cuerpo JSON malformado devuelve `400` JSON.
- **Identificadores flexibles (`apps/api/src/auth/authService.ts`):**
  - `isValidAccountIdentifier()` acepta tanto correos electrónicos como IDs de usuario (`^[a-z0-9._-]{3,64}$`), manteniendo compatibilidad total con cuentas existentes.

### 3.3 Aprovisionamiento seguro e idempotente de cuenta personal `Santi`
- Se agregó `EverlainAuthService.bootstrapUser()` utilizando `scryptSync` + sal aleatoria de 16 bytes + `timingSafeEqual`, columna compatible `must_change_password` (migración no destructiva `ALTER TABLE` si no existe) e idempotencia estricta (no duplica ni sobrescribe una cuenta ya existente).
- Se creó el script local de un solo uso `apps/api/src/scripts/bootstrapUser.ts` (`npm run bootstrap:user --workspace=@everlain/api`) que lee `EVERLAIN_BOOTSTRAP_USER` y `EVERLAIN_BOOTSTRAP_PASSWORD` exclusivamente desde variables de entorno y **nunca** escribe contraseñas en código, documentación, logs ni commits.
- **Nota importante para el propietario:** La solicitud de Etapa 4 no incluía el texto literal de la contraseña para `Santi`. Por seguridad no se inventó ni guardó ninguna contraseña en el repositorio. Para provisionar `Santi` en tu servidor autohospedado local, ejecuta:

```powershell
$env:EVERLAIN_BOOTSTRAP_USER="Santi"
$env:EVERLAIN_BOOTSTRAP_PASSWORD="<tu-contraseña-segura>"
$env:EVERLAIN_MUST_CHANGE_PASSWORD="true"
npm run bootstrap:user --workspace=@everlain/api
```

## 4. Pruebas automatizadas ejecutadas

- `apps/api/src/__tests__/authBootstrap.test.ts` (2/2 aprobadas): registro por ID `santi_test`, rechazo de duplicados (`409` JSON), contraseña incorrecta (`401` JSON), ruta desconocida (`404` JSON), bootstrap idempotente de `Santi` con `scrypt` y `mustChangePassword: true`.
- `apps/web/src/__tests__/etapa4.test.tsx`: detección de HTML `404` (`HTML_RESPONSE`), fallo de red (`API_UNREACHABLE`) y resolución de URL autohospedada.
