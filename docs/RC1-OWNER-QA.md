# RC1 Owner Manual QA Protocol — Everlain (`docs/RC1-OWNER-QA.md`)

**Propósito:** Guía ejecutable por el propietario para completar los criterios manuales obligatorios de **RC1** en Windows y cerrar la configuración de GitHub Pages. **No sustituye** las pruebas automatizadas ni declara RC1 aprobada hasta registrar resultados reales.

---

## 1. Configuración pendiente en GitHub Pages (1 minuto)

1. Abre `https://github.com/Blueisazul/everlain/settings/pages`.
2. En **Build and deployment → Source**, selecciona **GitHub Actions** (reemplazando *Deploy from a branch*).
3. Guarda el cambio y verifica en `https://github.com/Blueisazul/everlain/actions` que futuros pushes solo ejecutan `Deploy Everlain Web to GitHub Pages` (y ya no `pages build and deployment`).
4. Abre `https://blueisazul.github.io/everlain/` en una pestaña privada y verifica que carga la aplicación React/PWA (no el README).

---

## 2. Checklist de Instalación en Windows

1. Descarga el artefacto más reciente `everlain-windows-installers` (ID `17980026451` en `https://github.com/Blueisazul/everlain/actions/runs/52118568679`) o usa el instalador local.
2. Verifica integridad SHA-256 contra `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\Everlain_0.1.0_x64-setup.exe -Algorithm SHA256
   ```
3. Ejecuta `Everlain_0.1.0_x64-setup.exe` (NSIS) o `Everlain_0.1.0_x64_en-US.msi` (MSI).
4. Confirma que Everlain se instala sin errores, aparece en el menú Inicio y abre su ventana nativa WebView2.

---

## 3. Casos de Prueba Manuales Obligatorios

| ID | Caso de Prueba | Pasos | Resultado Esperado | Estado (`PASS`/`FAIL`) | Evidencia / Notas |
| --- | --- | --- | --- | --- | --- |
| **QA-01** | CRUD Jerárquico | Crear categoría `QA`, subcategoría `Pruebas`, y 3 notas (incluyendo `alina.01 blue` con comentario `tono`). Editar 1 nota en editor individual y 2 en editor de colección. | Espacios preservados, comentario entre paréntesis, cambios reflejados sin duplicar registros. | `[ ]` | |
| **QA-02** | Protección, Papelera y Undo | Eliminar 1 nota (confirmar diálogo), usar **Deshacer**, volver a eliminar y restaurar desde **Papelera**. Intentar eliminar categoría verificando el conteo de impacto en el diálogo. | Confirmaciones visibles con impacto exacto; restauración devuelve la nota intacta. | `[ ]` | |
| **QA-03** | Persistencia tras Reinicio | Cerrar completamente Everlain (verificar que no queda proceso activo) y volver a abrir. | Categoría `QA`, subcategoría `Pruebas` y las 3 notas siguen presentes (WebView2 `%LOCALAPPDATA%\com.everlain.notes`). | `[ ]` | |
| **QA-04** | Funcionamiento Offline | Desactivar Wi-Fi / Ethernet. Crear 1 nueva nota, buscar con `Ctrl+K`, editar y cerrar/reabrir sin conexión. | La app funciona al 100 % sin conexión y conserva todos los cambios. | `[ ]` | |
| **QA-05** | PIN de Bloqueo Local | Hacer clic en icono de candado → **Configurar PIN local** (`2468`) → Guardar → probar PIN erróneo (`0000`) → probar PIN correcto (`2468`). | Rechaza `0000` con alerta y desbloquea con `2468`. | `[ ]` | |
| **QA-06** | Modo Público / Compartido | Abrir **Cuenta** → cambiar a **Público / Compartido** → crear nota temporal → cerrar sesión o recargar. | Etiqueta `PÚBLICO` visible; la nota temporal no persiste en IndexedDB ni reaparece tras cerrar sesión. | `[ ]` | |
| **QA-07** | Respaldo y Restauración v2 | Abrir **Almacenamiento y respaldos** → **Exportar respaldo completo** → revisar JSON (`version: 2`, `manifest`) → probar vista previa en modo `Combinar`. | Exporta estructura completa y omite IDs existentes sin duplicar. | `[ ]` | |
| **QA-08** | Sincronización (Opcional local / Docker) | Levantar `everlain-api` (`npm run dev:api` o `docker compose up -d`), iniciar sesión desde la app de escritorio y crear/editar nota en dos instancias. | Sincronización bidireccional sin errores CORS/CSRF y conflictos visibles sin sobrescritura silenciosa. | `[ ]` | |

---

## 4. Criterio de Aprobación del Propietario

- [ ] QA-01 a QA-07 marcados como `PASS` (y QA-08 si se prueba backend local).
- [ ] GitHub Pages Source configurado en **GitHub Actions**.
- [ ] Autorización expresa del propietario para etiquetar y publicar **`v0.1.0-rc.1`**.
