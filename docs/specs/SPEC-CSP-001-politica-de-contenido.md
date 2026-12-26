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

La CSP no corrige esas inyecciones: impide que el HTML inyectado ejecute script, cargue recursos remotos o envíe datos fuera de la app, sin dejar de funcionar ninguna herramienta.

## 2. Alcance y exclusiones

- **Incluye:**
  - La CSP de la ventana `main` en la app compilada (FR-01 a FR-08) y en el modo de desarrollo (FR-09).
  - Que todas las herramientas y páginas sigan funcionando con esa CSP (FR-10), y lo que haga falta en la compilación de Angular para ello sin reescribir herramientas (FR-11).
- **Excluye:**
  - Los permisos de `src-tauri/capabilities/default.json` (el ámbito de `fs`, `process`, `shell`). Van en una spec aparte, VIC-219 (decisión de la persona, 26-12-2026).
  - Sanear el HTML de Markdown, del optimizador de SVG o de Mermaid. La CSP limita lo que puede hacer ese HTML; sanearlo es otro cambio.
  - Reescribir herramientas para quitar los estilos en línea (`style="…"`) o cumplir una CSP más estricta que la de esta spec.
  - El actualizador (VIC-216): el plugin `updater` hace sus peticiones desde Rust, fuera de la CSP.
  - La navegación de la ventana a otra URL (un enlace del HTML de Markdown que la persona pulsa, por ejemplo). La CSP no la controla.

## 3. Actores

- **La persona usuaria**, que pega o abre contenido que puede venir de cualquier sitio (entrada no confiable) en las herramientas.
- **El WebView de Tauri**, que aplica la CSP. Tauri añade a la política, por su cuenta, los *hashes* o *nonces* de los scripts y estilos que inyecta él y los de los ficheros de la app.
- **La API de GitHub** (`https://api.github.com`), que consultan la página «Acerca de» y el aviso de versión nueva.

## 4. Requisitos funcionales

Las directivas y fuentes de esta sección usan la sintaxis de CSP nivel 3. «La CSP» es la política que aplica la ventana `main` de la app compilada (`npm run tauri:build`). Que Tauri añada *hashes* o *nonces* propios (§3) no incumple ningún FR.

- **FR-01:** La ventana `main` de la app compilada carga con una CSP. `app.security.csp` de `src-tauri/tauri.conf.json` no es `null` ni está vacía.
- **FR-02 (scripts):** La CSP solo permite ejecutar los scripts de los ficheros de la app (`'self'`) y los que autorice Tauri con sus *hashes* o *nonces*. No contiene `'unsafe-inline'`, `'unsafe-eval'`, `'wasm-unsafe-eval'`, `'unsafe-hashes'`, `'strict-dynamic'`, `data:`, `blob:`, `http:`, `https:`, `*` ni ningún host, ni en `script-src` ni en `default-src`. Así, un `<script>` o un atributo `on…=` inyectado no se ejecuta.
- **FR-03 (workers):** Los workers solo se crean desde ficheros de la app: `worker-src 'self'`.
- **FR-04 (estilos):** La CSP permite las hojas de estilo de la app y los estilos en línea, en elementos `<style>` y en atributos `style`: `style-src 'self' 'unsafe-inline'`. Los atributos `style` y los `<style>` que Mermaid mete en el SVG se aplican (decisión de la persona, 26-12-2026). Si Tauri añade un *hash* o un *nonce* a `style-src`, el navegador ignora `'unsafe-inline'`; la política efectiva tiene que seguir aplicando los estilos en línea (§11).
- **FR-05 (imágenes):** Las imágenes solo se cargan desde la app, `data:` y `blob:`: `img-src 'self' data: blob:`. Una imagen remota (`http:` o `https:`), también la de un `![](https://…)` en la vista previa de Markdown, no se carga (decisión de la persona, 26-12-2026).
- **FR-06 (conexiones):** Las peticiones de red desde la interfaz (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`) solo van a la app (`'self'`), al IPC de Tauri (`ipc:` y `http://ipc.localhost`) y a `https://api.github.com` (decisión de la persona, 26-12-2026): `connect-src 'self' ipc: http://ipc.localhost https://api.github.com`. Ningún otro origen.
- **FR-07 (fuentes):** Las tipografías solo se cargan desde los ficheros de la app: `font-src 'self'`.
- **FR-08 (lo demás):** La CSP contiene `default-src 'self'`, `object-src 'none'`, `frame-src 'none'`, `base-uri 'self'` y `form-action 'none'`. No contiene ninguna otra directiva que amplíe lo que permiten FR-02 a FR-07.
- **FR-09 (desarrollo):** En `npm run tauri dev`, la ventana carga con la misma CSP más, solo en `connect-src`, el origen del servidor de desarrollo de Angular para la recarga en vivo (`ws://localhost:4200`), con `app.security.devCsp`. Nada de lo que añade el modo de desarrollo entra en la CSP de la app compilada.
- **FR-10 (funcionamiento):** Con la CSP, todas las herramientas y páginas de la app hacen lo mismo que hacían sin ella, salvo lo que FR-05 bloquea, y la consola del WebView no muestra ninguna violación de la CSP durante ese uso. En particular:
  - el editor de código (Monaco) carga, colorea y valida en todas las herramientas que lo usan;
  - Mermaid pinta el diagrama con sus estilos y lo exporta a SVG y a PNG;
  - la vista previa de Markdown, el optimizador de SVG y el exportador de SVG muestran su resultado;
  - las herramientas de imágenes (conversor, redimensionador, recortador) y el QR muestran la vista previa y descargan el resultado;
  - «Acerca de» y el aviso de versión nueva consultan `https://api.github.com`;
  - los controles de la ventana (cerrar, minimizar, maximizar, arrastrar), los diálogos de abrir y guardar y el arranque automático funcionan.
- **FR-11 (compilación):** El `index.html` de la compilación de producción de Angular no contiene scripts en línea ni atributos de evento (`onload=`, `onerror=`…) que la CSP bloquearía. Si la compilación los genera (por ejemplo, el CSS crítico en línea de Angular, que carga la hoja de estilos con `onload`), se cambia la configuración de la compilación, no la CSP.

## 5. Criterios de aceptación

- **AC-01 → FR-01, FR-08:** Dado `src-tauri/tauri.conf.json`, cuando un test lee `app.security.csp`, entonces es una política no vacía (cadena u objeto de directivas) que contiene `default-src 'self'`, `object-src 'none'`, `frame-src 'none'`, `base-uri 'self'` y `form-action 'none'`, y solo contiene las directivas de FR-02 a FR-08.
- **AC-02 → FR-02:** Dado `app.security.csp`, entonces `script-src` (o `default-src`, si no hay `script-src`) contiene `'self'` y ninguna de las fuentes que FR-02 excluye.
- **AC-03 → FR-03, FR-04, FR-05, FR-06, FR-07:** Dado `app.security.csp`, entonces `worker-src`, `style-src`, `img-src`, `connect-src` y `font-src` contienen exactamente las fuentes de FR-03 a FR-07, sin ninguna otra.
- **AC-04 → FR-09:** Dado `src-tauri/tauri.conf.json`, entonces `app.security.devCsp` tiene las mismas directivas y fuentes que `app.security.csp`, salvo `connect-src`, que añade solo `ws://localhost:4200`; y `app.security.csp` no contiene `localhost`.
- **AC-05 → FR-11:** Dado el `index.html` de `npm run build` (configuración de producción), entonces no contiene ningún elemento `<script>` con contenido en línea ni ningún atributo que empiece por `on`.
- **AC-06 → FR-02 (prueba manual):** Dada la app compilada, cuando la persona pega en la vista previa de Markdown `<img src="x" onerror="document.title='csp-roto'">` y `<script>document.title='csp-roto'</script>`, entonces el título de la ventana no cambia y la consola del WebView muestra la violación de la CSP.
- **AC-07 → FR-05 (prueba manual):** Dada la app compilada, cuando la persona pega en la vista previa de Markdown `![remota](https://example.com/a.png)`, entonces la imagen no se carga (la consola muestra la violación de `img-src`) y el resto de la vista previa se pinta.
- **AC-08 → FR-04, FR-10 (prueba manual):** Dado el artefacto de `app-windows` de la CI, cuando la persona recorre todas las herramientas y páginas y hace en cada una lo que enumera FR-10, entonces todas funcionan, se ven con sus estilos y la consola del WebView no muestra ninguna violación de la CSP. El PR de código deja los pasos en la issue.

## 6. Casos límite, errores y decisiones pendientes

- **Casos límite y errores:**
  - Una herramienta que solo funcione con `'unsafe-eval'` o `'unsafe-inline'` en scripts, o con más fuentes de las que fija esta spec (por ejemplo, `blob:` en `worker-src` para Monaco o `data:` en `font-src`): la implementación se para y propone opciones (issue VIC-218, «Si se bloquea»). Ampliar la CSP es un cambio de esta spec.
  - El cargador AMD de Monaco (`assets/monaco/min/vs/loader.js`) contiene rutas con `eval` y `new Function`. Se espera que no se usen al cargar desde etiquetas `<script>` en el WebView; si se usan, aplica el punto anterior.
  - Un `<iframe>`, `<object>`, `<embed>`, `<form>` o `<base>` en el HTML de Markdown: FR-08 lo neutraliza (no carga, no envía, no cambia la base de las rutas).
  - Sin red o con `https://api.github.com` caído: «Acerca de» y el aviso de versión se comportan como hoy sin conexión. La CSP no cambia ese caso.
- **Decisiones pendientes:** ninguna crítica. Las cuatro de la Fase 1 las tomó la persona el 26-12-2026: bloquear las imágenes remotas (FR-05), permitir solo `https://api.github.com` (FR-06), aceptar `'unsafe-inline'` solo en estilos (FR-04) y dejar los permisos para otra spec (§2).

## 11. Dependencias y restricciones

- **Tauri modifica la CSP** de los ficheros que sirve: añade *hashes* de sus scripts y estilos y *nonces* (opción `dangerousDisableAssetCspModification`). Un *hash* o *nonce* en `style-src` hace que el navegador ignore `'unsafe-inline'` y bloquearía los atributos `style`. La implementación comprueba la política efectiva y, si hace falta, desactiva esa modificación solo en `style-src` (FR-04). No es una decisión de arquitectura nueva: es configuración de Tauri dentro de `tauri.conf.json`.
- **Las fuentes del IPC** (`ipc:`, `http://ipc.localhost`) son las que documenta Tauri 2 para su IPC. Si la versión de Tauri del proyecto necesita otras, aplica §6 (cambio de spec).
- **Ficheros:** el PR de código toca `src-tauri/tauri.conf.json` y, si hace falta para FR-11, `angular.json`; los dos son rutas sensibles (`.github/sdd/rutas-sensibles.txt`), así que es R2. Los tests de AC-01 a AC-04 van en `src-tauri/tests/` (ADR-0001).

## 12. Supuestos y riesgos

- **Riesgo que queda:** con `'unsafe-inline'` en `style-src`, un HTML inyectado puede cambiar la apariencia de la ventana o filtrar datos con selectores CSS, pero no hacia fuera: `img-src`, `font-src` y `connect-src` no permiten orígenes remotos, así que una `url(https://…)` en CSS no se carga.
- **Supuesto:** las herramientas no cargan nada remoto salvo lo inventariado (`fetch` a `https://api.github.com` en `about.component.ts` y `update-check.service.ts`), ni tipografías fuera del paquete (`@fontsource/*` se empaqueta con la app). Lo confirma AC-08.

## 13. Entregas

- VIC-218: la CSP de la ventana en `tauri.conf.json` (y `angular.json` si hace falta) con sus tests y la prueba manual (AC-01, AC-02, AC-03, AC-04, AC-05, AC-06, AC-07, AC-08)
