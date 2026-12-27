# Sincronización Bidireccional — Everlain

## Principios

1. **Offline-first**: todas las operaciones CRUD se escriben primero localmente en RxDB y responden de inmediato en la UI.
2. **Frontera segura**: el cliente sincroniza únicamente contra `Everlain API` (`/api/sync/pull` y `/api/sync/push`), nunca directamente contra CouchDB con privilegios administrativos.
3. **Sin pérdida de datos**: las eliminaciones usan tombstones (`_deleted: true`) y los conflictos concurrentes nunca se sobrescriben silenciosamente.

## Protocolo de sincronización

### Checkpoint

El servidor asigna un número de secuencia monótono (`seq`) por usuario y colección a cada cambio aceptado. El cliente persiste su último `checkpoint = { seq, updatedAt }` en almacenamiento local (en modo personal) o en memoria (en modo público).

### Pull (`POST /api/sync/pull`)

- Entrada: `{ collections: ["categories", "subcategories", "notes"], checkpoints, limit }`.
- El servidor devuelve todos los documentos del usuario autenticado (`ownerId === session.user.id`) con `seq > checkpoint.seq`, ordenados por `seq`, incluyendo tombstones (`_deleted: true`), junto con el nuevo checkpoint.
- El cliente aplica los documentos remotos de forma idempotente:
  - Si no hay cambios locales pendientes sobre ese `id`, actualiza el documento local.
  - Si existen cambios locales pendientes que difieren del documento remoto, registra un **conflicto** en la colección `conflicts` conservando ambas versiones.

### Push (`POST /api/sync/push`)

- Entrada: lista de mutaciones pendientes `{ entityType, doc, assumedMasterRevision }`.
- Para cada documento:
  - Si no existe en el servidor y `assumedMasterRevision === 0`, se inserta con `revision = 1` y nuevo `seq`.
  - Si existe y `serverDoc.revision === assumedMasterRevision`, se actualiza incrementando `revision = serverDoc.revision + 1` y asignando nuevo `seq`.
  - **Idempotencia**: si el cliente reenvía una mutación con el mismo `clientMutationId` ya aplicada, el servidor devuelve el documento resultante sin duplicar ni generar conflicto falso.
  - **Detección de conflicto**: si `serverDoc.revision !== assumedMasterRevision`, el servidor rechaza la escritura y devuelve `{ status: "conflict", serverDoc }`.

### Resolución de conflictos

Cuando ocurre un conflicto, Everlain:
1. Guarda el registro en la colección local `conflicts` con `localDoc` y `remoteDoc`.
2. Muestra un indicador visible en la barra superior con el contador de conflictos pendientes.
3. Permite al usuario inspeccionar ambos estados lado a lado (contenido, comentario, fecha, revisión) y elegir:
   - **Conservar versión local** (genera una nueva revisión basada en `serverDoc.revision` con el contenido local).
   - **Conservar versión remota** (acepta `serverDoc` y descarta el cambio local).
   - **Fusionar manualmente** (edita contenido/comentario final y lo guarda sobre `serverDoc.revision`).

### Reconexión y reintentos

- Escucha eventos `online` / `offline` del navegador y errores de red.
- Backoff exponencial con jitter (1s, 2s, 4s, 8s, máx. 30s) cuando la API no está disponible.
- Cola persistente de mutaciones pendientes en modo personal para garantizar entrega tras reiniciar la aplicación.

## Adaptadores de almacenamiento remoto

- **`CouchDbSyncStore`**: conecta con Apache CouchDB 3.x autohospedado mediante `docker-compose.yml`, usando una base de datos aislada y credenciales únicamente en variables de entorno del servidor.
- **`SqliteSyncStore`**: almacena documentos, revisiones y secuencias en SQLite (`node:sqlite`), permitiendo ejecutar pruebas completas de sincronización multi-instancia y despliegues sin Docker.
