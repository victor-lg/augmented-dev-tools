---
id: SPEC-CSP-001
titulo: Política de seguridad de contenido (CSP) de la ventana de la app
estado: en-revision
version: 0.1
riesgo: R2
sustituye: null
adr: []
transversales: []
---

# SPEC-CSP-001 — Política de seguridad de contenido (CSP) de la ventana de la app

## 1. Objetivo

Que la ventana de Dev Core Tools cargue con una política de seguridad de contenido (CSP) restrictiva. Hoy `app.security.csp` es `null` en `src-tauri/tauri.conf.json`, así que un HTML inyectado en la ventana puede ejecutar scripts con los permisos de la ventana (`fs:allow-write`, `shell:allow-open`, `process:allow-exit`…) (`docs/analisis-inicial.md` §4, punto 1). Es urgente porque hay herramientas que pintan contenido de la persona como HTML marcado como seguro: la vista previa de Markdown inyecta el HTML de `marked` sin sanear (`bypassSecurityTrustHtml`), y el optimizador de SVG y Mermaid inyectan SVG.

La CSP no corrige esas inyecciones: impide que el HTML inyectado ejecute script, cargue recursos remotos o envíe datos fuera de la app por una petición o un formulario, sin dejar de funcionar ninguna herramienta. No impide que la ventana navegue a otra URL, por ejemplo si la persona pulsa un enlace del HTML inyectado (§2).

## 2. Alcance y exclusiones

- **Incluye:**
  - La CSP de la ventana `main` en la app compilada (FR-01 a FR-08) y en el modo de desarrollo (FR-09).
  - Que todas las herramientas y páginas sigan funcionando con esa CSP (FR-10), y lo que haga falta en la compilación de Angular para ello sin reescribir herramientas (FR-11).
  - Que Tauri no añada nada a `style-src` (FR-12).
- **Excluye:**
  - Los permisos de `src-tauri/capabilities/default.json` (el ámbito de `fs`, `process`, `shell`). Van en una spec aparte, VIC-219 (decisión de la persona, 26-12-2026).
  - Sanear el HTML de Markdown, del optimizador de SVG o de Mermaid. La CSP limita lo que puede hacer ese HTML; sanearlo es otro cambio.
  - Reescribir herramientas para quitar los estilos en línea (`style="…"`) o cumplir una CSP más estricta que la de esta spec.
  - El actualizador (VIC-216): el plugin `updater` hace sus peticiones desde Rust, fuera de la CSP.
  - A qué repositorio consultan «Acerca de» y el aviso de versión nueva. Hoy es el de la app original (FR-06); qué hacen en este fork se decide en otra issue. La CSP permite el origen `https://api.github.com`, no una ruta.
  - La navegación de la ventana a otra URL (un enlace del HTML de Markdown que la persona pulsa, por ejemplo). La CSP no la controla.

## 3. Actores

- **La persona usuaria**, que pega o abre contenido que puede venir de cualquier sitio (entrada no confiable) en las herramientas.
- **El WebView de Tauri**, que aplica la CSP. Tauri añade a la política, por su cuenta, *hashes* y *nonces* en `script-src` y, salvo que se le diga lo contrario (FR-12), *nonces* en `style-src` (§11).
- **La API de GitHub** (`https://api.github.com`), que consultan la página «Acerca de» y el aviso de versión nueva.

## 4. Requisitos funcionales

Las directivas y fuentes de esta sección usan la sintaxis de CSP nivel 3. «La CSP» es la política que aplica la ventana `main` de la app compilada (`npm run tauri:build`). Que Tauri añada *hashes* o *nonces* propios a `script-src` (§3) no incumple ningún FR.

- **FR-01:** La ventana `main` de la app compilada carga con una CSP. `app.security.csp` de `src-tauri/tauri.conf.json` no es `null` ni está vacía.
- **FR-02 (scripts):** La CSP tiene una directiva `script-src` propia con `'self'`, sin depender de `default-src`: así, lo que Tauri añada a `script-src` se suma a `'self'` en vez de crear una directiva que lo sustituya. Solo permite ejecutar los scripts de los ficheros de la app (`'self'`) y los que autorice Tauri con sus *hashes* o *nonces*. No contiene `'unsafe-inline'`, `'unsafe-eval'`, `'wasm-unsafe-eval'`, `'unsafe-hashes'`, `'strict-dynamic'`, `data:`, `blob:`, `http:`, `https:`, `*` ni ningún host, ni en `script-src` ni en `default-src`. Así, un `<script>` o un atributo `on…=` inyectado no se ejecuta.
- **FR-03 (workers):** Los workers solo se crean desde ficheros de la app: `worker-src 'self'`.
- **FR-04 (estilos):** La CSP permite las hojas de estilo de la app y los estilos en línea, en elementos `<style>` y en atributos `style`: `style-src 'self' 'unsafe-inline'`. Los atributos `style` y los `<style>` que Mermaid mete en el SVG se aplican (decisión de la persona, 26-12-2026). La política efectiva de `style-src` es exactamente esa, sin *hashes* ni *nonces*: con uno de ellos, el navegador ignora `'unsafe-inline'` y bloquea los atributos `style` y los `<style>` que se añaden al pintar (los de los componentes de Angular y los de Mermaid). Lo garantiza FR-12.
- **FR-05 (imágenes):** Las imágenes solo se cargan desde la app, `data:` y `blob:`: `img-src 'self' data: blob:`. Una imagen remota (`http:` o `https:`), también la de un `![](https://…)` en la vista previa de Markdown, no se carga (decisión de la persona, 26-12-2026).
- **FR-06 (conexiones):** Las peticiones de red desde la interfaz (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`) solo van a la app (`'self'`), al IPC de Tauri (`ipc:` y `http://ipc.localhost`) y a `https://api.github.com` (decisión de la persona, 26-12-2026): `connect-src 'self' ipc: http://ipc.localhost https://api.github.com`. Ningún otro origen. Hoy, «Acerca de» (`src/app/pages/about/about.component.ts`) y el aviso de versión nueva (`src/app/core/services/update-check.service.ts`) piden `https://api.github.com/repos/bolorundurowb/dev-core-tools/releases/latest`, o `…/releases` con la opción de versiones beta: el repositorio de la app original, no el de este fork (`victor-lg/augmented-dev-tools`). Esta spec no cambia esas peticiones (§2).
- **FR-07 (fuentes):** Las tipografías solo se cargan desde los ficheros de la app: `font-src 'self'`.
- **FR-08 (lo demás):** La CSP contiene `default-src 'self'`, `object-src 'none'`, `frame-src 'none'`, `base-uri 'self'` y `form-action 'none'`. No contiene ninguna otra directiva que amplíe lo que permiten FR-02 a FR-07.
- **FR-09 (desarrollo):** `app.security.devCsp` es la misma CSP más, solo en `connect-src`, el origen del servidor de desarrollo de Angular para la recarga en vivo (`ws://localhost:4200`). Nada de lo que añade el modo de desarrollo entra en la CSP de la app compilada. En escritorio, con `build.devUrl`, Tauri 2.12.1 carga el servidor de desarrollo directamente y puede no aplicar `devCsp` (§11): esta spec no exige comprobar la CSP en desarrollo; la que cuenta es la de la app compilada. FR-09 fija solo la configuración, para que `devCsp` no se aparte de `csp` si Tauri llega a aplicarla y para que no entre `localhost` en la CSP de la app compilada.
- **FR-10 (funcionamiento):** Con la CSP, todas las herramientas (`src/app/tools/`) y páginas (`src/app/pages/`) de la app hacen lo mismo que hacían sin ella, salvo lo que FR-05 bloquea. Con el uso normal de la app, la consola del WebView no muestra ninguna violación de la CSP. Las únicas violaciones esperadas son las que provoca a propósito un contenido pegado que FR-02 o FR-05 bloquean, como los de AC-06 y AC-07. En particular:
  - el editor de código (Monaco) carga, colorea y valida en las herramientas que lo usan: `csv-json`, `curl-to-code`, `diff`, `html-entities`, `js-beautify`, `json`, `json-schema`, `json-toml`, `jwt-builder`, `markdown`, `mermaid`, `openapi-viewer`, `sql`, `svg-exporter`, `svg-optimizer`, `xml` y `yaml`;
  - `mermaid` pinta el diagrama con sus estilos y lo exporta a SVG y a PNG;
  - `markdown`, `svg-optimizer`, `svg-exporter` y `regex` muestran su resultado, y la paleta de órdenes resalta lo que coincide con la búsqueda;
  - `img-converter`, `img-resizer`, `img-cropper` y `qr` muestran la vista previa y descargan el resultado, y `mock-data` y la página de ajustes descargan su fichero;
  - la página «Acerca de» y el aviso de versión nueva consultan `https://api.github.com`;
  - los controles de la ventana (cerrar, minimizar, maximizar, arrastrar), los diálogos de abrir y guardar (por ejemplo, en `hash` y `dll-inspector`) y el arranque automático de los ajustes funcionan.
- **FR-11 (compilación):** El `index.html` de la compilación de producción de Angular no contiene ningún atributo de evento (`onload=`, `onerror=`…): ni `'self'` ni los *hashes* de Tauri los autorizan, así que la CSP los bloquearía. Lo demás que carga `index.html` (scripts, hojas de estilo, iconos) son ficheros de la app, que `'self'` permite; si alguno no lo fuera, lo detecta AC-08. Los elementos `<script>` con contenido en línea sí valen, porque Tauri calcula su *hash* y lo añade a `script-src` (§11). Si la compilación genera atributos de evento (por ejemplo, el CSS crítico en línea de Angular, que carga la hoja de estilos con `onload`), se cambia la configuración de la compilación, no la CSP.
- **FR-12 (Tauri y `style-src`):** `app.security.dangerousDisableAssetCspModification` de `src-tauri/tauri.conf.json` es exactamente la lista `["style-src"]`. Así, Tauri no pone `nonce` en los `<style>` del HTML ni añade `'self'`, `'nonce-…'` ni *hashes* a `style-src`, y sigue añadiendo sus *hashes* y *nonces* a `script-src`. No vale `true`, que dejaría `script-src` sin los *hashes* de Tauri, ni ninguna otra directiva en la lista.

## 5. Criterios de aceptación

- **AC-01 → FR-01, FR-08:** Dado `src-tauri/tauri.conf.json`, cuando un test lee `app.security.csp`, entonces es una política no vacía (cadena u objeto de directivas) que contiene `default-src 'self'`, `object-src 'none'`, `frame-src 'none'`, `base-uri 'self'` y `form-action 'none'`, y solo contiene las directivas de FR-02 a FR-08.
- **AC-02 → FR-02:** Dado `app.security.csp`, entonces tiene una directiva `script-src` que contiene `'self'`, y ni `script-src` ni `default-src` contienen ninguna de las fuentes que FR-02 excluye.
- **AC-03 → FR-03, FR-04, FR-05, FR-06, FR-07:** Dado `app.security.csp`, entonces `worker-src`, `style-src`, `img-src`, `connect-src` y `font-src` contienen exactamente las fuentes de FR-03 a FR-07, sin ninguna otra.
- **AC-04 → FR-09:** Dado `src-tauri/tauri.conf.json`, entonces `app.security.devCsp` tiene las mismas directivas y fuentes que `app.security.csp`, salvo `connect-src`, que añade solo `ws://localhost:4200`; y `app.security.csp` no contiene `localhost`. Comprueba la configuración, no la política que aplica la ventana en desarrollo (FR-09).
- **AC-05 → FR-11:** Dado el `index.html` de `npm run build` (configuración de producción), entonces ningún elemento tiene un atributo cuyo nombre empiece por `on`.
- **AC-06 → FR-02 (prueba manual):** Dada la app compilada con la CSP, cuando la persona pega en la vista previa de Markdown `<img src="x" onerror="document.title='csp-roto'">`, entonces el título de la ventana no cambia. Como control, la misma carga en la app compilada desde `main` sin la CSP sí cambia el título: así se sabe que es la CSP lo que la bloquea. (Un `<script>` pegado no sirve de prueba: la vista previa inserta el HTML con `innerHTML`, que nunca ejecuta `<script>`.) En la compilación de depuración (§11), la consola muestra la violación de `script-src`.
- **AC-07 → FR-05 (prueba manual):** Dada la app compilada, cuando la persona pega en la vista previa de Markdown `![remota](https://example.com/a.png)`, entonces la imagen no se carga y el resto de la vista previa se pinta. En la compilación de depuración (§11), la consola muestra la violación de `img-src`.
- **AC-08 → FR-04, FR-06, FR-10, FR-12 (prueba manual):** Dado el artefacto de `app-windows` de la CI, cuando la persona abre cada herramienta y cada página de FR-10 y hace en cada una lo que FR-10 enumera para ella, entonces todas funcionan y se ven con sus estilos, también los atributos `style` y los estilos de Mermaid. Y dada la compilación de depuración (§11), cuando la persona repite el mismo recorrido con las herramientas de desarrollo abiertas, entonces la consola no muestra ninguna violación de la CSP, y la cabecera `Content-Security-Policy` del documento principal (pestaña de red) tiene `style-src 'self' 'unsafe-inline'`, sin `'nonce-…'` ni *hashes*, y un `script-src` que empieza por `'self'`. El PR de código deja en la issue los pasos, una línea por herramienta y página.
- **AC-09 → FR-12:** Dado `src-tauri/tauri.conf.json`, cuando un test lee `app.security.dangerousDisableAssetCspModification`, entonces es una lista con un solo elemento, `"style-src"`.

## 6. Casos límite, errores y decisiones pendientes

- **Casos límite y errores:**
  - Una herramienta que solo funcione con `'unsafe-eval'` o `'unsafe-inline'` en scripts, o con más fuentes de las que fija esta spec (por ejemplo, `blob:` en `worker-src` para Monaco o `data:` en `font-src`): la implementación se para y propone opciones (issue VIC-218, «Si se bloquea»). Ampliar la CSP es un cambio de esta spec.
  - El cargador AMD de Monaco (`assets/monaco/min/vs/loader.js`) contiene rutas con `eval` y `new Function`. Se espera que no se usen al cargar desde etiquetas `<script>` en el WebView; si se usan, aplica el punto anterior.
  - Un `<iframe>`, `<object>`, `<embed>`, `<form>` o `<base>` en el HTML de Markdown: FR-08 lo neutraliza (no carga, no envía, no cambia la base de las rutas).
  - El patrón de aislamiento de Tauri (`app.security.pattern` con `isolation`) no se usa: con FR-12, el *hash* del estilo de su iframe no entraría en `style-src`. Usarlo es un cambio de esta spec.
  - Sin red o con `https://api.github.com` caído: «Acerca de» y el aviso de versión se comportan como hoy sin conexión. La CSP no cambia ese caso.
- **Decisiones pendientes:** ninguna crítica. Las cuatro de la Fase 1 las tomó la persona el 26-12-2026: bloquear las imágenes remotas (FR-05), permitir solo `https://api.github.com` (FR-06), aceptar `'unsafe-inline'` solo en estilos (FR-04) y dejar los permisos para otra spec (§2). También pidió que el riesgo de los *nonces* en `style-src` no quedara abierto, sino resuelto con `dangerousDisableAssetCspModification` (FR-12), y que se dijera a qué repositorio consulta el `fetch` (FR-06).

## 11. Dependencias y restricciones

- **Tauri modifica la CSP** de los ficheros que sirve (comprobado en el código de la etiqueta `tauri-v2.12.1`, la versión de `src-tauri/Cargo.lock`: `crates/tauri-utils/src/html.rs`, `crates/tauri-codegen/src/context.rs` y `embedded_assets.rs`, `crates/tauri/src/manager/mod.rs`). Al compilar, añade `nonce="__TAURI_STYLE_NONCE__"` a cada `<style>` del HTML y calcula los *hashes* de los scripts. Al servir cada página, cambia ese marcador por un *nonce* aleatorio y añade `'self'` y `'nonce-…'` a `style-src`. La compilación de producción de Angular mete en `index.html` un `<style>` con el CSS crítico, así que sin FR-12 `style-src` llevaría un *nonce* y el navegador ignoraría `'unsafe-inline'`: la app saldría sin los estilos de los atributos `style` ni los de los componentes. Cada cambio de `style-src` lo condiciona la directiva `"style-src"` de `dangerousDisableAssetCspModification` (`can_modify("style-src")`), y los de `script-src`, la suya. La [guía de CSP de Tauri](https://v2.tauri.app/security/csp/) lo indica para este caso: «If you need `'unsafe-inline'`, set `dangerousDisableAssetCspModification` to the directives Tauri should leave as you wrote them». La referencia de configuración avisa de que la opción es peligrosa si la CSP no está bien configurada. Aquí solo afecta a los estilos, que esta spec ya abre con `'unsafe-inline'` (FR-04, §12). No es una decisión de arquitectura nueva: es configuración de Tauri dentro de `tauri.conf.json`.
- **Desarrollo:** según el mismo código, con `build.devUrl` Tauri no incrusta los ficheros de la app y, en escritorio, la ventana carga el servidor de desarrollo directamente, así que puede no aplicar `devCsp` (FR-09). No está probado.
- **Herramientas de desarrollo:** `src-tauri/Cargo.toml` no activa la *feature* `devtools` de Tauri, así que una compilación de release, como el artefacto de `app-windows`, no abre la consola. Lo que AC-06, AC-07 y AC-08 miran en la consola o en la cabecera se comprueba en una compilación de depuración (`npm run tauri:build -- --debug`), que usa la misma `tauri.conf.json` y los mismos ficheros de `frontendDist` y sí trae herramientas de desarrollo. Esta spec no activa `devtools` en release.
- **Las fuentes del IPC** (`ipc:`, `http://ipc.localhost`) son las que documenta Tauri 2 para su IPC. Si la versión de Tauri del proyecto necesita otras, aplica §6 (cambio de spec).
- **Ficheros:** el PR de código toca `src-tauri/tauri.conf.json` y, si hace falta para FR-11, `angular.json`; los dos son rutas sensibles (`.github/sdd/rutas-sensibles.txt`), así que es R2. Los tests de AC-01 a AC-05 y AC-09 van en `src-tauri/tests/` (ADR-0001). El de AC-05 lee `dist/dev-core-tools/browser/index.html` (`build.frontendDist`), que existe cuando corre `cargo test`: el job `ci` hace `npm run build` antes de los pasos de Rust (`.github/workflows/ci.yml`), y Tauri lo necesita para compilar. Si no existe, el test falla, no se salta.

## 12. Supuestos y riesgos

- **Riesgo que queda:** con `'unsafe-inline'` en `style-src`, un HTML inyectado puede cambiar la apariencia de la ventana o filtrar datos con selectores CSS, pero no hacia fuera: `img-src`, `font-src` y `connect-src` no permiten orígenes remotos, así que una `url(https://…)` en CSS no se carga.
- **Supuesto:** las herramientas no cargan nada remoto salvo lo inventariado (`fetch` a `https://api.github.com` en `about.component.ts` y `update-check.service.ts`), ni tipografías fuera del paquete (`@fontsource/*` se empaqueta con la app). Lo confirma AC-08.

## 13. Entregas

- VIC-218: la CSP de la ventana en `tauri.conf.json` (y `angular.json` si hace falta) con sus tests y la prueba manual (AC-01, AC-02, AC-03, AC-04, AC-05, AC-06, AC-07, AC-08, AC-09)
