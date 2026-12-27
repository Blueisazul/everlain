# Diseño UX/UI — Everlain

## Referencia conceptual

Inspirado conceptualmente en **Diffchecker**: interfaz de trabajo limpia, compacta, estructurada, de alta legibilidad y orientada al contenido, sin decoración innecesaria.

## Principios visuales

- **Tema claro por defecto**, con **tema oscuro opcional** persistido solo en modo personal.
- **Paleta funcional**: fondos neutros limpios (`slate-50` / `white` en claro; `slate-950` / `slate-900` en oscuro), bordes sutiles (`1px`), acento primario discreto (`emerald-600` / `teal-600` o `blue-600`) y estados semánticos claros (sincronizado, pendiente, offline, conflicto, error).
- **Densidad compacta**: maximiza notas visibles sin sacrificar área táctil mínima ni contraste.

## Estructura de pantalla

1. **Barra superior compacta**:
   - Marca Everlain y selector de vista / filtros rápidos.
   - **Buscador global** (atajo `Ctrl+K` / `/`).
   - Indicador de estado (offline / online / sincronizando / conflictos pendientes).
   - Acciones rápidas: Importar, Exportar/Respaldar, Modo de dispositivo (Personal/Público), Bloquear, Tema claro/oscuro, Cuenta/Sesión.
2. **Sidebar izquierdo colapsable (responsive)**:
   - Árbol jerárquico `Categorías → Subcategorías` con contadores de notas.
   - Acciones CRUD en línea para categorías y subcategorías.
   - Al seleccionar una subcategoría se selecciona automáticamente su categoría padre.
   - Al seleccionar una categoría se limitan las subcategorías visibles/disponibles en el selector de filtros.
3. **Área principal de trabajo**:
   - **Barra de creación rápida y filtros**: selector de Categoría, Subcategoría, buscador contextual dentro de la lista actual, y selector de modo de visualización (`Automático`, `Compacto`, `Filas`).
   - **Lista inteligente de notas**:
     - En **Modo automático**: notas cortas (ej. `<= 48` caracteres y sin saltos de línea) se muestran como **tags visuales** inline-flex; notas largas se muestran como **filas/tarjetas compactas**.
     - En **Modo compacto**: todas las notas se presentan en densidad compacta de tags/tarjetas pequeñas.
     - En **Modo filas**: todas las notas se presentan en filas estructuradas.
     - El **comentario opcional** se renderiza en segundo plano (menor contraste, sin perder AA) y **entre paréntesis**: `contenido (comentario)`.
   - **Editor individual** (modal o panel lateral): edita contenido, comentario, categoría y subcategoría de una nota.
   - **Editor de colección**: permite editar simultáneamente todas las notas de la subcategoría seleccionada sobre los mismos registros (sin duplicar información), añadiendo, editando o eliminando filas directamente.

## Accesibilidad (WCAG 2.2 AA)

- Contraste mínimo `4.5:1` en texto normal y `3:1` en elementos grandes y bordes de controles.
- Estados explícitos: `hover`, `focus-visible` (anillo visible de 2px), `active`, `disabled`, `loading`, `error`.
- Navegación completa por teclado (`Tab`, `Enter`, `Escape`, flechas en árbol/listas), mouse y touch.
- Etiquetas `aria-label`, `aria-expanded`, `aria-selected`, regiones `role="status"` / `aria-live="polite"` para avisos de sincronización y errores.
