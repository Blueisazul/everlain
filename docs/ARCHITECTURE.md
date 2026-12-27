# Arquitectura de Everlain

## Visión general

Everlain sigue una arquitectura **local-first / offline-first** en monorepo, donde la lógica de dominio, validación, importación masiva, búsqueda y contratos de sincronización se comparten entre la aplicación web/PWA, la aplicación de escritorio (Tauri 2) y la API autohospedada.

```mermaid
flowchart LR
  subgraph Client["Cliente Web (PWA) / Escritorio (Tauri 2 + WebView2)"]
    UI["React 19 + TypeScript + Tailwind CSS"]
    Search["MiniSearch (Índice en memoria)"]
    DB["RxDB (Apache-2.0 Core)"]
    Dexie["storage-dexie (Modo Personal -> IndexedDB)"]
    Mem["storage-memory (Modo Público -> RAM efímera)"]
    SyncClient["Motor de Sincronización (Push/Pull + Conflictos)"]
    UI --> Search
    UI --> DB
    DB --> Dexie
    DB --> Mem
    DB <--> SyncClient
  end

  subgraph Server["Infraestructura Autohospedada (USD 0)"]
    API["Everlain API (Hono + Node.js)"]
    Auth["EverlainAuthService (Sesiones + Cookies + CSRF + Rate Limit)"]
    AuthDB[("SQLite Auth DB")]
    SyncGW["Sync Gateway (Autorización por ownerId)"]
    Couch[("Apache CouchDB (Docker / Producción)")]
    SyncSQLite[("SQLite Sync Store (Dev local / Ligero)")]
    API --> Auth
    Auth --> AuthDB
    API --> SyncGW
    SyncGW --> Couch
    SyncGW --> SyncSQLite
  end

  SyncClient <-->|"HTTPS + Cookie HttpOnly + CSRF"| API
```

## Estructura del monorepo

- `packages/core`: código TypeScript puro y reutilizable sin dependencias de navegador ni servidor:
  - Tipos de dominio (`Category`, `Subcategory`, `Note`, `SyncConflict`, `BackupBundle`).
  - Validación de integridad jerárquica (`Categoría → Subcategoría → Nota`).
  - Parser e importador masivo configurable (delimitadores con escape, líneas, TXT, CSV, JSON, detección no destructiva de duplicados).
  - Motor de búsqueda basado en `MiniSearch` (contenido + comentario, respetando filtros de categoría y subcategoría).
  - Contratos del protocolo de sincronización (`PullRequest`, `PullResponse`, `PushRequest`, `PushResponse`).
- `apps/web`: SPA React 19 + Vite + Tailwind CSS v4:
  - Persistencia local con RxDB + Dexie (modo personal) o RxDB en memoria (modo público).
  - Interfaz compacta inspirada conceptualmente en Diffchecker: sidebar jerárquico, buscador global y contextual, editor individual, editor de colección sobre los mismos registros, visualización inteligente (tags vs filas/tarjetas), importador masivo, resolución de conflictos, bloqueo local y exportación/respaldo JSON.
  - Envoltorio PWA con caché controlada (nunca cachea `/api/*`).
  - Envoltorio de escritorio Tauri 2 (`apps/web/src-tauri`) usando WebView2 en Windows.
- `apps/api`: servidor Node.js + Hono:
  - Autenticación propia con Better Auth (usuario/contraseña, sesiones verificadas en servidor, revocación, expiración por inactividad y duración máxima).
  - Sync Gateway autorizado por `ownerId`: nunca expone CouchDB directamente al cliente.
  - Adaptadores intercambiables de almacenamiento remoto: Apache CouchDB 3.x (vía HTTP interno) y SQLite local (para desarrollo/pruebas sin Docker y despliegues ultraligeros).

## Modelo de datos

Todas las entidades sincronizables comparten metadatos de control:

- `id`: UUID v4.
- `ownerId`: identificador de propietario (`local` en modo offline sin sesión; `user.id` al vincular cuenta).
- `revision`: entero incremental monótono para control optimista de concurrencia.
- `updatedAt`: marca temporal ISO 8601.
- `createdAt`: marca temporal ISO 8601.
- `_deleted`: bandera tombstone booleana para propagar eliminaciones de forma segura.

### Entidades

1. **Category**: `id`, `name`, `sortOrder`, metadatos de sincronización.
2. **Subcategory**: `id`, `categoryId` (FK obligatoria), `name`, `sortOrder`, metadatos de sincronización.
3. **Note**: `id`, `categoryId` (FK obligatoria derivada de la subcategoría), `subcategoryId` (FK obligatoria), `content` (obligatorio, conserva espacios exactos), `comment` (opcional), `sortOrder`, metadatos de sincronización.
4. **SyncConflict** (colección local): `id`, `entityType`, `entityId`, `localDoc`, `remoteDoc`, `detectedAt`, `resolved`.

## Decisiones confirmadas vs provisionales

- **Confirmadas**: monorepo con npm workspaces, React 19 + TS + Tailwind v4, RxDB core + `storage-dexie` (Apache-2.0) + `storage-memory` para modo público, MiniSearch, Hono, Better Auth, Tauri 2, Apache CouchDB como motor remoto principal con adaptador SQLite alternativo.
- **Provisionales**: integración de Tiptap (evaluada como opcional; inicialmente el editor de texto plano enriquecido/controlado evita complejidad innecesaria y garantiza conservación exacta de espacios).
- **Hipótesis a validar en fases siguientes**: comportamiento de persistencia WebView2 bajo el esquema `tauri://` / `http://tauri.localhost` en Windows (Fase 2) y pruebas de carga con >10 000 notas (Fase 7).
