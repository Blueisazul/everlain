# NT-18 — Identidad Visual Oficial de Everlain (`everlain-logo.png`)

- **Fecha:** 2026-12-27
- **Archivo fuente original:** `everlain-logo.png` (conservado íntegro en la raíz del repositorio sin modificaciones)

## 1. Inspección técnica del recurso original

- **Dimensiones:** `2000 × 2000 px` (relación de aspecto `1:1`)
- **Formato:** PNG de 32 bits (`Format32bppArgb`, canal alfa con transparencia real)
- **Tamaño:** `775,273 bytes`
- **Legibilidad:** Geometría limpia en verde esmeralda con páginas blancas superpuestas, alto contraste tanto en tema claro (`bg-white`/`bg-slate-50`) como en tema oscuro (`bg-slate-900`/`bg-slate-950`) y excelente escalabilidad hasta `16×16 px`.

## 2. Recursos derivados generados (interpolación `HighQualityBicubic`)

| Recurso | Tamaño / Frames | Uso |
| --- | --- | --- |
| `apps/web/public/everlain-logo.png` | `128×128 px` (18 KB) | UI principal (Topbar, Configuración, Acerca de, AuthModal) con nitidez HiDPI |
| `apps/web/public/favicon.ico` | Multi-frame `16, 32, 48 px` | Favicon estándar de navegadores |
| `apps/web/public/favicon-32x32.png` | `32×32 px` | Favicon PNG de alta nitidez |
| `apps/web/public/apple-touch-icon.png` | `180×180 px` | Acceso directo iOS / Safari |
| `apps/web/public/pwa-192x192.png` | `192×192 px` | Manifiesto Web/PWA (`vite-plugin-pwa`) |
| `apps/web/public/pwa-512x512.png` | `512×512 px` (`any` + `maskable`) | Manifiesto Web/PWA e instalación |
| `apps/web/src-tauri/icons/32x32.png` | `32×32 px` | Escritorio Tauri 2 |
| `apps/web/src-tauri/icons/128x128.png` | `128×128 px` | Escritorio Tauri 2 |
| `apps/web/src-tauri/icons/128x128@2x.png` | `256×256 px` | Escritorio Tauri 2 HiDPI |
| `apps/web/src-tauri/icons/icon.png` | `512×512 px` | Recurso maestro Tauri |
| `apps/web/src-tauri/icons/icon.ico` | Multi-frame `16, 32, 48, 64, 128, 256 px` | Icono de ventana Windows, barra de tareas, accesos directos e instaladores MSI/NSIS |

Se retiró el placeholder obsoleto `apps/web/public/favicon.svg` para evitar duplicidades.

## 3. Componentes y metadatos actualizados

- Componente reutilizable [EverlainLogo.tsx](apps/web/src/components/EverlainLogo.tsx) con resolución dinámica de `import.meta.env.BASE_URL` (compatible con `/`, Tauri y subruta `/everlain/` en GitHub Pages).
- Integrado en:
  1. Barra superior principal (`apps/web/src/App.tsx`).
  2. Encabezado y pestaña **Información y versión** de `Configuración` (`apps/web/src/components/SettingsModal.tsx`).
  3. Encabezado de autenticación (`apps/web/src/components/AuthModal.tsx`).
  4. `apps/web/index.html` (favicons, `apple-touch-icon`, `theme-color: #059669`, `description`).
  5. `apps/web/vite.config.ts` (manifiesto PWA e `includeAssets`).
  6. `apps/web/src-tauri/tauri.conf.json` (`bundle.icon`).

## 4. Pruebas

- `apps/web/src/__tests__/brand.test.tsx` (2/2): verifica renderizado accesible y modo decorativo de `EverlainLogo`.
