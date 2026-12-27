# Registro de Pruebas de Concepto (PoC) — Everlain

Este documento registra la evidencia verificable de las pruebas de concepto de cada fase.

## PoC 0 — Auditoría del entorno local (2026-12-26)

- **Repositorio remoto**: `https://github.com/Blueisazul/everlain` sincronizado en rama `main` (commit inicial `7aaaa5a` conservado).
- **Herramientas disponibles**:
  - Node.js `v24.22.2`
  - npm `11.19.1`
  - Rust / Cargo `1.100.1` (`x86_64-pc-windows-msvc`)
  - Visual Studio 2022 Community (MSVC linker disponible)
  - Microsoft Edge WebView2 Runtime `159.0.4402.78`
  - Git y Python 3.13
- **Herramientas ausentes**: Docker / Podman, pnpm.

## PoC 1 — Persistencia offline (RxDB + Dexie) — VERIFICADA

- **Estado**: **Aprobada** (`apps/web/src/db/__tests__/persistence.test.ts` — 3/3 pruebas aprobadas).
- **Hallazgos técnicos resueltos**:
  - RxDB v16 reserva en el prototipo de `RxDocument` las propiedades `revision` y `deleted`/`deleted$`. Se mapearon internamente a `syncRevision` e `isDeleted` en el esquema de RxDB conservando `revision` y `_deleted` en el contrato de dominio `@everlain/core`.
  - Se utiliza exclusivamente `getRxStorageDexie()` (Apache-2.0, gratuito) en modo personal y `getRxStorageMemory()` (Apache-2.0, gratuito) en modo público/compartido.
- **Resultados verificados**:
  - Creación de `Categoría → Subcategoría → Nota`, cierre limpio de RxDB y reapertura contra el mismo almacenamiento IndexedDB: todos los registros persisten intactos.
  - Eliminación en cascada con tombstones (`_deleted: true`) y rechazo de notas huérfanas.
  - En modo público (`storage-memory`), al destruir/cerrar sesión los datos privados desaparecen por completo y no persisten en sesiones posteriores.

## PoC 2 — Escritorio Tauri 2 + WebView2 — VERIFICADA

- **Estado**: **Aprobada** (`cargo check --manifest-path apps/web/src-tauri/Cargo.toml` completado con código de salida `0` en `29.54s` usando `tauri 2.13.1`, `wry 0.58.2`, `webview2-com 0.39.1` sobre `x86_64-pc-windows-msvc`).
- **Configuración**: identificador fijo `com.everlain.notes`, CSP estricta, icono Windows `icons/icon.ico` y `frontendDist: "../dist"`. Instaladores Windows `.msi` (2.84 MiB) y NSIS (1.95 MiB) generados y perfil WebView2 verificado.

## PoC 3 — Sincronización bidireccional y resolución de conflictos — VERIFICADA

- **Estado**: **Aprobada** (`apps/web/src/sync/__tests__/sync.test.ts` y `apps/api/src/__tests__/api.test.ts`).
- **Resultados verificados**:
  - Dos instancias independientes de RxDB sincronizan cambios mediante `EverlainSyncEngine` (push/pull con checkpoints).
  - Ediciones concurrentes offline sobre la misma nota detectan conflicto (`status: "conflict"`) sin sobrescritura silenciosa, almacenan ambas versiones en la colección local `conflicts` y permiten resolver mediante fusión manual propagando el resultado final a ambas instancias.
  - Idempotencia verificada mediante `clientMutationId` y aislamiento estricto multiusuario por `ownerId`.
