# Informe de Integración Futura — UX-06 (Tiptap) y UX-07 (Documento Compuesto)

**Fecha:** 2026-12-27  
**Ramas preservadas (NO integradas en `main`):**
- `poc/ux-06-tiptap` (`d1a7ce7`) — PoC Editor Enriquecido MIT
- `poc/ux-07-composite-doc` (`0a975ed`) — Prototipo Vista de Documento Compuesto

---

## 1. Matriz de Riesgos Técnicos y Mitigaciones Obligatorias

| Área | UX-06 (Tiptap MIT) | UX-07 (Documento Compuesto) | Mitigación Obligatoria Antes de Integrar |
| --- | --- | --- | --- |
| **Tamaño de bundle** | Añade ~100–130 kB gzip (`@tiptap/core`, `@tiptap/pm`, `StarterKit`, `Table`, `TaskList`). Puede superar el umbral de 500 kB si entra en el chunk principal. | Impacto despreciable (< 5 kB en `@everlain/core` + componente ligero). | Cargar el componente Tiptap exclusivamente mediante `React.lazy()` + `Suspense` en un chunk dedicado (`vendor-tiptap`) al abrir el modo enriquecido. |
| **Persistencia RxDB/Dexie** | Sin cambios de esquema: serializa a Markdown/texto en el campo `content: string` existente. | Sin cambios de esquema: proyecta notas existentes y persiste solo cambios de `content`, `comment` o `sortOrder`. | Mantener pruebas de regresión sobre `persistence.test.ts` y `backupRestore.test.ts` (v1 y v2). |
| **Sincronización y conflictos** | Cada nota sigue siendo un documento atómico sincronizado por `EverlainSyncEngine` y `CouchDbSyncStore`. | Editar múltiples bloques en una misma vista puede generar varias mutaciones simultáneas; reordenar desde dos dispositivos offline puede producir `sortOrder` duplicados. | Evaluar conflictos por `note.id` (`evaluateCompositeConflicts`) para aislar conflictos sin bloquear bloques hermanos, y mantener desempate determinista `sortOrder \|\| createdAt`. |
| **Compatibilidad con notas antiguas** | Notas en texto plano con espacios exactos (`alina.01 blue`) se cargan mediante `plainTextToTiptapDoc()`. | 100 % compatible con todas las notas existentes y con el editor individual/colección. | Mantener el editor de texto plano como modo predeterminado rápido y activar Tiptap como modo opt-in por nota. |
| **Licencias y coste USD 0** | 100 % MIT (`@tiptap/*` open source). Prohibido incorporar Tiptap Pro, Tiptap Cloud o extensiones AI. | 100 % código propio MIT sin dependencias nuevas. | Auditar `package-lock.json` en CI tras cualquier adición de paquetes. |

---

## 2. Secuencia Recomendada de Integración Post-RC1

1. Cerrar QA manual de RC1 (`docs/RC1-OWNER-QA.md`) y etiquetar `v0.1.0-rc.1`.
2. Integrar **UX-07 (Vista de Documento Compuesto)** primero (cero dependencias nuevas, mínimo riesgo de bundle).
3. Integrar **UX-06 (Tiptap MIT opt-in con `React.lazy`)** después, validando que todos los chunks Vite sigan `< 500 kB`.
