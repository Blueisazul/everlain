# Registro de Decisiones de Arquitectura (ADRs)

## ADR-001: Stack base 100 % OSS con coste operativo USD 0

- **Estado**: Confirmada
- **Contexto**: Everlain tiene como restricción absoluta operar con presupuesto USD 0, sin servicios SaaS, sin APIs comerciales y sin funciones premium de herramientas OSS.
- **Alternativas consideradas**:
  - Usar servicios gestionados (Supabase, Firebase, Clerk): descartado por violar independencia y dependencia externa.
  - Usar RxDB Premium (OPFS / IndexedDB optimizado): descartado por licencia comercial de pago.
- **Decisión**: Adoptar exclusivamente tecnologías con licencias permisivas verificadas (MIT / Apache-2.0): React 19, TypeScript, Vite, Tailwind CSS v4, Tauri 2, RxDB core (Apache-2.0), Dexie (`storage-dexie`, Apache-2.0), `storage-memory` (Apache-2.0), MiniSearch (MIT), Hono (MIT), Better Auth (MIT) y Apache CouchDB (Apache-2.0).
- **Consecuencias**: Cero costes recurrentes, código auditable y sin bloqueo de proveedor. El límite gratuito de RxDB (13 colecciones abiertas en paralelo) no afecta a Everlain (4 colecciones).

## ADR-002: Persistencia diferenciada por modalidad de dispositivo

- **Estado**: Confirmada
- **Contexto**: En dispositivo personal se requiere persistencia offline duradera; en dispositivo público o compartido se prohíbe conservar notas privadas de forma persistente.
- **Alternativas consideradas**:
  - Usar IndexedDB siempre y borrar al cerrar sesión: riesgoso si el usuario cierra la pestaña sin hacer logout.
  - Guardar en `sessionStorage`: capacidad limitada (~5 MB) y no soporta consultas reactivas.
- **Decisión**: Seleccionar el adaptador de almacenamiento de RxDB en tiempo de inicialización:
  - **Modo personal / escritorio**: `getRxStorageDexie()` (IndexedDB persistente).
  - **Modo público / compartido**: `getRxStorageMemory()` (exclusivamente en RAM; desaparece al recargar, cerrar pestaña o cerrar sesión).
- **Consecuencias**: Garantía arquitectónica de no persistencia en modo público. Documentado en `docs/SECURITY.md`.

## ADR-003: API propia como frontera de autorización sobre CouchDB (y adaptador SQLite)

- **Estado**: Confirmada
- **Contexto**: Nunca se debe exponer CouchDB con credenciales administrativas al cliente, y además el entorno local de desarrollo actual no cuenta con Docker instalado.
- **Alternativas consideradas**:
  - Conectar RxDB directamente a CouchDB con `replicateCouchDB`: dificulta el aislamiento multiusuario estricto, CSRF/cookies unificadas con Better Auth y auditoría centralizada.
  - Exigir Docker obligatoriamente para desarrollo: bloquearía pruebas reproducibles en máquinas sin Docker.
- **Decisión**: Implementar un Sync Gateway HTTP (`/api/sync/pull`, `/api/sync/push`) detrás de Better Auth que valida `session.user.id` en cada operación y delega la persistencia remota a una interfaz `SyncStoreAdapter` con dos implementaciones:
  1. `CouchDbSyncStore` para producción/self-hosting con Apache CouchDB 3.x (incluye `docker-compose.yml`).
  2. `SqliteSyncStore` usando SQLite local (`node:sqlite`) para desarrollo, CI y despliegues ligeros sin Docker.
- **Consecuencias**: Seguridad centralizada, aislamiento total por usuario y pruebas reproducibles de sincronización y conflictos en cualquier entorno.

## ADR-004: Resolución explícita de conflictos sin sobrescritura silenciosa

- **Estado**: Confirmada
- **Contexto**: En sincronización offline-first, dos dispositivos pueden editar la misma nota sin conexión.
- **Alternativas consideradas**:
  - Last-Write-Wins (LWW) automático: descartado porque sobrescribe silenciosamente información concurrente.
- **Decisión**: Utilizar control optimista de versiones (`revision` + `assumedMasterState`). Si el servidor detecta una divergencia, rechaza el push devolviendo el documento maestro actual. El cliente almacena el conflicto en la colección `conflicts` preservando ambas versiones y ofrece una interfaz para inspeccionar y elegir (conservar local, conservar remoto o fusionar manualmente).
- **Consecuencias**: Cero pérdida silenciosa de datos.

## ADR-005: Monorepo con npm workspaces y paquete compartido `@everlain/core`

- **Estado**: Confirmada
- **Contexto**: `npm` está disponible de serie con Node.js 24 (`pnpm` no está instalado). Web, escritorio y API deben compartir esquemas, validaciones e importador.
- **Decisión**: Estructurar el repositorio con `npm workspaces` (`packages/core`, `apps/web`, `apps/api`).
- **Consecuencias**: Sin dependencias extra de gestores de paquetes; tipado compartido de extremo a extremo.

## ADR-006: Editor de texto plano controlado en lugar de Tiptap para el MVP

- **Estado**: Provisional
- **Contexto**: El requisito funcional 3.2 y 3.5 exige notas con contenido principal, comentario opcional y conservación estricta de espacios y caracteres exactos.
- **Decisión**: Implementar el editor individual y el editor de colección con controles accesibles de texto plano (sin transformación HTML/ProseMirror) en el MVP, manteniendo Tiptap como opción evaluable si en el futuro se requiere texto enriquecido.
- **Consecuencias**: Menor tamaño de bundle, accesibilidad inmediata y conservación literal de espacios y delimitadores.

## ADR-007: Motor de sesiones propio sobre `node:sqlite` + `node:crypto` en Windows

- **Estado**: Confirmada
- **Contexto**: Better Auth (MIT) requiere un adaptador de base de datos (`better-sqlite3` requiere compilación nativa C++ en Windows o PostgreSQL externo). Node.js 24 incluye `node:sqlite` (`DatabaseSync`) y `node:crypto` (`scryptSync`, `timingSafeEqual`) de serie sin dependencias nativas externas.
- **Decisión**: Implementar `EverlainAuthService` directamente sobre `node:sqlite` + `node:crypto` con sesiones verificadas en servidor, cookies `HttpOnly`/`Secure`/`SameSite=Lax`, expiración por inactividad y duración máxima, revocación individual/masiva, modo dispositivo público efímero (sin `Max-Age`), protección CSRF por `Origin`/`Sec-Fetch-Site` y rate limiting.
- **Consecuencias**: Cero errores de compilación nativa en Windows, control exacto de modo público vs personal, coste USD 0 y 100 % código abierto sin proveedores externos.

## ADR-008: Sincronización y respaldo remoto opcional cifrado con GitHub (AES-256-GCM)

- **Estado**: Confirmada (opcional y desactivada por defecto)
- **Contexto**: El propietario desea poder sincronizar y respaldar sus notas entre dispositivos con coste operativo USD 0 sin necesidad de mantener un servidor propio permanentemente encendido, preservando la privacidad frente al proveedor y sin crear una dependencia obligatoria.
- **Alternativas consideradas**:
  - Subir notas en texto plano a un repositorio privado: descartado por exposición de datos ante compromisos del proveedor o del token.
  - Usar un backend OAuth intermediario comercial: descartado por coste y dependencia de terceros.
- **Decisión**: Implementar en `@everlain/core` cifrado autenticado `AES-256-GCM` + `PBKDF2-HMAC-SHA256` (600,000 iteraciones, Web Crypto API nativa sin dependencias externas) y un cliente de sincronización sobre la GitHub Git Data API (`force: false`) apuntando a un repositorio privado separado (`everlain-private-data`), manteniendo token y clave de cifrado estrictamente en RAM en Web/PWA (cero `localStorage`) y detección explícita de conflictos sin sobrescritura silenciosa.
- **Consecuencias**: Everlain sigue funcionando 100 % offline sin GitHub. Los datos remotos viajan cifrados de extremo a cliente con recuperación de snapshots históricos; el usuario es responsable de custodiar su clave de cifrado.

## ADR-009: Everlain Personal Edition (acceso local inmediato sin servidor obligatorio)

- **Estado**: Confirmada
- **Contexto**: En uso personal individual, bloquear el arranque esperando una API de autenticación (`apps/api`) y exponer el login de servidor (`Santi`) en la barra principal generaba fricción y errores HTTP 405 en alojamiento estático.
- **Decisión**: Convertir la experiencia predeterminada en **Personal Edition** (identidad local persistente inmediata en RxDB/Dexie, bloqueo PIN local en la barra superior y sincronización cifrada opcional con GitHub en primer plano dentro de Configuración), desacoplando la API multiusuario (`apps/api` + `AuthModal`) como opción avanzada sin eliminar código reutilizable.
- **Consecuencias**: Arranque instantáneo 100 % offline, cero errores de red por defecto y preservación total del módulo de servidor para una futura edición multiusuario.

