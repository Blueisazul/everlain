# NT-16 — Distribución de Escritorio Windows (Configuración → Descargas)

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/etapa4-settings-document-auth`
- **Versión de instaladores documentada:** `v0.1.0` (Windows 10 / 11 x64 · Tauri 2 + WebView2)

## 1. Integración en la interfaz

Se añadió el apartado **Configuración → Descargas de escritorio** (`apps/web/src/components/SettingsModal.tsx`) con:
- Versión disponible (`v0.1.0`) y requisitos de plataforma (`Windows 10 / 11 x64 · WebView2`).
- Detalle de ambos instaladores generados por CI (`everlain-windows-installers`):
  - **MSI:** `Everlain_0.1.0_x64_en-US.msi` (~4.30 MB) — SHA-256: `57371B295478DC7A42A10F86C465BB58AA46A93EF5A20622D29FBD47EB94D028`
  - **NSIS (`.exe`):** `Everlain_0.1.0_x64-setup.exe` (~2.89 MB) — SHA-256: `34395042635A3D8E43F34B21EBF12D4E4C139B83E2D40F35D23174770BAC930D`
- Botón de copia rápida de SHA-256 e instrucciones breves de verificación (`Get-FileHash -Algorithm SHA256`) y comprobación de versión instalada (`Configuración → Información y versión`).

## 2. Limitaciones actuales y estrategia de distribución estable (USD 0)

- **Estado actual (artefactos CI):** El enlace apunta al workflow oficial `https://github.com/Blueisazul/everlain/actions/workflows/ci.yml` (artefacto `everlain-windows-installers`). La interfaz informa explícitamente que los artefactos de GitHub Actions expiran a los 90 días y requieren sesión en GitHub para su descarga.
- **Distribución pública permanente recomendada (pendiente autorización del propietario):**
  - Publicar una **GitHub Release** asociada a un tag (ej. `v0.1.0-rc1`) adjuntando `Everlain_0.1.0_x64_en-US.msi`, `Everlain_0.1.0_x64-setup.exe` y `SHA256SUMS.txt`. Las Releases de GitHub son gratuitas (USD 0), permanentes, no expiran y permiten descarga directa sin iniciar sesión.
  - Alternativa 100 % independiente de GitHub: servir los mismos tres archivos desde cualquier servidor estático autohospedado (Nginx/Caddy) junto a la instancia web propia.
- **Cumplimiento de límites de autorización:** No se ha creado ningún tag ni GitHub Release en esta etapa.

## 3. Pruebas manuales pendientes en Windows (requieren interacción del propietario)

- Descargar e instalar `Everlain_0.1.0_x64-setup.exe` o `Everlain_0.1.0_x64_en-US.msi` siguiendo [docs/RC1-OWNER-QA.md](docs/RC1-OWNER-QA.md).
- Verificar persistencia tras cierre/reapertura, modo offline, PIN de bloqueo y modo público en equipo Windows real.
