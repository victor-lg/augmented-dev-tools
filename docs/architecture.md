# Arquitectura de la app heredada

Este documento describe cómo es **Dev Core Tools** tal como llega del repo original (`bolorundurowb/dev-core-tools`), antes de cambiar nada. Es una foto del commit `b0c1331` de `main`, sacada leyendo el código. No se ha ejecutado nada del repo: ni `npm`, ni `npx`, ni `cargo`, ni ningún script.

Cada afirmación sobre el código cita `archivo:línea` y lleva una de estas dos marcas:

- **comprobado**: lo dice el código o la configuración en esa línea;
- **hipótesis**: es una deducción razonable que no se ha podido confirmar sin ejecutar la app.

El análisis detallado (construcción, inventario, licencias, deuda, PR del repo original y cobertura) está en [analisis-inicial.md](analisis-inicial.md).

## Visión general

```
┌──────────────────────── Ventana Tauri (WebView) ────────────────────────┐
│  Angular 21 (standalone, signals, Tailwind)                             │
│   ShellComponent ─ Sidebar · Topbar · CommandPalette · Toasts           │
│   Router (hash) ─ 52 rutas /tools/<id> con loadComponent (lazy)         │
│   Servicios core: settings, history, pinned, search, i18n, update-check │
│   Herramientas: 46 solo TS/Web APIs · 6 llaman a comandos Rust          │
└──────────────┬───────────────────────────────────────────┬──────────────┘
               │ invoke('<comando>', args)  /  Channel      │ plugins JS
               ▼                                            ▼
┌──────────────────── Proceso Rust (src-tauri) ───────────────────────────┐
│  lib.rs: Builder + 6 plugins + 12 comandos                              │
│  commands/{image, crypto, system, dotnet, nuget}.rs                     │
│  Red: solo nuget.rs → api.nuget.org                                     │
└─────────────────────────────────────────────────────────────────────────┘
```

## Capas

### 1. Interfaz: Angular

- **Arranque sin módulos (standalone).** `app.config.ts` registra el router con `withHashLocation()` y Monaco con `baseUrl: 'assets'` — comprobado, `src/app/app.config.ts:10` y `src/app/app.config.ts:12`. Las rutas con `#` hacen falta porque el WebView sirve los ficheros estáticos sin un servidor que reescriba rutas — hipótesis.
- **Monaco se copia como recurso estático.** `angular.json` copia `node_modules/monaco-editor/min` a `/assets/monaco/min/` — comprobado, `angular.json:59-60`.
- **Shell.** Todas las páginas cuelgan de `ShellComponent` (barra lateral, barra superior y paleta de órdenes), salvo `/welcome` — comprobado, `src/app/app.routes.ts:8-16`. `welcomeGuard` redirige a la primera ejecución mientras no exista la clave `dev-core-tools-welcomed` en `localStorage` — comprobado, `src/app/core/guards/welcome.guard.ts:8`.
- **Estado local.** Ajustes, historial, herramientas fijadas y recientes se guardan en `localStorage` (no hay base de datos ni ficheros) — comprobado, `src/app/core/services/settings.service.ts:251`, `src/app/core/services/history.service.ts:67`, `src/app/core/services/pinned.service.ts:49`. El historial se anota desde el shell al navegar, no desde cada herramienta — comprobado, `src/app/layout/shell/shell.component.ts:72`.
- **Internacionalización.** Hay 5 idiomas en total: inglés, español, chino, francés y ruso — comprobado, `src/app/core/i18n/i18n.service.ts:18-24`. `I18nDomService` traduce el DOM ya pintado: usa el texto fuente como clave y un `MutationObserver`, en lugar de traducir en las plantillas — comprobado, `src/app/core/i18n/i18n-dom.service.ts:4-5`, `src/app/core/i18n/i18n-dom.service.ts:23-28`; arranca en `src/app/app.component.ts:12`.
- **Red desde Angular.** Hay dos llamadas a `api.github.com` para buscar actualizaciones, apuntando al repo original `bolorundurowb/dev-core-tools`: una al arrancar el shell y otra en "Acerca de" — comprobado, `src/app/core/services/update-check.service.ts:6`, `src/app/core/services/update-check.service.ts:66-69`, `src/app/pages/about/about.component.ts:11`, `src/app/layout/shell/shell.component.ts:60`.

### 2. Puente: IPC de Tauri

- **Llamadas.** Angular llama a Rust con `invoke('<comando>', {...})` de `@tauri-apps/api/core`. El árbol NuGet usa además un `Channel<NugetEvent>` para emitir el progreso por eventos — comprobado, `src/app/tools/nuget-tree/nuget-tree.component.ts:548`, `src-tauri/src/commands/nuget.rs:173-177`.
- **Comandos expuestos.** Son 12, registrados en un único `generate_handler!` — comprobado, `src-tauri/src/lib.rs:15-31`:

  | Comando | Módulo | Quién lo usa desde Angular |
  |---|---|---|
  | `convert_image` | `image.rs:28` | `img-converter`, `img-resizer` |
  | `crop_image` | `image.rs:136` | nadie (`img-cropper` recorta con canvas) |
  | `get_image_info` | `image.rs:161` | nadie |
  | `hash_text`, `hash_file` | `crypto.rs:47`, `crypto.rs:52` | `hash` |
  | `compute_hmac` | `crypto.rs:107` | nadie (`hmac` usa WebCrypto) |
  | `bcrypt_hash`, `bcrypt_verify` | `crypto.rs:135`, `crypto.rs:142` | `bcrypt` |
  | `get_display_name` | `system.rs:33` | `settings.service.ts:200` |
  | `get_system_info` | `system.rs:41` | `first-run.component.ts:243` |
  | `inspect_dll` | `dotnet.rs:14` | `dll-inspector` |
  | `nuget_dependency_tree` | `nuget.rs:173` | `nuget-tree` |

  Que `crop_image`, `get_image_info` y `compute_hmac` no tienen ningún `invoke` en `src/` está comprobado: no hay ninguna coincidencia al buscar su nombre en los `.ts`.
- **Permisos (capabilities).** La ventana `main` tiene `fs:allow-read`, `fs:allow-write`, `shell:allow-open`, `dialog`, `process`, `autostart` y `updater` — comprobado, `src-tauri/capabilities/default.json:5-26`. Los permisos de `fs` no tienen ámbito (`scope`) en ese fichero — comprobado, `src-tauri/capabilities/default.json:18-20`. Su alcance efectivo depende de los valores por defecto del plugin — hipótesis.
- **CSP desactivada.** `security.csp` es `null` — comprobado, `src-tauri/tauri.conf.json:29-31`.

### 3. Núcleo: comandos Rust

- **Punto de entrada.** `main.rs` llama a `dev_core_tools_lib::run()`, y `lib.rs` monta el `Builder` con 6 plugins (autostart, fs, dialog, shell, process, updater) — comprobado, `src-tauri/src/lib.rs:8-14`.
- **Módulos.** Son 5: `image`, `crypto`, `system`, `dotnet` y `nuget`, reexportados con `pub use` — comprobado, `src-tauri/src/commands/mod.rs:1-11`.
- **Imágenes.** Con la crate `image` (PNG, JPEG, WebP, AVIF, ICO) — comprobado, `src-tauri/Cargo.toml:33`. Lee y escribe directamente en las rutas que manda la interfaz, y crea el directorio de salida si falta — comprobado, `src-tauri/src/commands/image.rs:29-56`.
- **.NET.** `inspect_dll` es un lector de PE/CLI escrito a mano, sin crate de terceros — comprobado, `src-tauri/src/commands/dotnet.rs:38-78`. `nuget_dependency_tree` resuelve dependencias contra `https://api.nuget.org/v3/...`, con estos límites: profundidad 25, 500 nodos, 10 peticiones simultáneas y 30 s en total — comprobado, `src-tauri/src/commands/nuget.rs:21-27`, `src-tauri/src/commands/nuget.rs:483`, `src-tauri/src/commands/nuget.rs:524`. Es la **única herramienta que sale a la red**, aunque la app se anuncia como "offline" — comprobado, `README.md:13`.
- **Perfil de release.** `panic = "abort"` y `lto = true` — comprobado, `src-tauri/Cargo.toml:52-56`. Con `abort`, un pánico dentro de un comando cerraría la app entera en vez de devolver un error — hipótesis, por la semántica documentada de Cargo.

## Catálogo de herramientas y carga bajo demanda

- **Fuente única del catálogo.** `src/app/core/tool-catalog.ts` define 8 categorías (`text`, `encode`, `crypto`, `image`, `web`, `transform`, `dotnet`, `utils`) con 52 herramientas — comprobado, `src/app/core/tool-catalog.ts:19-112`. De ahí se derivan `ALL_TOOLS`, `TOOL_BY_ID` y `searchTools()` — comprobado, `src/app/core/tool-catalog.ts:114`, `src/app/core/tool-catalog.ts:118`, `src/app/core/tool-catalog.ts:122`. Lo usan la barra lateral, la página de inicio, la paleta de órdenes (vía `search.service`), el historial, la primera ejecución y "Acerca de".
- **Rutas.** `app.routes.ts` declara a mano una ruta `tools/<carpeta>` por herramienta (52), cada una con `loadComponent: () => import(...)` — comprobado, `src/app/app.routes.ts:36-186`. Así, cada herramienta es un *chunk* aparte que solo se descarga al abrirla — hipótesis, porque es lo que hace el builder de Angular con `import()` dinámico y no se ha compilado. No se configura `withPreloading` — comprobado, `src/app/app.config.ts:10`.
- **Coherencia.** Las 52 carpetas de `src/app/tools`, las 52 rutas y las 52 entradas del catálogo coinciden una a una — comprobado, comparando los tres listados (`ls src/app/tools`, `path: 'tools/...'` en `app.routes.ts` y `route: '/tools/...'` en `tool-catalog.ts`). En cambio, el `id` del catálogo no siempre coincide con la carpeta (`js` → `js-beautify`, `md` → `markdown`, `unit-conv` → `unit-converter`…) — comprobado, `src/app/core/tool-catalog.ts:27-28`, `src/app/core/tool-catalog.ts:104`.
- **Añadir una herramienta** obliga a tocar tres sitios a mano, la carpeta, la ruta y la entrada del catálogo (y la traducción, si la hay) — comprobado, por la estructura anterior. No se ha encontrado nada que compruebe que los tres coinciden: no hay tests del catálogo ni de las rutas — hipótesis, porque es una ausencia.
- **Librerías pesadas bajo demanda.** `svgo` se importa de forma dinámica (`import('svgo/browser')`) — comprobado, `src/app/tools/svg-optimizer/svg-optimizer.component.ts:213`. Mermaid, Monaco y `marked` se importan de forma estática dentro del componente de su herramienta, así que quedan en el *chunk* de esa herramienta salvo que algo compartido los arrastre: Monaco entra por `provideMonacoEditor` en `app.config.ts` y 17 ficheros de `src/app/tools` mencionan Monaco o el `CodeEditorComponent` de `core` — hipótesis sobre el reparto final de *chunks*, que solo confirma un build.
