# NT-15 — Vista Documento / Blog (Integración UX-07 + Tiptap MIT Diferido)

- **Fecha:** 2026-12-27
- **Rama de trabajo:** `feat/etapa4-settings-document-auth`
- **Base reutilizada:** PoC `poc/ux-07-composite-doc` (`0a975ed`) y PoC `poc/ux-06-tiptap` (`d1a7ce7`)

## 1. Arquitectura integrada

Se integró la vista **Documento** junto a `Auto`, `Compacto` y `Filas` (`ViewMode = 'auto' | 'compact' | 'rows' | 'document'`), combinando la proyección sin fusión de UX-07 con el editor enriquecido MIT de UX-06 cargado bajo demanda:

1. **Modelo de datos 100 % retrocompatible (sin migración destructiva):**
   - `packages/core/src/types.ts` añade `blockKind?: 'structured' | 'freeform'` (opcional; las notas existentes sin el campo se tratan como `'structured'`).
   - `apps/web/src/db/schemas.ts` mantiene `version: 0` en `noteSchema` añadiendo `blockKind` como propiedad opcional no requerida.
   - `packages/core/src/compositeDocument.ts` proyecta las notas activas en bloques ordenados conservando `noteId`, `categoryId`, `subcategoryId`, `revision`, `sortOrder`, `comment` y `blockKind`.
2. **Diferenciación visual clara:**
   - **Bloques libres (`Texto libre · Markdown`):** borde lateral esmeralda, espacio amplio de redacción, soporte para Markdown nativo y botón **Editor enriquecido** (Tiptap MIT).
   - **Notas estructuradas (`Nota estructurada`):** borde lateral índigo, identificador `#<id>`, revisión `rev <n>`, etiqueta de subcategoría, edición aislada sin afectar bloques vecinos e inserción de notas existentes.
3. **Editor enriquecido MIT bajo demanda (`React.lazy` + `Suspense`):**
   - `apps/web/src/components/RichBlockEditor.tsx` utiliza únicamente paquetes 100 % MIT (`@tiptap/core`, `@tiptap/pm`, `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`, `@tiptap/extension-table*`; cero Tiptap Pro/Cloud).
   - Soporta encabezados H1/H2, negrita, cursiva, listas, listas numeradas, checklists, citas, bloques de código, tablas y cambio instantáneo entre vista enriquecida y Markdown puro.
   - El contenido persiste como `content: string` (Markdown portable), preservando búsqueda `MiniSearch`, sincronización por registro con conflictos aislados por `noteId` y respaldos `everlain-backup` v2.
4. **Reordenamiento persistente:**
   - `EverlainRepository.updateNoteSortOrders()` aplica los parches mínimos de `sortOrder` generados por `reorderCompositeBlocks()` y encola mutaciones individuales para sincronización.

## 2. Verificación y pruebas

- `packages/core/src/__tests__/compositeDocument.test.ts` (3/3 aprobadas): proyección mixta `freeform` + `structured`, reordenamiento preservando IDs, edición aislada, conflictos por nota independiente y exportación Markdown.
- `apps/web/src/__tests__/etapa4.test.tsx`: persistencia en RxDB, reordenamiento, exportación y restauración completa `everlain-backup` v2 en base limpia preservando `blockKind`, y conversión Markdown ↔ Tiptap JSON.
- `vite build`: `RichBlockEditor` se compila en un chunk diferido independiente (`475.39 kB`), sin penalizar la carga inicial de Everlain.
