# NT-30 — Arquitectura de Everlain Personal Edition (ADR-009)

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/mission05-personal-edition`
- **Commit base verificado:** `0ec52cf` (`backup/pre-mission05-main`)

## 1. Principio arquitectónico

Everlain **Personal Edition** opera con **una sola identidad local persistente** en el dispositivo (RxDB + Dexie en modo personal; memoria efímera en modo público/compartido), sin requerir servidor backend, base SQLite remota ni cuenta `Santi` para abrir o utilizar la aplicación.

## 2. Separación limpia de capas (Bloque H)

| Capa | Rol en Personal Edition | Estado |
| --- | --- | --- |
| **Espacio personal local (`@everlain/web` + `@everlain/core`)** | Fuente principal offline-first: CRUD de categorías/subcategorías/notas, búsqueda, Vista Documento, Papelera, Duplicados, importación unificada y bloqueo PIN local. | **Activo por defecto (0 dependencias de red)** |
| **Sincronización cifrada GitHub (`crypto.ts` + `githubSync.ts` + `GitHubSyncPanel.tsx`)** | Almacenamiento remoto y respaldo personal opcional en repositorio privado separado con AES-256-GCM + PBKDF2-SHA256 (600,000 iteraciones). | **Opcional, primero en `Configuración → Sincronización (GitHub)`** |
| **Módulo servidor / multiusuario (`apps/api`, `AuthModal.tsx`, CouchDB/SQLite)** | Conservado intacto sin borrado destructivo para una futura edición multiusuario; retirado de la barra principal y movido a sección plegable *Avanzado* en `Configuración → Sincronización`. | **Desacoplado (no bloquea el arranque ni el uso personal)** |
