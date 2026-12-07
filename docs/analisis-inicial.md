# Análisis inicial de la app heredada

Este documento analiza **Dev Core Tools**, copiada de `bolorundurowb/dev-core-tools`, antes de cambiarla. Es una foto del commit `b0c1331` de `main`, sacada leyendo el código y los lockfiles. No se ha ejecutado nada del repo: ni `npm`, ni `npx`, ni `cargo`, ni ningún script. Los PR del repo original se han leído con `gh`, solo en lectura.

Cada afirmación sobre el código cita `archivo:línea` y lleva una de estas dos marcas:

- **comprobado**: lo dice el código, la configuración o el lockfile en esa línea;
- **hipótesis**: es una deducción que no se ha podido confirmar sin ejecutar nada o sin una fuente que no está en el repo.

La arquitectura (capas, IPC, catálogo y carga bajo demanda) está en [architecture.md](architecture.md).

## Resumen

- La app tiene **52 herramientas**: 46 hechas solo con TypeScript y APIs del navegador, y 6 que llaman a comandos Rust. El catálogo, las rutas y las carpetas coinciden una a una (§2).
- **Los tests casi no existen y la CI no los corre.** Hay 2 ficheros `.spec.ts` de 52 herramientas y 4 tests en Rust. La CI no lanza `ng test` y solo se dispara en `master`, una rama que este repo no tiene (§1, §4).
- **Hay un riesgo de licencia que resolver antes de distribuir:** `ua-parser-js` 2.x es **AGPL-3.0-or-later**, en una app que se publica como MIT (§3).
- **La deuda de seguridad más relevante:** CSP desactivada, HTML de Markdown y SVG inyectado sin sanear, permisos de `fs` sin ámbito, y un "bcrypt" de respaldo que no es bcrypt (§4).
- **Los 12 PR abiertos del repo original son de Dependabot.** Ninguno añade funcionalidad. Interesan los parches de seguridad de dependencias de desarrollo, y no se deben traer tal cual los saltos de versión mayor (§5).

## 1. Construcción y pruebas

### Versiones declaradas

| Pieza | Versión | Fuente |
|---|---|---|
| App | 1.2.2, igual en npm y en Tauri | comprobado, `package.json:3`, `src-tauri/tauri.conf.json:4`, `src-tauri/Cargo.toml:3` |
| Angular | `^21.2.24` (21.2.25 en el lockfile) | comprobado, `package.json:16-23`, `package-lock.json` |
| TypeScript | `~5.9.3`, `strict: true` | comprobado, `package.json:74`, `tsconfig.json:7` |
| Tauri (crate / CLI / API) | 2.12.1 / 2.12.1 / 2.12.1 | comprobado, `src-tauri/Cargo.toml:21`, `package.json:58`, `package.json:31` |
| Rust | edición 2021, `rust-version = "1.77.2"` | comprobado, `src-tauri/Cargo.toml:8-9` |
| Node | el README pide 20.19+, 22.12+ o 24+; la CI usa 24 | comprobado, `README.md:110`, `.github/workflows/ci.yml:41` |
| Tailwind | 3.4.19 | comprobado, `package.json:73` |

No hay `.nvmrc` ni `rust-toolchain.toml`: la versión real de Node y de Rust depende de cada máquina y de `dtolnay/rust-toolchain@stable` en la CI — comprobado, por los ficheros de la raíz y `.github/workflows/ci.yml:45`.

### Órdenes

| Orden | Qué hace | Fuente |
|---|---|---|
| `npm start` | `ng serve --port 4200` | comprobado, `package.json:5` |
| `npm run build` | `ng build` → `dist/dev-core-tools/browser` | comprobado, `package.json:6`, `src-tauri/tauri.conf.json:10` |
| `npm test` | `ng test`: Karma + Jasmine en Chrome | comprobado, `package.json:9`, `angular.json:112-113` |
| `npm run tauri:dev` | lanza `npm run start` y abre la ventana contra `localhost:4200` | comprobado, `package.json:11`, `src-tauri/tauri.conf.json:7-8` |
| `npm run tauri:build` | lanza `npm run build` y empaqueta los instaladores | comprobado, `package.json:12`, `src-tauri/tauri.conf.json:9` |
| `cargo test` (en `src-tauri/`) | corre los 4 tests de `image.rs` | comprobado, `src-tauri/src/commands/image.rs:176-242` |

### Dependencias de sistema

En Linux, la CI instala `libwebkit2gtk-4.1-dev`, `build-essential`, `curl`, `wget`, `file`, `libxdo-dev`, `libssl-dev`, `libayatana-appindicator3-dev` y `librsvg2-dev` — comprobado, `.github/workflows/ci.yml:24-36`. `reqwest` usa `native-tls`, así que en Linux enlaza con OpenSSL (de ahí `libssl-dev`) — comprobado, `src-tauri/Cargo.toml:48`; lo de OpenSSL es hipótesis, por cómo funciona `native-tls` en Linux.

En Windows y macOS, el repo no documenta ninguna dependencia de sistema: `generate-release.yml` solo instala paquetes en Linux (`if: runner.os == 'Linux'`) — comprobado, `.github/workflows/generate-release.yml:92-93`. En Windows y macOS, la release confía en lo que traen los runners de GitHub (WebView2 y las herramientas de compilación de MSVC en Windows; Xcode Command Line Tools en macOS) — hipótesis, por la documentación de requisitos de Tauri. Queda sin documentar para una máquina local.

### Qué hace `ci.yml`

- Se dispara con `push` y `pull_request` **a `master`** — comprobado, `.github/workflows/ci.yml:3-9`. Este repo no tiene rama `master`: solo `main` — comprobado, `git branch -a`. Por eso, aunque se activara Actions, el workflow **no se dispararía nunca** — hipótesis, deducida de lo anterior.
- En un solo job de Ubuntu: instala las dependencias de sistema, Node 24 y Rust estable; luego `npm ci`, `npm run build`, `cargo build --locked` y `cargo test --locked` — comprobado, `.github/workflows/ci.yml:16-64`.
- **No corre `ng test`**, ni ningún linter ni comprobación de tipos aparte del build — comprobado, `.github/workflows/ci.yml:52-64`.
- Las *actions* se fijan por etiqueta mayor (`@v4`, `@v2`, `@stable`), no por SHA — comprobado, `.github/workflows/ci.yml:22`, `.github/workflows/ci.yml:39`, `.github/workflows/ci.yml:45`, `.github/workflows/ci.yml:48`.

### Qué hace `generate-release.yml`

- Se dispara con `push` a `master` o a mano, con `contents: write` — comprobado, `.github/workflows/generate-release.yml:3-10`.
- **`version`:** comprueba que la versión de `tauri.conf.json` y la de `package.json` coinciden. Si la etiqueta `v<versión>` aún no existe, pide release — comprobado, `.github/workflows/generate-release.yml:31-57`.
- **`build`:** en una matriz de Linux, Windows y macOS, lanza `npm run tauri:build` y sube los `.deb`, `.AppImage`, `.rpm`, `.msi`, `.exe` (NSIS) y `.dmg` — comprobado, `.github/workflows/generate-release.yml:59-132`.
- **`release`:** crea la release de GitHub con notas generadas — comprobado, `.github/workflows/generate-release.yml:134-176`.
- **No firma nada:** no hay certificados de Windows ni de macOS, `signingIdentity` es `null` y no se firman los artefactos del updater — comprobado, `src-tauri/tauri.conf.json:54`, `src-tauri/tauri.conf.json:57`, `.github/workflows/generate-release.yml:124-125`.

### Estado de las pruebas

- **Angular:** hay 2 ficheros de test (`img-converter`, con 5 `it`, y `nuget-tree`, con 18) de 52 herramientas — comprobado, `src/app/tools/img-converter/img-converter.component.spec.ts`, `src/app/tools/nuget-tree/nuget-tree.component.spec.ts`. No hay tests de servicios, del catálogo ni de las rutas — comprobado, `find src -name "*.spec.ts"`.
- **Rust:** hay 4 tests asíncronos, todos en `image.rs` — comprobado, `src-tauri/src/commands/image.rs:172-242`. `crypto.rs`, `dotnet.rs`, `nuget.rs` y `system.rs` no tienen tests — comprobado, ninguno contiene `#[test]` ni `mod tests`.
- No hay E2E, ni medida de cobertura en la CI, ni herramienta de mutación — comprobado, `package.json:54-75` y `.github/workflows/ci.yml`. `karma-coverage` está instalado, así que `ng test --code-coverage` podría medir la cobertura en local — comprobado que está, `package.json:69`; que funcione es hipótesis, porque no se ha ejecutado.
- El README dice que "cada funcionalidad se ha probado a fondo" — comprobado, `README.md:17`. El repo no lo respalda — comprobado, por lo anterior.

## 2. Inventario de herramientas

Leyenda de la columna **Lógica**:

- **TS:** solo TypeScript del componente;
- **Web:** usa APIs del navegador (WebCrypto, canvas, `DOMParser`);
- **Rust:** llama a un comando con `invoke`;
- **Rust→TS:** usa Rust si está disponible y cae a TS si falla.

Las líneas de código son las de los `.ts` sin tests. Que la herramienta use solo las librerías que se indican está comprobado buscando sus `import`. Que **ninguna** carpeta tenga más de un componente está comprobado con `ls src/app/tools/*`.

| # | Herramienta (carpeta) | Categoría | Lógica | Librerías de terceros | Tests | Líneas |
|---|---|---|---|---|---|---|
| 1 | `json` | Text & Code | TS | — | no | 256 |
| 2 | `xml` | Text & Code | Web (`DOMParser`, `xml.component.ts:51`) | — | no | 210 |
| 3 | `yaml` | Text & Code | TS, parser YAML propio (`yaml.component.ts:7`) | — | no | 282 |
| 4 | `sql` | Text & Code | TS | `sql-formatter` | no | 167 |
| 5 | `js-beautify` | Text & Code | TS | `js-beautify` | no | 153 |
| 6 | `markdown` | Text & Code | TS | `marked` | no | 165 |
| 7 | `mermaid` | Text & Code | TS | `mermaid` | no | 384 |
| 8 | `diff` | Text & Code | TS | `diff` | no | 220 |
| 9 | `text-case` | Text & Code | TS | — | no | 166 |
| 10 | `lorem` | Text & Code | TS | — | no | 187 |
| 11 | `regex` | Text & Code | TS (`explainRegex`, `regex.component.ts:20`) | — | no | 431 |
| 12 | `base64` | Encoding | TS (texto y ficheros) | — | no | 173 |
| 13 | `url-encode` | Encoding | TS | — | no | 116 |
| 14 | `html-entities` | Encoding | TS | — | no | 141 |
| 15 | `hex` | Encoding | TS | — | no | 208 |
| 16 | `jwt` | Encoding | TS | — | no | 213 |
| 17 | `hash` | Crypto | Rust→TS (`hash_text`, `hash_file`) | `@tauri-apps/plugin-dialog` | no | 304 |
| 18 | `hmac` | Crypto | Web (WebCrypto, `hmac.component.ts:121-124`) | — | no | 161 |
| 19 | `bcrypt` | Crypto | Rust→TS (`bcrypt.component.ts:173-187`) | — | no | 222 |
| 20 | `aes` | Crypto | Web (AES-GCM + PBKDF2, `aes.component.ts:171-227`) | — | no | 237 |
| 21 | `rsa-keygen` | Crypto | Web (`rsa-keygen.component.ts:124`) | — | no | 160 |
| 22 | `password-gen` | Crypto | Web (`getRandomValues`, `password-gen.component.ts:27`) | — | no | 220 |
| 23 | `uuid` | Crypto | Web (`uuid.component.ts:10-26`) | `uuid` | no | 207 |
| 24 | `jwt-builder` | Crypto | Web (HMAC, `jwt-builder.component.ts:286-293`) | — | no | 314 |
| 25 | `cert-decoder` | Crypto | TS, ASN.1/DER propio (`cert-decoder.component.ts:7-243`) | — | no | 396 |
| 26 | `img-converter` | Images | Rust (`convert_image`) | `@tauri-apps/plugin-dialog`, `plugin-fs` | **sí** | 524 |
| 27 | `img-resizer` | Images | Rust (`convert_image`) | `@tauri-apps/plugin-dialog`, `plugin-fs` | no | 373 |
| 28 | `img-cropper` | Images | Web (canvas, `img-cropper.component.ts:321-326`) | — | no | 346 |
| 29 | `svg-optimizer` | Images | TS | `svgo` (dinámico) | no | 262 |
| 30 | `svg-exporter` | Images | Web (canvas, `svg-exporter.component.ts:270-306`) | — | no | 336 |
| 31 | `color-tools` | Images | TS | — | no | 295 |
| 32 | `color-palette` | Images | TS | — | no | 465 |
| 33 | `qr` | Web & Network | TS | `qrcode` | no | 338 |
| 34 | `ip-cidr` | Web & Network | TS (IPv4/IPv6, `ip-cidr.component.ts:27-124`) | — | no | 349 |
| 35 | `user-agent` | Web & Network | TS | `ua-parser-js` | no | 236 |
| 36 | `http-status` | Web & Network | TS (tabla estática) | — | no | 924 |
| 37 | `curl-to-code` | Web & Network | TS (genera código; `axios` solo aparece en el texto generado, `curl-to-code.component.ts:106`) | — | no | 434 |
| 38 | `openapi-viewer` | Web & Network | TS, otro parser YAML propio (`openapi-viewer.component.ts:8`) | — | no | 374 |
| 39 | `unix-time` | Web & Network | TS | — | no | 276 |
| 40 | `datetime-util` | Web & Network | TS | — | no | 436 |
| 41 | `cron` | Web & Network | TS | `cron-parser`, `cronstrue` | no | 265 |
| 42 | `csv-json` | Data Transform | TS, parser CSV propio (`csv-json.component.ts:6`) | — | no | 207 |
| 43 | `json-toml` | Data Transform | TS, TOML propio (`json-toml.component.ts:10-57`) | — | no | 236 |
| 44 | `json-schema` | Data Transform | TS: **genera** un esquema a partir de un JSON, no valida (`json-schema.component.ts:29`) | — | no | 172 |
| 45 | `dll-inspector` | .NET | Rust (`inspect_dll`) | `@tauri-apps/plugin-dialog` | no | 196 |
| 46 | `nuget-tree` | .NET | Rust (`nuget_dependency_tree`, red) | — | **sí** | 646 |
| 47 | `unit-converter` | Utilities | TS | — | no | 135 |
| 48 | `base-converter` | Utilities | TS | — | no | 164 |
| 49 | `bitwise` | Utilities | TS | — | no | 467 |
| 50 | `unix-perms` | Utilities | TS | — | no | 586 |
| 51 | `mock-data` | Utilities | TS (`Math.random`, `mock-data.component.ts:17-21`) | — | no | 213 |
| 52 | `string-escaper` | Utilities | TS | — | no | 217 |

La categoría de cada herramienta está comprobada en `src/app/core/tool-catalog.ts:19-112`. La lógica, las librerías y los tests salen de buscar `invoke`, `import ... from` y `*.spec.ts` en cada carpeta — comprobado. Que las herramientas sin librería implementen todo a mano (sin dependencias escondidas en `core/`) es hipótesis: solo se han revisado los `import` de cada componente.

**En total:** 6 herramientas llaman a Rust (`hash`, `bcrypt`, `img-converter`, `img-resizer`, `dll-inspector` y `nuget-tree`), 2 tienen tests, y 10 usan librerías npm de terceros aparte de Tauri y Angular (11 paquetes, porque `cron` usa dos) — comprobado, por la tabla.

## 3. Licencias y código de terceros

### Licencia del proyecto

El proyecto es MIT, "Copyright (c) 2026 Winner-Timothy Bolorunduro" — comprobado, `LICENSE:1-3`, `src-tauri/Cargo.toml:6`. La copia tiene que conservar ese aviso de copyright — hipótesis, por el texto estándar de la licencia MIT.

### Dependencias directas de npm

Las licencias salen del campo `license` de `package-lock.json` — comprobado.

| Licencia | Paquetes |
|---|---|
| MIT | `@angular/*` (8), `cron-parser`, `cronstrue`, `js-beautify`, `marked`, `mermaid`, `monaco-editor`, `ngx-monaco-editor-v2`, `qrcode`, `sql-formatter`, `svgo`, `uuid`, `zone.js`; y en desarrollo, toda la cadena de Angular CLI, Karma/Jasmine, `@types/*`, `autoprefixer`, `postcss` y `tailwindcss` |
| MIT OR Apache-2.0 | `@tauri-apps/api`, `plugin-autostart`, `plugin-dialog`, `plugin-fs`, `plugin-shell`, `plugin-updater`, `@tauri-apps/cli` |
| Apache-2.0 | `rxjs`, `typescript` (desarrollo) |
| BSD-3-Clause | `diff` |
| 0BSD | `tslib` |
| OFL-1.1 | las 7 `@fontsource/*` (fuentes) |
| **AGPL-3.0-or-later** | **`ua-parser-js` 2.0.10** |

- **`ua-parser-js` es copyleft fuerte.** Se declara como dependencia de ejecución y la importa la herramienta `user-agent` — comprobado, `package.json:50`, `src/app/tools/user-agent/user-agent.component.ts:5`. Va dentro del instalador — hipótesis, porque no se ha construido. Si es así, distribuir la app como MIT con ese paquete exigiría cumplir la AGPL (entregar el código de la obra combinada) o sustituirlo — hipótesis: es una lectura de la licencia, no una opinión jurídica. La 1.x de `ua-parser-js` era MIT — hipótesis: lo segundo es conocimiento previo, no está en el repo. Además, `@types/ua-parser-js` está en la 0.7, la de la 1.x — comprobado, `package.json:64`.
- **Las fuentes OFL-1.1** permiten incluirlas en la app, pero no venderlas sueltas — hipótesis, por el texto de la licencia OFL.

### Crates de Rust directas

`Cargo.lock` no guarda licencias y desde este entorno no se ha podido consultar crates.io, así que la tabla siguiente es **hipótesis**, por conocimiento previo. Se puede confirmar con `cargo deny` o `cargo about` en un paso futuro.

| Licencia (hipótesis) | Crates (`src-tauri/Cargo.toml:17-50`) |
|---|---|
| MIT OR Apache-2.0 | `tauri`, `tauri-build` y los 6 `tauri-plugin-*`, `serde`, `serde_json`, `image`, `sha1`, `sha2`, `md-5`, `hmac`, `crc32fast`, `hex`, `reqwest`, `futures`, `thiserror` |
| MIT | `tokio`, `bcrypt` |

No hay indicios de copyleft entre las crates directas — hipótesis. No se han revisado las transitivas.

### ¿Hay código copiado de CyberChef (Apache-2.0) o de DevToys (MIT)?

- **No se ha encontrado ningún rastro.** Al buscar `cyberchef`, `devtoys`, `gchq`, `apache`, `copyright`, `licensed under`, `SPDX`, `ported from`, `adapted from` y `based on` en `src/` y `src-tauri/src/`, la única coincidencia es la entidad HTML `&copy;` — comprobado, `src/app/tools/html-entities/html-entities.component.ts:22`.
- CyberChef está en JavaScript, así que una copia se vería como funciones con su estilo (operaciones con `run(input, args)`). DevToys está en C#, así que no se puede copiar tal cual en TS ni en Rust. No se ha visto nada parecido en las herramientas revisadas — hipótesis: no se ha comparado línea a línea con ninguno de los dos proyectos.
- El README dice que el proyecto se escribió "con ayuda extensa de agentes de IA" — comprobado, `README.md:17`. Eso no descarta fragmentos memorizados de proyectos con licencia — hipótesis. Si importa, se puede pasar un detector de similitud (p. ej. ScanCode) en un paso aparte.

## 4. Deuda heredada

Ordenada por impacto, de mayor a menor.

### Seguridad

1. **CSP desactivada.** `"csp": null` — comprobado, `src-tauri/tauri.conf.json:30`. Con la CSP desactivada, cualquier HTML inyectado en el WebView puede ejecutar scripts y llamar a los comandos y plugins permitidos (`fs:allow-write`, `shell:allow-open`) — hipótesis, por el modelo de seguridad de Tauri.
2. **HTML de Markdown sin sanear.** La salida de `marked` se marca como segura con `bypassSecurityTrustHtml` — comprobado, `src/app/tools/markdown/markdown.component.ts:135-142`. `marked` no sanea por defecto, así que pegar un Markdown con `<img onerror=...>` ejecutaría script — hipótesis, por la documentación de `marked`.
3. **SVG sin sanear.** El SVG optimizado se inyecta con `bypassSecurityTrustHtml` tras quitar solo la cabecera `<?xml?>` — comprobado, `src/app/tools/svg-optimizer/svg-optimizer.component.ts:186-189`. Mermaid, en cambio, sí usa `securityLevel: 'strict'` — comprobado, `src/app/tools/mermaid/mermaid.component.ts:276`.
4. **Permisos de `fs` sin ámbito.** Hay `fs:allow-read` y `fs:allow-write` sin `scope` — comprobado, `src-tauri/capabilities/default.json:18-20`. Además, los comandos Rust leen y escriben en cualquier ruta que les mande la interfaz — comprobado, `src-tauri/src/commands/image.rs:29-56`, `src-tauri/src/commands/dotnet.rs:15`, `src-tauri/src/commands/crypto.rs:53`.
5. **Un "bcrypt" de respaldo que no es bcrypt.** Si el comando Rust falla, la herramienta calcula PBKDF2-SHA256 y lo devuelve con el prefijo `$2b$`, como si fuera bcrypt — comprobado, `src/app/tools/bcrypt/bcrypt.component.ts:140-150`, `src/app/tools/bcrypt/bcrypt.component.ts:173-180`. Ese hash no lo verificaría ninguna librería bcrypt real — hipótesis.
6. **Updater sin configurar.** `pubkey` vacía y un endpoint `releases.dev-core-tools.app` — comprobado, `src-tauri/tauri.conf.json:63-69`. Sin clave pública, el updater de Tauri no puede verificar las actualizaciones, y ese dominio no está bajo nuestro control — hipótesis. Aparte, la comprobación de versiones en Angular consulta las releases de `bolorundurowb/dev-core-tools`, el repo original y no esta copia — comprobado, `src/app/core/services/update-check.service.ts:6`.
7. **Posible recursión sin límite en el lector de PE.** A partir del nivel 2, `rt_version_data_rva` se llama a sí misma con `level + 1` sin tope — comprobado, `src-tauri/src/commands/dotnet.rs:128-135`. Una DLL con un directorio de recursos que apunte a sí mismo desbordaría la pila y cerraría la app (un desbordamiento de pila aborta el proceso con cualquier estrategia de pánico) — hipótesis, no se ha probado con un fichero malformado.
8. **`mock-data` y el `jti` de `jwt-builder` usan `Math.random`** — comprobado, `src/app/tools/mock-data/mock-data.component.ts:17-21`, `src/app/tools/jwt-builder/jwt-builder.component.ts:25-30` (este último solo si no hay `crypto.randomUUID`). Para datos de prueba basta; para un `jti` real no — hipótesis.

### Pruebas y CI

9. La CI apunta a `master` y no corre `ng test` — comprobado, `.github/workflows/ci.yml:3-9`, `.github/workflows/ci.yml:52-64`. Detalle en §1.
10. Hay 2 tests de componente de 52, y 4 tests de Rust en un solo módulo — comprobado, §1.
11. Las releases no se firman — comprobado, §1.

### Código y mantenimiento

12. **Hay comandos Rust registrados que no usa nadie:** `crop_image`, `get_image_info` y `compute_hmac` — comprobado, `src-tauri/src/lib.rs:18-23` y la búsqueda en `src/`. Y lógica duplicada: los hashes y bcrypt existen en Rust y también en TS como respaldo — comprobado, `src/app/tools/hash/hash.component.ts:224-234`.
13. **Dos parsers YAML propios distintos**, uno en `yaml` y otro en `openapi-viewer`, además de TOML, CSV y ASN.1 escritos a mano y sin tests — comprobado, `src/app/tools/yaml/yaml.component.ts:7`, `src/app/tools/openapi-viewer/openapi-viewer.component.ts:8`, `src/app/tools/json-toml/json-toml.component.ts:57`, `src/app/tools/csv-json/csv-json.component.ts:6`, `src/app/tools/cert-decoder/cert-decoder.component.ts:7`. Es probable que fallen con YAML o TOML que no sean triviales (anclas, cadenas multilínea, tablas en línea) — hipótesis.
14. **Componentes de un solo fichero muy grandes:** plantilla, estilos y lógica en el mismo `.ts`, hasta 924 líneas (`http-status`) — comprobado, §2.
15. **El catálogo, las rutas y las carpetas se mantienen a mano**, en tres sitios — comprobado, ver [architecture.md](architecture.md). Hoy coinciden.
16. **La i18n traduce el DOM ya pintado**, con un `MutationObserver` y el texto fuente como clave — comprobado, `src/app/core/i18n/i18n-dom.service.ts:23-28`. Cualquier cambio de texto en una plantilla rompe su traducción sin que nada avise — hipótesis.
17. **Los textos de producto no coinciden entre sí:** el manifiesto dice "30 tools", el README "45+" y el código tiene 52 — comprobado, `src-tauri/Cargo.toml:4`, `src-tauri/tauri.conf.json:47-48`, `README.md:21`. El README cita "Tauri v2.11" cuando la versión es la 2.12 — comprobado, `README.md:56`, `src-tauri/Cargo.toml:21`. La insignia de CI y las releases apuntan al repo original — comprobado, `README.md:11`, `README.md:63`.
18. **Funcionalidad anunciada que no existe:** el catálogo dice que el formateador XML hace "XPath", pero no hay ninguna evaluación XPath en el componente — comprobado, `src/app/core/tool-catalog.ts:24` y la búsqueda de `xpath`/`evaluate(` en `src/app/tools/xml/`. El catálogo anuncia "SHA-2" en hashes, pero solo hay SHA-256 y SHA-512, sin SHA-384 — comprobado, `src/app/core/tool-catalog.ts:50`, `src-tauri/src/commands/crypto.rs:15-43`. El catálogo dice que la herramienta QR hace "Generate and decode QR codes", pero no hay ninguna lectura de QR en el componente — comprobado, `src/app/core/tool-catalog.ts:78` y la búsqueda de `decode`, `scan`, `jsqr` y `BarcodeDetector` en `src/app/tools/qr/qr.component.ts`, sin coincidencias.
19. **La app no es del todo offline:** el árbol NuGet y la comprobación de actualizaciones salen a la red — comprobado, `src-tauri/src/commands/nuget.rs:483`, `src/app/core/services/update-check.service.ts:69`.
20. **Dependencias por actualizar:** hay 12 PR de Dependabot abiertos en el repo original (§5). El plugin `process` está en Rust, pero no hay `@tauri-apps/plugin-process` en npm — comprobado, `src-tauri/Cargo.toml:27`, `package.json:31-36`; no se usa desde TS — comprobado, buscando `plugin-process` en `src/`.

## 5. PR abiertos del repo original

Leídos el 2026-12-07 con `gh pr list` y `gh pr view` sobre `bolorundurowb/dev-core-tools`, solo en lectura. **Los 12 son de Dependabot** y solo tocan `package-lock.json`, `package.json` o `src-tauri/Cargo.lock`. Ninguno añade funcionalidad ni arregla código de la app. La versión "aquí" sale del lockfile de este repo — comprobado.

| PR | Qué sube | Aquí | Motivo según el PR | ¿Traer? |
|---|---|---|---|---|
| #59 | `@angular/cli` 21.2.26 → **22.3.0** (y `tar`) | 21.2.26 | alerta de seguridad | **No tal cual:** es un salto mayor de Angular CLI. Mejor una migración planificada a Angular 22 |
| #58 | `cookie` (Rust) 0.18.1 → 0.18.3 | 0.18.1 | alerta de seguridad | **Sí**, parche de una dependencia transitiva |
| #57 | `hono` 4.13.13 → 4.13.18 (dev) | 4.13.13 | "Security fixes" | **Sí** (transitiva de desarrollo) |
| #56 | `@hono/node-server` 2.1.5 → 2.1.8 (dev) | 2.1.5 | "Security fixes" | **Sí** |
| #55 | `follow-redirects` 1.16.1 → 1.16.2 | 1.16.1 | alerta de seguridad | **Sí** |
| #54 | `fast-uri` 3.1.8 → 3.1.9 (dev) | 3.1.8 | 4 vulnerabilidades de parseo de URI | **Sí** |
| #53 | `undici` 6.29.0 → 6.29.1 y `@angular-devkit/build-angular` | 6.29.0 | "Security fixes" | **Sí**, junto con #51 |
| #52 | `launch-editor` 2.14.1 → 2.14.2 (dev) | 2.14.1 | alerta de seguridad | **Sí** |
| #51 | `vite` 7.3.6 → 7.3.7 y `@angular-devkit/build-angular` 21.2.24 → 21.2.28 | 7.3.6 / 21.2.24 | parche | **Sí** |
| #50 | `@modelcontextprotocol/sdk` 1.31.0 → 1.32.1 y `@angular/cli` 21.2.26 → 21.2.28 | 1.31.0 / 21.2.26 | parche | **Sí**: es la continuación del `b0c1331` (#46) que ya tenemos |
| #48 | `postcss-selector-parser` 6.1.4 → 7.1.6 y **`tailwindcss` 3.4.19 → 4.3.3** | 3.4.19 | GHSA-rj75-hqrm-r3gf (CPU) | **No tal cual:** Tailwind 4 cambia la configuración (`tailwind.config.js`, PostCSS). Se puede tratar el aviso por separado |
| #47 | `katex` 0.16.47 → 0.18.10 y **`mermaid` 11.17.2 → 12.2.0** | 0.16.47 / 11.17.2 | seguridad en dependencias de `katex` | **Con cuidado:** Mermaid 12 es mayor y la herramienta `mermaid` no tiene tests |

Que los PR sean de Dependabot, sus títulos, ramas y versiones está comprobado con `gh`. La recomendación de "traer" es una **hipótesis de valor**: cualquier subida de dependencias es un cambio R2 en su propia issue, no en esta. Con Actions desactivado, ningún PR de dependencias tendrá verificación automática en este repo — comprobado, según la issue.

## 6. Cobertura frente a DevToys, CyberChef y generador-de-dni.es

Leyenda:

- ✅ **cubierta:** hay una herramienta que lo hace;
- 🟡 **parcial:** la hay, pero le falta algo relevante;
- 🏷️ **solo de nombre:** se anuncia y no se hace;
- ❌ **no está.**

Las listas de DevToys y de generador-de-dni.es se han leído de sus webs el 2026-12-07 (devtoys.app y generador-de-dni.es). La de CyberChef es de conocimiento previo, por categorías — hipótesis.

### DevToys (30 herramientas integradas)

| DevToys | Dev Core Tools | Estado |
|---|---|---|
| Cron Parser | `cron` | ✅ |
| Date | `unix-time`, `datetime-util` | ✅ |
| JSON Array to Table / CSV | `csv-json` | 🟡 (convierte CSV↔JSON y CSV→XML, `csv-json.component.ts:84`; sin vista de tabla) — hipótesis |
| JSON <> YAML | `yaml` | 🟡 (parser YAML propio, ver deuda 13) |
| Number Base | `base-converter` | ✅ |
| Base64 Text | `base64` | ✅ |
| Base64 Image | `base64` (modo fichero, `base64.component.ts:39`) | 🟡 (sin vista previa de imagen) — hipótesis |
| Certificate | `cert-decoder` | ✅ |
| GZIP | — | ❌ |
| HTML | `html-entities` | ✅ |
| JWT | `jwt`, `jwt-builder` | ✅ |
| QR Code | `qr` | 🟡 genera ✅; leer un QR es **solo de nombre** 🏷️: el catálogo lo anuncia y el componente no lo hace (deuda 18) |
| URL | `url-encode` | ✅ |
| JSON formatter | `json` | ✅ |
| SQL formatter | `sql` | ✅ |
| XML formatter | `xml` | ✅ (el "XPath" del catálogo es solo de nombre 🏷️, deuda 18) |
| Hash / Checksum | `hash` | 🟡 (sin SHA-384) |
| Lorem Ipsum | `lorem` | ✅ |
| Password | `password-gen` | ✅ |
| UUID | `uuid` | ✅ |
| Color Blind Simulator | — | ❌ |
| Image Converter | `img-converter` | ✅ |
| JSONPath | — | ❌ |
| Regular Expression | `regex` | ✅ |
| XML / XSD | — | ❌ (no valida contra XSD) |
| Escape / Unescape | `string-escaper` | ✅ |
| List Comparer | — | ❌ (hay `diff` de texto) |
| Markdown Preview | `markdown` | ✅ (sin sanear, deuda 2) |
| Analyzer & Utilities | `text-case` | 🟡 (cambio de mayúsculas; sin estadísticas ni ordenar líneas) — hipótesis |
| Text Comparer | `diff` | ✅ |

**Resultado:** 19 ✅, 6 🟡 (uno de ellos, QR, con una parte solo de nombre) y 5 ❌. De los complementos de terceros de DevToys, la app ya tiene **JSON Schema** (aunque solo genera, no valida) y **RSA Generator**.

### CyberChef (por categorías; hipótesis)

| Categoría de CyberChef | Cubierta por | Estado |
|---|---|---|
| Codificaciones (Base64, Hex, URL, entidades HTML) | `base64`, `hex`, `url-encode`, `html-entities` | ✅ en lo básico; ❌ Base32/58/85, charsets |
| Cifrado (AES, RSA) | `aes` (solo GCM), `rsa-keygen` | 🟡: sin otros modos, DES/3DES, ni cifrar/firmar con RSA |
| Hashing | `hash`, `hmac`, `bcrypt` | 🟡: sin SHA-3, BLAKE, SHA-384 |
| Formatos de datos (JSON, XML, YAML, CSV, TOML) | `json`, `xml`, `yaml`, `csv-json`, `json-toml` | ✅ |
| Red (IP, CIDR, User-Agent, HTTP) | `ip-cidr`, `user-agent`, `http-status` | ✅ |
| Fecha y hora | `unix-time`, `datetime-util` | ✅ |
| Aritmética y lógica (bits, bases) | `bitwise`, `base-converter` | ✅ |
| Compresión (gzip, zlib, zip) | — | ❌ |
| Extractores (emails, URLs, IP de un texto) | — | ❌ |
| Forense y ficheros (magic bytes, entropía, strings) | `dll-inspector`, solo para PE | 🟡 |
| Multimedia (EXIF, imágenes) | `img-*`, `svg-*` | 🟡: sin EXIF |
| **Recetas encadenadas** (el modelo de CyberChef) | — | ❌: cada herramienta es independiente |

### generador-de-dni.es

| generador-de-dni.es | Dev Core Tools | Estado |
|---|---|---|
| DNI, NIE, Pasaporte, Seguridad Social | — | ❌ |
| NIFs europeos, CIF / perfiles de empresa | `mock-data` (nombres de empresa ficticios, `mock-data.component.ts:11`) | ❌: no genera identificadores válidos |
| Perfiles de personas | `mock-data` | 🟡: nombres, emails y direcciones genéricos, sin documentos españoles — hipótesis sobre el contenido exacto |
| Contraseñas | `password-gen` | ✅ |
| IBAN | — | ❌ |
| Tarjetas | `mock-data`, campo "Credit Card (masked)" | 🟡: un prefijo y cuatro dígitos al azar con `XXXX` en medio, no un número válido — comprobado, `src/app/tools/mock-data/mock-data.component.ts:33-36`, `src/app/tools/mock-data/mock-data.component.ts:171` |
| Código LEI, ISIN, CUPS, Referencia catastral | — | ❌ |
| Códigos QR | `qr` | ✅ |
| Dirección MAC | — | ❌ |
| Dirección IP | `ip-cidr` (calcula, no genera) | 🟡 |
| IMEI, Matrículas, Bastidor (VIN) | — | ❌ |
| UUID | `uuid` | ✅ |
| Generador de textos | `lorem` | ✅ |

Que `mock-data` no contiene DNI, NIE, CIF ni IBAN está comprobado: no hay ninguna coincidencia de esos términos en `src/app/tools/mock-data/mock-data.component.ts`.

**Resultado:** de generador-de-dni.es, la app cubre lo genérico (contraseñas, QR, UUID, textos), pero **nada de los identificadores españoles y financieros con dígito de control**, que es lo propio de ese sitio.
