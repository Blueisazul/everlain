# NT-26 — Arquitectura de Sincronización Opcional Cifrada con GitHub (ADR-008)

- **Fecha:** 2026-12-27
- **Módulos implementados:** `packages/core/src/crypto.ts`, `packages/core/src/githubSync.ts`, `apps/web/src/components/GitHubSyncPanel.tsx`
- **Coste operativo:** USD 0 (Web Crypto API nativa + GitHub REST/Git Data API opcional)

## 1. Principio de independencia

GitHub es una **integración estrictamente opcional, desactivada por defecto y desconectable en cualquier momento**. Everlain mantiene su almacenamiento local (RxDB + Dexie) como fuente principal y funciona 100 % sin Internet, sin GitHub y sin servidor propio.

## 2. Estructura propuesta del repositorio privado separado

> El nombre `everlain-private-data` es una propuesta; **no se ha creado automáticamente** sin autorización expresa del propietario.

```text
everlain-private-data/           (repositorio PRIVADO separado del código fuente)
├── metadata/
│   └── format-version.json      (solo versión de esquema, cero datos de notas)
├── manifest.enc                 (manifiesto cifrado AES-256-GCM: revisión, deviceId, historial de snapshots)
└── snapshots/
    └── snap-r<N>-<ts>.enc       (respaldo estructural v2 con tombstones cifrado AES-256-GCM)
```

- **Cero texto plano:** ninguna nota, categoría, subcategoría, título ni mensaje de commit (`everlain: encrypted sync rev <N>`) expone información personal.

## 3. Protocolo de concurrencia sobre Git Data API

GitHub no es una base de datos transaccional. Para evitar corrupción parcial y sobrescrituras silenciosas:
1. Se lee `refs/heads/<branch>` (`expectedHeadSha`).
2. Se crean blobs (`POST /git/blobs`), árbol (`POST /git/trees`) y commit (`POST /git/commits`).
3. Se actualiza la referencia de rama **sin forzar** (`PATCH /git/refs/heads/<branch>` con `force: false`).
4. Si otro dispositivo publicó mientras tanto, GitHub rechaza la actualización (`409`/`422`) → `GitHubEncryptedSyncClient` descarga y descifra el snapshot remoto, ejecuta `detectGitHubNoteConflicts()` (distinguiendo `concurrent_edit` y `delete_vs_edit` mediante tombstones, **nunca** LWW por fecha) y presenta los conflictos y la vista previa al usuario sin sobrescribir datos locales.
5. El manifiesto conserva hasta 20 entradas históricas de snapshots para recuperación de versiones anteriores.
6. **Límites documentados:** sujeto a rate limits y disponibilidad de GitHub API; no se promete sincronización en tiempo real ni disponibilidad garantizada.
