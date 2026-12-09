<!--
Plantilla del workflow SDD + IA v1.0 (D04).

- Una página como máximo. Si crece más, el detalle pertenece a una spec.
- Se crea al terminar el primer descubrimiento (F1) y se actualiza solo
  cuando cambia el rumbo del producto, mediante PR como cualquier otro
  documento.
- No contiene requisitos con ID: esos viven en docs/specs/.
-->

# Visión de Dev Core Tools

<!-- Esqueleto de la adopción del workflow (VIC-123). Lo que dice sale del README y de docs/analisis-inicial.md; lo marcado como pendiente se decide en el primer descubrimiento (F1). -->

## Objetivo

Una app de escritorio, local y sin conexión, que reúne las utilidades de uso diario de un desarrollador: formatear, codificar, inspeccionar, convertir y generar, sin mandar los datos a un servicio remoto.

## Usuarios

Desarrolladores que trabajan con fragmentos, tokens, imágenes y ficheros de configuración que no quieren pegar en una web. Pendiente de concretar en el descubrimiento.

## Límites

Pendiente del descubrimiento.

## Capacidades

Las 52 herramientas heredadas están inventariadas en [analisis-inicial.md](analisis-inicial.md) §2. Ninguna tiene spec todavía.

- Herramientas heredadas — pendiente
- Herramientas nuevas — pendiente

## Restricciones conocidas

- Windows, macOS y Linux, empaquetada con Tauri 2.
- Licencia MIT heredada, que obliga a conservar el aviso de copyright original. El riesgo de licencia de `ua-parser-js` (la 2.x es AGPL-3.0) quedó resuelto en VIC-124 con la 1.x, MIT (`docs/analisis-inicial.md` §3).
