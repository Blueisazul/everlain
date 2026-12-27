# NT-29 — Plan de Acciones del Propietario (Acceso y Sincronización GitHub)

Este plan contiene exclusivamente las acciones que requieren tu autorización expresa, repositorio privado o credenciales personales.

---

## 1. Usar Everlain inmediatamente (sin cuenta ni servidor)

- Abre `https://blueisazul.github.io/everlain/` o tu app de escritorio Windows.
- **No necesitas iniciar sesión con `Santi`** para crear, editar, buscar, usar Vista Documento o exportar respaldos: el **Modo Local** ya está activo por defecto.

## 2. Activar sincronización cifrada opcional con GitHub (USD 0, sin servidor propio)

1. Crea manualmente un repositorio **PRIVADO** vacío en tu cuenta de GitHub (sugerencia: `Blueisazul/everlain-private-data`). **Nunca lo hagas público.**
2. Genera un **Fine-Grained Personal Access Token** en GitHub (`Settings → Developer settings → Personal access tokens → Fine-grained tokens`) con:
   - **Repository access:** *Only select repositories* → selecciona únicamente `everlain-private-data`.
   - **Repository permissions:** `Contents: Read and write` (ningún otro permiso).
3. En Everlain, abre **Configuración → Sincronización → Sincronización opcional con GitHub** y pulsa **Activar**.
4. Introduce:
   - Repositorio: `Blueisazul/everlain-private-data`
   - Tu token GitHub (se mantiene solo en RAM durante la sesión)
   - Una **clave de cifrado AES-256-GCM propia** (distinta a tu token y contraseña; guárdala en tu gestor de contraseñas porque perderla impide descifrar los snapshots).
5. Pulsa **Conectar y comprobar** y luego **Sincronizar ahora (subir cifrado)**.

## 3. Recuperar el acceso con la cuenta `Santi` en tu API autohospedada (solo si despliegas `apps/api`)

Si decides levantar tu propio servidor `apps/api` (ver `docs/DEPLOYMENT.md`), ejecuta una sola vez en ese servidor:

```powershell
$env:EVERLAIN_BOOTSTRAP_USER="Santi"
$env:EVERLAIN_BOOTSTRAP_PASSWORD="<tu-contraseña-segura>"
$env:EVERLAIN_MUST_CHANGE_PASSWORD="true"
npm run bootstrap:user --workspace=@everlain/api
npm run dev:api
```

Luego en Everlain → **Cuenta**, pulsa **Probar** para confirmar `/api/health` e inicia sesión con `Santi`.
