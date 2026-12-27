# NT-17 — Consolidación de Worktrees y Estructura del Repositorio

- **Fecha:** 2026-12-27
- **Directorio físico definitivo:** `C:\Users\sant1\Downloads\ChatGPT\everlain`
- **Referencia de recuperación creada:** `backup/pre-etapa5-main` (`a7ffe5b`)

## 1. Inventario previo (Preflight)

Antes de consolidar, existían 5 directorios físicos registrados como worktrees Git:

| Directorio | Rama | Commit | Estado working tree | Acción ejecutada |
| --- | --- | --- | --- | --- |
| `everlain` | `main` | `a7ffe5b` → `21c6704` | `?? everlain-logo.png` | **Conservado como único directorio principal** |
| `everlain-wt-etapa4` | `feat/etapa4-settings-document-auth` | `72a2b5c` | Limpio (0 cambios) | PR #2 fusionado en `main` (`21c6704`); worktree retirado |
| `everlain-wt-etapa2-docs` | `docs/etapa2-rc1-prep` | `3b0bfb2` | Limpio (0 cambios) | Ya integrado en PR #1; worktree retirado |
| `everlain-wt-ux06` | `poc/ux-06-tiptap` | `d1a7ce7` | Limpio (0 cambios) | Integrado en Etapa 4; worktree retirado (rama preservada) |
| `everlain-wt-ux07` | `poc/ux-07-composite-doc` | `0a975ed` | Limpio (0 cambios) | Integrado en Etapa 4; worktree retirado (rama preservada) |

## 2. Procedimiento seguro aplicado

1. Se creó la rama de recuperación `backup/pre-etapa5-main` en `a7ffe5b`.
2. Se verificó `git status --short` en los 5 directorios confirmando ausencia de trabajo sin comprometer (salvo `everlain-logo.png` en `everlain`, preservado intacto).
3. Se fusionó PR #2 (`21c6704`) y se actualizó `main` con `git pull --ff-only origin main`.
4. Se retiraron los 4 worktrees auxiliares mediante `git worktree remove` y `git worktree prune` (limpiando únicamente carpetas residuales ya desregistradas de `node_modules`).
5. **No se utilizó** `git clean -fdx`, `git reset --hard` ni eliminación de ramas.

## 3. Ramas conservadas en Git

- `main` (rama principal)
- `feat/etapa5-brand-consolidation` (Etapa 5)
- `feat/etapa4-settings-document-auth` (Etapa 4, fusionada en PR #2)
- `docs/etapa2-rc1-prep` (Etapa 2/3, fusionada en PR #1)
- `poc/ux-06-tiptap` (PoC histórica Tiptap MIT preservada)
- `poc/ux-07-composite-doc` (PoC histórica Documento Compuesto preservada)
- `backup/pre-etapa3-main` (`679b9d9`) y `backup/pre-etapa5-main` (`a7ffe5b`)
