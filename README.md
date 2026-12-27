# Everlain

Aplicación personal de gestión de notas **offline-first**, de código abierto, autohospedable y **sin costes obligatorios de servicios comerciales ni dependencias SaaS**.

## Principios fundamentales

- **Independencia tecnológica y software libre**: sin servicios SaaS obligatorios, sin APIs comerciales, sin telemetría ni plugins premium de herramientas OSS.
- **Control total de datos**: almacenamiento local (IndexedDB vía RxDB + Dexie en modo personal; memoria efímera en modo público) y sincronización bidireccional mediante infraestructura propia (SQLite opcionalmente sin Docker, o Apache CouchDB 3.4).
- **Dos modalidades con lógica compartida**:
  - **Escritorio** (Tauri 2 + WebView2 en Windows), 100 % funcional sin conexión.
  - **Web / PWA**, accesible desde otros dispositivos con soporte offline en dispositivos personales y modo efímero seguro en dispositivos públicos o compartidos.
- **Vistas flexibles**: tags visuales (`Auto`, `Compacto`), `Filas` y **Vista Documento / Blog** (bloques libres Markdown + editor enriquecido Tiptap MIT diferido + notas estructuradas sin fusión destructiva).

## Inicio rápido local

```powershell
npm ci
npm run dev:web          # Interfaz Web/PWA en http://localhost:5173 (100 % funcional sin backend)
npm run dev:api          # API opcional en http://127.0.0.1:3001 (SQLite por defecto, sin Docker)
npm run typecheck        # Verificación TypeScript en todos los workspaces
npm test                 # Suite automatizada (@everlain/core, @everlain/web, @everlain/api)
npm run build            # Build de producción Web/PWA + API
```

Para provisionar una cuenta personal en tu API local sin guardar contraseñas en archivos:

```powershell
$env:EVERLAIN_BOOTSTRAP_USER="Santi"
$env:EVERLAIN_BOOTSTRAP_PASSWORD="<tu-contraseña-segura>"
npm run bootstrap:user --workspace=@everlain/api
```

## Organización jerárquica

```text
Categorías → Subcategorías → Notas (contenido obligatorio + comentario opcional)
```

## Estructura del monorepo

```text
everlain/
├── apps/
│   ├── web/          # Interfaz React + TypeScript + Tailwind CSS + RxDB/Dexie + MiniSearch + PWA + Tauri 2
│   └── api/          # API propia (Hono + EverlainAuthService en node:sqlite + Sync Gateway CouchDB/SQLite)
├── packages/
│   └── core/         # Esquemas, tipos de dominio, importador delimitado, motor de búsqueda, exportación y contratos de sincronización
├── docs/             # Documentación técnica, ADRs, seguridad, sincronización, UX, pruebas y dependencias
├── docker-compose.yml
└── AGENTS.md
```

## Requisitos locales

- Node.js 22+ (verificado en v24.22.2) y npm 10+
- Rust + Cargo + Visual Studio Build Tools + WebView2 Runtime (para compilar escritorio Tauri 2 en Windows)
- Docker opcional (para levantar Apache CouchDB autohospedado; el modo de desarrollo y pruebas locales también incluye adaptador SQLite sin Docker)

## Documentación

- [AGENTS.md](AGENTS.md) — Organización de agentes, reglas y registro operativo
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Arquitectura del sistema
- [docs/DECISIONS.md](docs/DECISIONS.md) — Registro de decisiones de arquitectura (ADRs)
- [docs/SECURITY.md](docs/SECURITY.md) — Modelo de seguridad, sesiones y modo público/personal
- [docs/SYNC.md](docs/SYNC.md) — Protocolo de sincronización bidireccional y resolución de conflictos
- [docs/UX.md](docs/UX.md) — Diseño UX/UI, accesibilidad WCAG 2.2 AA y modos de visualización
- [docs/ROADMAP.md](docs/ROADMAP.md) — Fases de desarrollo y estado actual
- [docs/PROOF-OF-CONCEPT.md](docs/PROOF-OF-CONCEPT.md) — Resultados de pruebas de concepto
- [docs/TESTING.md](docs/TESTING.md) — Estrategia de pruebas y criterios de aceptación
- [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md) — Auditoría de dependencias y licencias OSS
