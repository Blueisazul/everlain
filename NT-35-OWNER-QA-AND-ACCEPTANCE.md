# NT-35 — Checklist Corto de Aceptación del Propietario (Personal Edition)

Ejecuta estos 6 pasos breves para confirmar la edición personal en tu equipo:

1. **Acceso inmediato sin servidor (Web y Escritorio):**
   - [ ] Abre `https://blueisazul.github.io/everlain/` (y la app Windows tras actualizar al último artefacto `everlain-windows-installers` de `main`).
   - [ ] Confirma que entras directo a tus notas sin pedir cuenta `Santi` ni mostrar error 405.
2. **Categorías, Subcategorías y Notas:**
   - [ ] En la barra lateral izquierda, escribe una categoría nueva y pulsa el botón de crear.
   - [ ] Añade una subcategoría y una nota con espacios (`alina.01 blue`).
   - [ ] Recarga la página / reinicia la app y confirma que toda la estructura sigue intacta.
3. **Importación de respaldo JSON:**
   - [ ] Exporta un respaldo en **Configuración → Almacenamiento y respaldos**.
   - [ ] Abre **Configuración → Herramientas administrativas → Importación masiva** y carga ese `.json`.
   - [ ] Confirma que detecta automáticamente el respaldo estructural Everlain y muestra la vista previa de categorías, subcategorías y notas.
4. **Modo Offline y Bloqueo PIN:**
   - [ ] Desconecta Wi-Fi/red, crea una nota y recarga.
   - [ ] Pulsa **Bloquear** en la barra superior y prueba configurar/desbloquear tu PIN local.
5. **Sincronización cifrada GitHub (opcional):**
   - [ ] Sigue los 5 pasos de [NT-34-GITHUB-PERSONAL-SYNC-VALIDATION.md](NT-34-GITHUB-PERSONAL-SYNC-VALIDATION.md) con tu repositorio privado `everlain-private-data`.
6. **Decisión RC1 (solo cuando los pasos anteriores estén en verde):**
   - [ ] Autoriza expresamente el etiquetado `v0.1.0-rc.1` y la publicación de la GitHub Release pública.
