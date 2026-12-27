# NT-28 — Prototipo Controlado y Validación de Sincronización GitHub

- **Fecha:** 2026-12-27
- **Suites ejecutadas:** `packages/core/src/__tests__/crypto.test.ts` (2/2), `packages/core/src/__tests__/githubSync.test.ts` (1/1), `apps/web/src/__tests__/githubSyncUi.test.tsx` (1/1)

## 1. Matriz de pruebas del prototipo (datos sintéticos aislados)

Datos sintéticos: 1 categoría (`Proyectos`), 2 subcategorías (`Referencias`, `Artículos`), 5 notas (corta, con espacios exactos `alina.01 blue`, caracteres especiales `Ñandú / € / «citas» | pipe`, nota larga Markdown `freeform` y checklist).

| # | Escenario verificado | Estado | Evidencia |
| --- | --- | --- | --- |
| 1 | Cifrado y descifrado AES-256-GCM con nonces únicos | **Verificado automáticamente** | `crypto.test.ts` |
| 2 | Alteración de ciphertext, clave incorrecta, AAD alterado, truncamiento y versión incompatible | **Verificado automáticamente** | `crypto.test.ts` |
| 3 | Primera subida cifrada (cero texto plano en blobs ni rutas) | **Verificado automáticamente** | `githubSync.test.ts` |
| 4 | Descarga en segundo dispositivo, descifrado y reconstrucción de jerarquía | **Verificado automáticamente** | `githubSync.test.ts` |
| 5 | Actualización remota y edición local sin conexión | **Verificado automáticamente** | `githubSync.test.ts` |
| 6 | Conflicto concurrente entre dos instancias (sin sobrescritura silenciosa) | **Verificado automáticamente** | `githubSync.test.ts` |
| 7 | Fallo de red a mitad de publicación (estado remoto intacto) | **Verificado automáticamente** | `githubSync.test.ts` |
| 8 | Recuperación de versión anterior desde historial de snapshots | **Verificado automáticamente** | `githubSync.test.ts` |
| 9 | UI `GitHubSyncPanel`: cero escritura en `localStorage` y limpieza en RAM al desconectar | **Verificado automáticamente** | `githubSyncUi.test.tsx` |
| 10 | Prueba contra repositorio privado real del propietario (`everlain-private-data`) | **Pendiente de autorización y ejecución del propietario** | Requiere creación del repo privado y token personal del propietario (`NT-29`) |
