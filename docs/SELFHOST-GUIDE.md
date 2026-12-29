# Guía de Despliegue Autohospedado — Everlain (Windows y Linux)

> **Coste operativo:** USD 0 · **100 % Open Source** · **Sin SaaS ni servicios de terceros obligatorios.**
>
> **Requisito importante de disponibilidad:** para sincronizar desde fuera de casa usando tu servidor propio, el equipo que aloja Everlain (PC, mini-PC o Raspberry Pi) **debe permanecer encendido y accesible por red** (mediante HTTPS con dominio propio o VPN autogestionada como WireGuard). Si el servidor está apagado o no hay Internet, Everlain sigue funcionando **100 % offline** en cada dispositivo y sincroniza al reconectar.

---

## 1. Arquitectura Same-Origin (ID + Contraseña sin tokens en el navegador)

Ejecutar `npm run start:selfhost` levanta un único proceso Node.js (`apps/api`) que sirve:

- La interfaz web/PWA compilada (`apps/web/dist`) en `/`
- La API autenticada (`/api/auth/*`, `/api/sync/*`, `/api/github/*`) en el **mismo origen**

Al compartir origen:
- **No existen problemas de cookies de terceros ni CORS.**
- Inicias sesión desde cualquier navegador o teléfono **únicamente con tu ID y contraseña**.
- Opcionalmente, el servidor puede actuar como **GitHub App Broker** para sincronizar snapshots hacia un repositorio privado de GitHub sin exponer nunca tokens ni claves privadas al navegador.

---

## 2. Despliegue rápido en Windows

```powershell
# 1. Instalar dependencias y compilar
npm ci
npm run build

# 2. Crear tu cuenta personal de forma segura (sin guardar contraseñas en archivos)
$env:EVERLAIN_BOOTSTRAP_ID = "Santi"
$env:EVERLAIN_BOOTSTRAP_PASSWORD = "TuPasswordFuerteAqui"
npm run bootstrap:user --workspace=@everlain/api
Remove-Item Env:EVERLAIN_BOOTSTRAP_PASSWORD

# 3. Iniciar el servidor (incluye backup diario automático de SQLite)
.\deploy\selfhost\start-everlain.ps1
```

Abre `http://127.0.0.1:3001`, pulsa **Configuración → Cuenta y GitHub** y verás el bloque **Servidor Propio Everlain (ID + Contraseña)**.

Para arranque automático al iniciar Windows, registra `deploy/selfhost/start-everlain.ps1` en el **Programador de tareas de Windows** (`Task Scheduler`).

---

## 3. Despliegue reproducible en Linux (systemd + Caddy HTTPS)

```bash
# 1. Clonar y compilar en /opt/everlain
git clone https://github.com/Blueisazul/everlain.git /opt/everlain
cd /opt/everlain
npm ci && npm run build

# 2. Configurar variables de entorno
cp deploy/selfhost/.env.example .env
# Edita .env con tu dominio y ALLOW_SELF_REGISTRATION=false

# 3. Provisionar tu cuenta personal (idempotente, hash scrypt)
EVERLAIN_BOOTSTRAP_ID="Santi" EVERLAIN_BOOTSTRAP_PASSWORD="TuPasswordFuerteAqui" \
  npm run bootstrap:user --workspace=@everlain/api

# 4. Instalar servicio systemd
sudo cp deploy/selfhost/everlain.service /etc/systemd/system/everlain.service
sudo systemctl daemon-reload
sudo systemctl enable --now everlain

# 5. HTTPS automático con Caddy (Apache-2.0, gratuito)
sudo cp deploy/selfhost/Caddyfile.example /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

---

## 4. Actualización y respaldos

- **Backup:** copia el directorio `data/` (`everlain-auth.db`, `everlain-sync.db`, `everlain-github-broker.db`) o exporta un **Respaldo estructural v2 (.json)** desde **Configuración → Almacenamiento y respaldos**.
- **Actualización:**
  ```bash
  git pull origin main
  npm ci && npm run build
  sudo systemctl restart everlain
  ```

---

## 5. Qué puede leer el servidor (Transparencia Criptográfica)

- **Contraseñas:** nunca se guardan en texto plano; se almacenan con `scrypt` + sal aleatoria por usuario y comparación en tiempo constante (`timingSafeEqual`).
- **Modo Sincronización API estándar (SQLite / CouchDB):** los datos viajan cifrados por HTTPS (TLS) y se aíslan por usuario en tu servidor propio, pero **el servidor puede leer el texto de las notas** (no es E2EE).
- **Modo Bóveda Cifrada GitHub (cliente):** las notas se cifran en tu navegador con **AES-256-GCM + PBKDF2-HMAC-SHA256 (600 000 iteraciones)** antes de salir hacia GitHub; ni GitHub ni el broker pueden descifrar el contenido sin tu contraseña de cifrado.
