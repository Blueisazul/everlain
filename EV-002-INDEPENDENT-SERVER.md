# EV-002 — Servidor Independiente y Acceso Global por Internet

- **Fecha:** 2026-12-29
- **Rama de trabajo:** `feat/ev002-independent-server`
- **Commit base:** `bb668c6` (`main`, PR #13 integrado)
- **Estado de acceso global por Internet:** **PENDIENTE** *(no se declara completado hasta demostrarlo mediante una prueba real desde otro computador conectado a Internet con el PC principal apagado)*.

---

## 1. Arquitectura final propuesta

```text
  [Navegador / PWA / Windows Desktop]  (cualquier dispositivo, con o sin PC principal encendido)
                   │
                   │  HTTPS (TLS 1.3 · Puerto 443 · Mismo origen)
                   │  Solo ID + Contraseña (sin PAT, sin códigos portátiles)
                   ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │   SERVIDOR INDEPENDIENTE 24/7 (Hardware propio de bajo consumo)     │
  │                                                                     │
  │   Caddy 2 (Apache-2.0, HTTPS Let's Encrypt automático)              │
  │        └──► Everlain Server (Node.js 22 · Hono · Same-Origin)       │
  │               ├── Interfaz Web/PWA estática (apps/web/dist)         │
  │               ├── EverlainAuthService (scrypt + HttpOnly + CSRF)    │
  │               ├── StorageProvider (SQLite persistente / CouchDB)    │
  │               ├── GitHubAppBroker (RS256 JWT, opcional)             │
  │               └── Backups automáticos + apagado seguro SIGTERM      │
  └─────────────────────────────────────────────────────────────────────┘
                   │ (Opcional · Complementario, NO obligatorio)
                   ▼
  [Repositorio privado GitHub: Blueisazul/everlain-private-data]
```

- **Clientes (Windows Desktop, Web, PWA):** siguen siendo **100 % offline-first** con RxDB + Dexie local; si se pierde Internet o el servidor se reinicia, el usuario continúa trabajando y sincroniza al reconectar.
- **GitHub Pages (`https://blueisazul.github.io/everlain/`):** permanece exclusivamente como visor/PWA estático sin backend (nunca se confunde con un servidor de cuentas).

---

## 2. Diferencias respecto de la arquitectura anterior

| Aspecto | Antes (Mission 13) | Ahora (EV-002) |
| --- | --- | --- |
| **Disponibilidad del servidor** | Pensado para ejecutarse en el equipo local del propietario | Diseñado para **hardware independiente 24/7** (PC principal puede estar apagado) |
| **Almacenamiento backend** | Instanciación acoplada en `apps/api/src/index.ts` | Desacoplado mediante **`StorageProvider`** (`sqlite` / `couchdb`) con cierre ordenado `SIGTERM`/`SIGINT` |
| **Empaquetado reproducible** | Scripts manuales de desarrollo | `Dockerfile` multi-stage + `docker-compose.independent.yml` (Everlain + Caddy HTTPS) + scripts `backup-everlain.sh` y `update-everlain.sh` |
| **Prueba E2E multi-dispositivo** | Pruebas sobre `app.request()` en memoria | Nueva prueba E2E real sobre sockets HTTP + SQLite persistente en disco + **reinicio completo del servidor** (`twoDeviceServerE2E.test.ts`) |

---

## 3. Cambios implementados

1. **`StorageProvider` desacoplado (`apps/api/src/storage/storageProvider.ts`):** abstrae `sqlite` (cero servicios externos) y `couchdb` opcional, gestionando directorios persistentes y cierre seguro.
2. **Recuperación limpia ante reinicios (`apps/api/src/index.ts`):** manejo de señales `SIGTERM` y `SIGINT` para cerrar HTTP + SQLite (`auth`, `sync`, `github-broker`) sin corrupción de archivos.
3. **Prueba E2E real de dos dispositivos + reinicio (`apps/api/src/__tests__/twoDeviceServerE2E.test.ts`):** levanta un servidor HTTP real en disco, autentica Dispositivo A y Dispositivo B **solo con `ID + Contraseña`**, sincroniza ediciones, **reinicia completamente el servidor**, verifica persistencia tras reinicio y valida aislamiento estricto entre usuarios.
4. **Kit de despliegue independiente 100 % OSS:**
   - `Dockerfile` (multi-stage Node 22 Alpine, incluye `HEALTHCHECK`).
   - `deploy/independent-server/docker-compose.independent.yml` (Everlain + Caddy 2 HTTPS con `restart: unless-stopped`).
   - `deploy/independent-server/backup-everlain.sh` (backup automático con retención de 14 días).
   - `deploy/independent-server/update-everlain.sh` (actualización segura con backup previo y verificación `/api/health`).

---

## 4. Pruebas y resultados

| Tipo de prueba | Alcance verificado | Estado |
| --- | --- | --- |
| **Pruebas simuladas / mocks** | `githubSync.test.ts`, `githubSyncManager.test.ts`, `githubAppBroker.test.ts` (mock HTTP para GitHub Apps + RSA 2048 real) | **APROBADAS** |
| **Pruebas locales con servidor real** | `twoDeviceServerE2E.test.ts` (2 dispositivos HTTP reales + reinicio completo del servidor + SQLite en disco + aislamiento de usuarios), `persistence.test.ts`, `backupRestore.test.ts`, `api.test.ts`, `security.test.ts`, `authBootstrap.test.ts`, `couchdbLive.test.ts` (CI CouchDB 3.4 vivo) | **APROBADAS (84/84 local + CI 3/3)** |
| **Pruebas reales a través de Internet** | Acceso desde otro computador externo con el PC principal apagado, usando HTTPS público sobre hardware independiente del propietario | **PENDIENTE (requiere hardware y conectividad del propietario)** |

---

## 5. Requisitos mínimos del servidor independiente

| Alternativa de hardware | Especificaciones mínimas | Consumo aprox. | Ventajas / Notas |
| --- | --- | --- | --- |
| **Mini PC (Intel N100 / usado)** | 2 vCPU, 2–4 GB RAM, 32+ GB SSD, Ethernet | 6–15 W | Muy estable, Linux (Debian/Ubuntu) o Windows, fácil de mantener 24/7 |
| **Raspberry Pi 4 / 5 (ARM64)** | 2–4 GB RAM, SSD USB (evitar microSD para SQLite) | 4–8 W | Consumo mínimo, silencioso, Linux nativo |
| **Portátil / PC reciclado** | 2 vCPU, 2 GB RAM, SSD | 10–25 W | Coste USD 0 si ya se posee; batería actúa como UPS básico |
| **Hardware Windows dedicado** | Windows 10/11 + Node 22 + Caddy | 15–35 W | Viable con `deploy/selfhost/start-everlain.ps1`, aunque Linux consume menos recursos |

---

## 6. Costes inevitables (Transparencia total)

- **Software Everlain, OS Linux, Node.js, SQLite, Caddy, certificados Let's Encrypt:** **USD 0** (100 % OSS).
- **Electricidad 24/7:** ~5–15 W continuos (~3.6 a 11 kWh/mes, coste eléctrico doméstico mínimo según tarifa local).
- **Hardware:** **USD 0** si reutilizas un equipo existente; coste único de compra si adquieres un Mini PC o Raspberry Pi.
- **Nombre de dominio (para HTTPS público):**
  - Opción USD 0: subdominio DDNS comunitario gratuito compatible con Let's Encrypt (ej. DuckDNS / FreeDNS, sin dependencia en el código de Everlain).
  - Opción propia independiente: dominio personalizado (~USD 8–12/año en cualquier registrador estándar).
- **IP pública (si tu ISP aplica CGNAT):** algunos proveedores residenciales requieren solicitar salida de CGNAT (a veces gratuita al pedirla al soporte del ISP; otros cobran un suplemento mensual).

---

## 7. Limitaciones de conectividad y red

Para que el servidor independiente sea accesible desde **cualquier lugar de Internet** sin túneles externos propietarios ni servicios SaaS:

1. **IP pública vs CGNAT (punto crítico):**
   - Si tu router recibe una **IPv4 pública** (o IPv6 pública), basta abrir los puertos **TCP 80 y 443** (port forwarding) hacia la IP local fija del servidor independiente y configurar un registro DNS (o DDNS si la IP es dinámica).
   - **Si tu ISP usa CGNAT (Carrier-Grade NAT):** los puertos 80/443 entrantes desde Internet **no llegan a tu router**. En ese caso existen solo 3 soluciones sin depender de túneles SaaS propietarios:
     - **A.** Solicitar al ISP salir de CGNAT (IPv4 pública) o usar **IPv6 público** si tu ISP y las redes desde las que te conectas lo soportan.
     - **B.** Alojar Everlain en un servidor propio fuera de CGNAT.
     - **C.** Acceso por red privada autogestionada (WireGuard propio), lo cual requiere instalar el cliente WireGuard en el dispositivo remoto (por lo que no aplica a PCs públicos donde no puedas instalar software).
2. **Firewall:** permitir exclusivamente puertos `80/tcp` (desafío ACME/redirección HTTPS) y `443/tcp` (HTTPS); mantener `3001/tcp` cerrado al exterior (solo accesible por Caddy en localhost/red Docker interna).
3. **Certificados TLS:** Caddy renueva automáticamente los certificados Let's Encrypt cada 60 días sin intervención manual.

---

## 8. Procedimiento de despliegue (Servidor Independiente)

```bash
# 1. En el equipo independiente (Debian/Ubuntu con Docker + Docker Compose)
git clone https://github.com/Blueisazul/everlain.git /opt/everlain
cd /opt/everlain

# 2. Configurar .env y Caddyfile (con tu dominio y ALLOW_SELF_REGISTRATION=false)
cp deploy/selfhost/.env.example deploy/selfhost/.env
cp deploy/selfhost/Caddyfile.example deploy/selfhost/Caddyfile
# Edita ambos archivos con tu dominio y TRUSTED_ORIGINS=https://tu-dominio

# 3. Construir y levantar Everlain + Caddy HTTPS (con reinicio automático 24/7)
docker compose -f deploy/independent-server/docker-compose.independent.yml up -d --build

# 4. Provisionar tu cuenta personal (idempotente, hash scrypt, sin contraseñas en archivos)
docker exec -it -e EVERLAIN_BOOTSTRAP_ID=Santi -e EVERLAIN_BOOTSTRAP_PASSWORD='TuPasswordFuerte' \
  everlain-independent-server npm run bootstrap:user --workspace=@everlain/api

# 5. Programar backup diario automático en cron (03:00 AM)
# 0 3 * * * /opt/everlain/deploy/independent-server/backup-everlain.sh
```

---

## 9. Estado de acceso global

- **Código, servidor independiente, `StorageProvider`, autenticación `ID + Contraseña`, Caddy HTTPS, Docker y prueba E2E local de 2 dispositivos + reinicio:** **LISTOS Y VERIFICADOS.**
- **Acceso global real por Internet:** **PENDIENTE** — no se declara completado hasta que exista hardware independiente desplegado con conectividad pública y se ejecute una prueba real desde un segundo computador externo con tu PC principal apagado.

---

## 10. Acciones pendientes del propietario

1. **Elegir/habilitar el hardware independiente** (Mini PC, Raspberry Pi o equipo dedicado) que permanecerá encendido 24/7.
2. **Verificar conectividad de red con tu ISP:** comprobar si tu router tiene **IP pública (sin CGNAT)** y habilitar redirección de puertos `80` y `443` + dominio/DDNS apuntando a tu IP.
3. **Desplegar el stack** siguiendo la Sección 8 y provisionar tu cuenta personal `Santi` localmente.
4. *(Opcional)* **Registrar e instalar la GitHub App** en `Blueisazul/everlain-private-data` y configurar `GITHUB_APP_ID` + `GITHUB_APP_PRIVATE_KEY_PATH` en `.env` del servidor si deseas activar el respaldo broker en GitHub.
5. **Ejecutar la prueba real de aceptación global:** apagar tu PC principal, abrir tu URL HTTPS desde otro computador/red externa, iniciar sesión solo con `ID + Contraseña`, editar una nota y verificar la sincronización.
