# Probar la app de Windows que compila la CI

La CI compila la app de escritorio para Windows en un runner de GitHub (`windows-latest`) y deja el resultado como artefacto del run. Así se puede probar a mano sin compilarla en un Windows propio, donde `npm ci` y la compilación de los crates ejecutarían sus scripts fuera de cualquier sandbox (VIC-163).

El workflow es `.github/workflows/app-windows.yml`. Corre:

- en cada PR contra `main` que toque la compilación: `angular.json`, `package.json`, `package-lock.json`, `src-tauri/**` o el propio workflow;
- a mano, desde la pestaña **Actions** de GitHub: workflow **app-windows**, botón **Run workflow**, eligiendo la rama (normalmente `main`).

Un PR que solo cambia el frontend (`src/**`, `tsconfig*.json`, la configuración de Tailwind o PostCSS) no lo lanza, aunque ese código entra en la app: la lista de rutas es la que fijó la issue para no gastar minutos de Windows en cada PR. Para probar uno de esos PR, lanza el workflow a mano sobre su rama.

Solo lee el repo (`permissions: contents: read`), no usa secretos y la app no va firmada.

## Descargar el artefacto

1. En GitHub, abre **Actions** y elige el workflow **app-windows**.
2. Entra en el run que quieras probar: el último de `main` (lanzado a mano) o el de un PR. Antes de descargar nada, comprueba arriba la rama y el commit del run:
   - vale un run sobre `main`, o el de un PR abierto desde una rama de este repo cuyo último commit ya has revisado;
   - **nunca** el de un PR que viene de un fork: el repo es público, ese artefacto sale del código de quien abrió el PR y ejecutarlo en tu Windows es justo lo que este workflow quiere evitar.
3. Abajo, en **Artifacts**, descarga **app-windows**. Hace falta haber iniciado sesión en GitHub. Junto al artefacto, GitHub muestra su `sha256:`; compáralo con el del `.zip` descargado, en PowerShell: `Get-FileHash .\app-windows.zip` (el algoritmo por defecto es SHA-256).
4. Descomprime el `.zip`. Dentro están:
   - `dev-core-tools.exe`: el ejecutable suelto, que se abre sin instalar nada;
   - `bundle/nsis/Dev Core Tools_<versión>_x64-setup.exe`: el instalador, por si quieres probar también la instalación.

El artefacto se borra a los 7 días. Si ya no está, vuelve a lanzar el workflow a mano.

La app necesita WebView2, que Windows 10 y 11 ya traen. El instalador lo descarga si falta; el ejecutable suelto, no.

## Aviso de SmartScreen

La app no está firmada, así que al abrirla Windows SmartScreen muestra «Windows protegió su PC». Para seguir:

1. Pulsa **Más información**.
2. Comprueba que el editor sale como «Editor desconocido» y que el fichero sale del `.zip` cuyo SHA-256 has comprobado en el paso 3 de arriba. «Editor desconocido» solo dice que no está firmado, no de dónde viene.
3. Pulsa **Ejecutar de todas formas**.

Si Windows bloquea el fichero entero (sin el botón), abre sus **Propiedades** y marca **Desbloquear** en la pestaña **General**. Hazlo solo con un artefacto que cumpla las condiciones del paso 2 de «Descargar el artefacto» (un run sobre `main` o de un PR de una rama de este repo, revisado; nunca de un fork) y cuyo SHA-256 hayas comprobado.

## Qué probar

- Que la app arranca y abre la ventana principal.
- Unas cuantas herramientas, entre ellas alguna que use Rust (por ejemplo, el conversor de imágenes o el árbol de NuGet) y alguna solo de Angular (por ejemplo, el formateador de JSON).
- Anota en la issue de la entrega qué run probaste (su enlace) y qué funcionó.

## Fuera de alcance

La firma de código, las releases, el actualizador y los paquetes de macOS y Linux no están en este workflow.
