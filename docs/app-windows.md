# Probar la app de Windows que compila la CI

La CI compila la app de escritorio para Windows en un runner de GitHub (`windows-latest`) y deja el resultado como artefacto del run. Así se puede probar a mano sin compilarla en un Windows propio, donde `npm ci` y la compilación de los crates ejecutarían sus scripts fuera de cualquier sandbox (VIC-163).

El workflow es `.github/workflows/app-windows.yml`. Corre:

- en cada PR contra `main` que toque la compilación: `angular.json`, `package.json`, `package-lock.json`, `src-tauri/**` o el propio workflow;
- a mano, sobre `main`, desde la pestaña **Actions** de GitHub: workflow **app-windows**, botón **Run workflow**, rama `main`.

Solo lee el repo (`permissions: contents: read`), no usa secretos y la app no va firmada.

## Descargar el artefacto

1. En GitHub, abre **Actions** y elige el workflow **app-windows**.
2. Entra en el run que quieras probar: el último de `main` (lanzado a mano) o el del PR.
3. Abajo, en **Artifacts**, descarga **app-windows**. Hace falta haber iniciado sesión en GitHub.
4. Descomprime el `.zip`. Dentro están:
   - `dev-core-tools.exe`: el ejecutable suelto, que se abre sin instalar nada;
   - `bundle/nsis/Dev Core Tools_<versión>_x64-setup.exe`: el instalador, por si quieres probar también la instalación.

El artefacto se borra a los 7 días. Si ya no está, vuelve a lanzar el workflow a mano.

La app necesita WebView2, que Windows 10 y 11 ya traen. El instalador lo descarga si falta; el ejecutable suelto, no.

## Aviso de SmartScreen

La app no está firmada, así que al abrirla Windows SmartScreen muestra «Windows protegió su PC». Para seguir:

1. Pulsa **Más información**.
2. Comprueba que el editor sale como «Editor desconocido» y que el fichero es el que acabas de descargar.
3. Pulsa **Ejecutar de todas formas**.

Si Windows bloquea el fichero entero (sin el botón), abre sus **Propiedades** y marca **Desbloquear** en la pestaña **General**. Hazlo solo con un artefacto que hayas descargado tú de un run de este repo.

## Qué probar

- Que la app arranca y abre la ventana principal.
- Unas cuantas herramientas, entre ellas alguna que use Rust (por ejemplo, el conversor de imágenes o el árbol de NuGet) y alguna solo de Angular (por ejemplo, el formateador de JSON).
- Anota en la issue de la entrega qué run probaste (su enlace) y qué funcionó.

## Fuera de alcance

La firma de código, las releases, el actualizador y los paquetes de macOS y Linux no están en este workflow.
