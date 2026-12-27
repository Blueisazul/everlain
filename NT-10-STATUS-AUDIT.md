# NT-10-STATUS-AUDIT — Auditoría Real del Estado (Commit `679b9d9`)

**Fecha de verificación:** 2026-12-27  
**Commit verificado:** `679b9d9829e5001c263a25a8f3a60ddbb8ad4211` (`main`)  
**Alcance:** Evidencia ejecutada directamente sobre `679b9d9` (sin reutilizar resultados de commits anteriores).

---

## 1. Estado Local vs. Remoto (`Verified`)

| Verificación | Resultado |
| --- | --- |
| Rama actual (`main`) | `679b9d9` — `docs: add NT-06..NT-09 UX specifications and reports, update CHANGELOG and ROADMAP` |
| `origin/main` | `679b9d9` — **publicado y reconciliado (`0 / 0`)** |
| Árbol de trabajo en `main` | Limpio (`git status --short` vacío) |

---

## 2. Resultados Reales de GitHub Actions sobre `679b9d9` (`Verified`)

| Workflow | Run ID | Estado | Jobs |
| --- | --- | --- | --- |
| **Everlain CI** | `52118568679` | **completed / success** | `Typecheck, Tests & Web/PWA Build`: `success` · `Live Apache CouchDB 3.4 Multi-Instance Sync`: `success` · `Windows Desktop Installers (MSI + NSIS)`: `success` |
| **Deploy Everlain Web to GitHub Pages** | `52118568686` | **completed / success** | `Build Web/PWA for GitHub Pages`: `success` · `Deploy to GitHub Pages`: `success` |
| **pages build and deployment** (legacy Jekyll) | `52118566975` | **completed / success** | Sigue disparándose en paralelo; requiere confirmar **Settings → Pages → Source = GitHub Actions** para desactivarlo definitivamente. |

---

## 3. Despliegue Web y Artefactos (`Verified`)

- **GitHub Pages (`https://blueisazul.github.io/everlain/`):** `HTTP 200`, `HAS_APP=True` (`Everlain — Notas Offline-First`), `HAS_JEKYLL=False`.
- **Artefacto Windows descargable más reciente (`679b9d9`):**
  - Nombre: `everlain-windows-installers`
  - Artifact ID: `17980026451` (`4,792,700` bytes, creado `2026-12-27T13:57:06Z`, `expired: False`)
  - URL de descarga: `https://github.com/Blueisazul/everlain/actions/runs/52118568679`
  - Contiene: `Everlain_0.1.0_x64_en-US.msi`, `Everlain_0.1.0_x64-setup.exe`, `SHA256SUMS.txt`.

---

## 4. Ejecución Local Fresca sobre `679b9d9` (`Verified`)

| Comando | Resultado | Detalle |
| --- | --- | --- |
| `npm run typecheck` | **PASS (0 errores)** | `@everlain/core`, `@everlain/web`, `@everlain/api` |
| `npm test` | **PASS (45/45 locales)** | `@everlain/core`: **18/18** (5,000 notas en `47 ms`) · `@everlain/web`: **18/18** (incl. `backupRestore.test.ts` y `uxEvolution.test.tsx`) · `@everlain/api`: **9/9** (`couchdbLive.test.ts` omitida localmente por ausencia de Docker, aprobada en CI `52118568679`) |
| `npm run build` | **PASS (0 warnings)** | Vite `3.66 s`, chunk principal `459.91 kB` (`134.32 kB` gzip), PWA `dist/sw.js` |

---

## 5. Bloqueos RC1 y Diferencias Documentales (NT-01 a NT-06)

### Bloqueos restantes para declarar RC1
1. **QA manual interactivo en Windows (`RC1-09`):** Pendiente de ejecución física por el propietario (ver guía paso a paso en `docs/RC1-OWNER-QA.md`).
2. **Ajuste de GitHub Pages (`Source = GitHub Actions`):** Pendiente de confirmación del propietario en Settings del repositorio para retirar el flujo heredado `pages build and deployment`.
3. **Aprobación explícita de publicación/etiqueta `v0.1.0-rc.1` (`RC1-10`).**

### Diferencias documentales identificadas entre NT-01 y NT-06
1. **Autenticación (`NT-01` vs ADR-007):** `NT-01` proponía evaluar Better Auth; en `NT-02` / ADR-007 se adoptó `EverlainAuthService` sobre `node:sqlite` + `node:crypto` sin dependencias nativas C++.
2. **Editor enriquecido (`NT-01`/ADR-006 vs `NT-06` UX-06):** `ADR-006` pospuso Tiptap para el MVP; `NT-06` introduce `UX-06` con compuerta obligatoria de PoC aislada (`Mission 10`) antes de decidir su integración.
3. **Conteo de pruebas en `docs/RC1-CHECKLIST.md`:** `RC1-02` aún citaba `31/31` pruebas de Mission 01, mientras que `679b9d9` ejecuta **45/45** pruebas locales + 1 suite live CouchDB 3.4 en CI.
4. **Identificador de artefacto Windows en `NT-05.md`:** `NT-05.md` documentaba el artefacto `17952557319` (`799c6f0`); el artefacto actualizado de `679b9d9` (que incluye UX-01 a UX-05 y Task UX-01.2) es **`17980026451`**.
