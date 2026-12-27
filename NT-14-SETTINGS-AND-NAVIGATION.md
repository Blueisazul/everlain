# NT-14 — Sección Configuración (Settings) y Reorganización de Navegación

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/etapa4-settings-document-auth`
- **Componente principal:** `apps/web/src/components/SettingsModal.tsx` (carga diferida con `React.lazy`)

## 1. Objetivo

Reducir la saturación visual de la barra superior principal de Everlain priorizando el trabajo diario (categorías, subcategorías, buscador global y notas), sin eliminar ninguna funcionalidad existente ni perder accesibilidad (WCAG 2.2 AA).

## 2. Antes vs. Después en la barra superior

| Elemento | Antes (Etapa 3) | Después (Etapa 4) |
| --- | --- | --- |
| Marca + indicador guardado + badge `PÚBLICO` | Barra principal | Barra principal (sin cambios) |
| Buscador global (`Ctrl+K`) | Barra principal | Barra principal (sin cambios) |
| Conflictos de sincronización (solo si > 0) | Barra principal | Barra principal + `Configuración → Sincronización` |
| Estado de sincronización | Barra principal | Barra principal + `Configuración → Sincronización` |
| Duplicados, Papelera, Importar, Respaldos, Bloquear, Tema | 6 botones directos en barra principal | Agrupados en **Configuración** (con badge numérico de Papelera en el botón `Configuración`) |
| Cuenta y sesiones | Barra principal | Barra principal + `Configuración → Cuenta y sesión` |

## 3. Apartados implementados en Configuración

1. **Cuenta y sesión:** estado de sesión local/autenticada, cambio de modalidad `Personal` vs `Público / Compartido`, acceso directo al gestor de sesiones (`AuthModal`).
2. **Visualización:** cambio de tema claro/oscuro, selector de modo de vista (`Auto`, `Compacto`, `Filas`, `Documento`) y agrupación por subcategoría.
3. **Almacenamiento y respaldos:** contadores reales (categorías, subcategorías, notas activas, papelera), exportación rápida `everlain-backup` v2 y acceso al centro de restauración transaccional.
4. **Sincronización:** configuración en vivo de URL de API autohospedada, aviso honesto en GitHub Pages estático, estado online/offline, pendientes, última sincronización y resolución de conflictos.
5. **Seguridad y bloqueo:** estado del PIN local, bloqueo inmediato (`LockScreen`) y documentación transparente de los límites de IndexedDB/WebView2.
6. **Herramientas administrativas:** accesos con descripción a Duplicados, Papelera (con contador en vivo), Importación masiva y Respaldos estructurales.
7. **Descargas de escritorio:** versión `0.1.0`, compatibilidad Windows x64, instaladores MSI/NSIS, hashes SHA-256 copiables y estado real de distribución CI.
8. **Información y versión:** versión instalada (`v0.1.0`), entorno detectado (Web/PWA vs Tauri 2 WebView2), motor RxDB activo y repositorio oficial.

## 4. Verificación

- `apps/web/src/__tests__/etapa4.test.tsx`: verifica la navegación entre secciones de `SettingsModal`, visibilidad de Duplicados, Papelera con contador y pestaña Descargas de escritorio con SHA-256.
- Carga perezosa (`React.lazy`) confirmada en `vite build`, manteniendo el bundle principal por debajo de 500 kB.
