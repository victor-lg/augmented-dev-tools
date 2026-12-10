---
id: SPEC-JSONTOML-001
titulo: Conversión fiel de claves especiales o con cualquier carácter en json-toml
estado: en-revision
version: 0.5
riesgo: R2
sustituye: null
adr: []
transversales: []
---

# SPEC-JSONTOML-001 — Conversión fiel de claves especiales o con cualquier carácter en json-toml

## 1. Objetivo

Que el conversor JSON / TOML (herramienta `json-toml`) trate las claves `__proto__`, `constructor` y `prototype` como claves normales: las conserva en la salida y no altera ningún objeto compartido de la app. Hoy, un TOML con la tabla `[__proto__]` añade propiedades a `Object.prototype`, lo que afecta a todos los objetos de la app (contaminación del prototipo).

Y que, en el sentido JSON → TOML, una clave con cualquier carácter, también los que tienen significado en una expresión regular, se convierta sin error y sin colgar la herramienta, escrita como una clave TOML válida (entre comillas cuando no es una clave «bare») y sin alterar el resto de la salida; y que una clave que TOML no puede representar (con un sustituto UTF-16 suelto) dé un error claro que la nombre, en lugar de una excepción genérica o de una salida inválida. Hoy una tabla llamada `(` hace fallar la conversión, una llamada `|` cambia los `.` de sus valores por `[`, una llamada `(a+)+b` puede dejar la conversión colgada (retroceso catastrófico de una expresión regular), y las claves que TOML obliga a entrecomillar salen sin comillas, así que la salida no es TOML válido.

## 2. Alcance y exclusiones

- **Incluye:** el trato que da el conversor a las claves `__proto__`, `constructor` y `prototype` en los dos sentidos (JSON → TOML y TOML → JSON), en las posiciones que enumera FR-01. También que ninguna conversión altere objetos compartidos de la app (FR-02). Y, en el sentido JSON → TOML, que una clave con cualquier carácter se convierta sin error, escrita como clave TOML válida y sin cambios en el resto de la salida, o con un error claro si TOML no puede representarla (FR-03) y en un tiempo acotado (NFR-01).
- **Excluye:**
  - El resto del comportamiento de la herramienta: el soporte de la especificación TOML, el formato de la salida (salvo cómo se escriben las claves en las posiciones de FR-03) y la interfaz. Se especificará cuando se toque.
  - El soporte incompleto de TOML del parser heredado, que queda como está. Esta spec no exige que el conversor entienda construcciones que hoy no entiende, como las claves entre comillas (`["__proto__"]`) o las claves con punto en una línea `clave = valor`.
  - El fallo de JSON → TOML con tablas de más de un nivel, que afecta a cualquier clave: `{"a": {"b": {"c": 1}}}` sale como `[b]` en lugar de `[a.b]` (VIC-151). Son las tablas que excluye FR-01: las de una clave que, dentro de un objeto del primer nivel o de un objeto de un array del primer nivel, tiene como valor otro objeto. Tampoco se fija cómo se escriben las claves en esas tablas. Las tablas de array dentro de un objeto del primer nivel (`[[a.b]]`) no son de esas: FR-03 sí fija cómo se escribe su nombre.
  - Las claves con cualquier carácter en el sentido TOML → JSON: el parser heredado no construye expresiones regulares con la entrada, y su soporte incompleto queda como está. En particular, no lee claves entre comillas, así que una salida de JSON → TOML con claves entre comillas no se puede volver a convertir a JSON con esta herramienta.
  - Otras claves con el nombre de una propiedad heredada (`toString`, `hasOwnProperty`…). FR-01 no dice cómo se convierten. FR-02 sí las cubre: tampoco pueden alterar objetos compartidos.

## 3. Actores

La persona que usa la herramienta y pega un texto JSON o TOML, que puede venir de cualquier sitio (entrada no confiable).

## 4. Requisitos funcionales

- **FR-01:** Cuando la entrada contiene una clave llamada `__proto__`, `constructor` o `prototype` en una de estas posiciones, el conversor la conserva en la salida como una clave propia más, con su valor (escalar, array o tabla), igual que haría con cualquier otro nombre. No la rechaza ni la omite. Las posiciones cubiertas son:
  - **TOML → JSON:** cualquier tramo del nombre de una tabla (`[k]`, `[a.k]`, `[k.b]`) o de una tabla de array (`[[k]]`, `[[a.k]]`, `[[k.b]]`); y la clave, sin puntos ni comillas, de una línea `k = valor`, en la raíz o dentro de una tabla.
  - **JSON → TOML:** una clave del objeto raíz, de un objeto del primer nivel o de un objeto dentro de un array del primer nivel (tabla de array). Se excluye el caso en que esa clave, dentro de un objeto del primer nivel o de un objeto de un array del primer nivel, tiene como valor otro objeto: daría una tabla anidada, que sale del soporte heredado (§2).
- **FR-02:** Convertir cualquier entrada, en cualquiera de los dos sentidos, no añade, cambia ni elimina propiedades de ningún objeto que no haya creado la propia conversión. En particular, no toca `Object.prototype`, `Array.prototype`, `Function.prototype`, ni las funciones globales `Object` y `Function`.
- **FR-03:** En el sentido JSON → TOML, en las posiciones que FR-01 cubre para ese sentido (con su misma exclusión), el conversor escribe cada clave, con su texto ya decodificado (el que da `JSON.parse`), así:
  - si es una clave «bare» de TOML, es decir, uno o más caracteres de `A-Z`, `a-z`, `0-9`, `_` y `-`, tal cual;
  - si no lo es (también la clave vacía), como cadena básica de TOML: entre comillas dobles, con `"` escrita como `\"`, `\` como `\\` y los caracteres de control (U+0000 a U+001F y U+007F) con los escapes de TOML: `\b`, `\t`, `\n`, `\f` y `\r` para U+0008, U+0009, U+000A, U+000C y U+000D, y `\uXXXX`, con cuatro cifras hexadecimales en mayúscula, para los demás. Los demás caracteres se escriben tal cual.

  En el nombre de una tabla o de una tabla de array con varios tramos, cada tramo se escribe por separado con esta regla, y los tramos se unen con `.`. Con cualquier otra clave, la conversión termina sin error, y el nombre de una clave no cambia ninguna otra parte de la salida: ni las líneas de las demás claves ni los valores.

  Una clave con un sustituto UTF-16 suelto (una unidad de código entre U+D800 y U+DFFF que no forma par con otra), que `JSON.parse` acepta, no se puede representar en TOML, ni tal cual ni con un escape. Cuando la entrada tiene una clave así, en cualquier posición (también en las tablas anidadas que esta regla excluye para la escritura), la conversión termina con un error y sin salida TOML. El mensaje del error dice que la clave no se puede representar en TOML y la nombra escrita como cadena JSON, como la escribe `JSON.stringify` (con el sustituto como `\uXXXX`, en minúscula). No es una excepción genérica ni una salida inválida.

## 5. Criterios de aceptación

- **AC-01 → FR-01:** Dado el sentido TOML → JSON y la entrada

  ```toml
  [__proto__]
  polluted = true

  [constructor.prototype]
  polluted = true

  [a]
  prototype = 1
  ```

  cuando se convierte, la salida JSON, leída con `JSON.parse`, contiene las claves propias (según `Object.hasOwn`) `__proto__` (con `polluted: true`), `constructor` (con `prototype.polluted: true`) y `a` (con `prototype: 1`).
- **AC-02 → FR-01:** Dado el sentido JSON → TOML y la entrada `{"__proto__": {"polluted": true}, "constructor": {"polluted": true}, "prototype": 1}`, cuando se convierte, la salida TOML contiene la línea `prototype = 1`, la tabla `[__proto__]` con `polluted = true` y la tabla `[constructor]` con `polluted = true`.
- **AC-03 → FR-02:** Dadas, una a una, las entradas de AC-01, AC-02, AC-04 y AC-05, y los TOML `[[__proto__]]` (con `polluted = true` debajo), `[[constructor]]` (ídem), `[constructor]` (ídem), `[constructor.constructor]` (ídem), `[x.__proto__]` (ídem), `[[x.__proto__]]` (ídem), `[[__proto__.b]]` (ídem) y `[toString]` (ídem), cuando se convierte cada una, ninguna salvo `[toString]` termina con error (FR-01 no dice cómo se convierte esa clave), y las propiedades propias (nombre y valor) de `Object.prototype`, `Array.prototype`, `Function.prototype`, `Object`, `Function` y `Object.prototype.toString` son las mismas que antes de convertir. En particular, `({} as any).polluted` y `([] as any).polluted` siguen siendo `undefined`.
- **AC-04 → FR-01:** Dado el sentido TOML → JSON y la entrada

  ```toml
  __proto__ = 1
  constructor = [1, 2]

  [[prototype]]
  x = 1

  [[prototype]]
  x = 2

  [t]
  __proto__ = [1]
  ```

  cuando se convierte, la conversión termina sin error y la salida JSON, leída con `JSON.parse`, contiene las claves propias (según `Object.hasOwn`) `__proto__` con `1`, `constructor` con `[1, 2]`, `prototype` con `[{"x": 1}, {"x": 2}]` y `t` con la clave propia `__proto__` con `[1]`.
- **AC-05 → FR-01:** Dado el sentido JSON → TOML y la entrada `{"__proto__": 1, "constructor": [1, 2], "prototype": [{"x": 1}, {"__proto__": 2}]}`, cuando se convierte, la salida TOML contiene las líneas `__proto__ = 1` y `constructor = [1, 2]`, y dos tablas `[[prototype]]`, la primera con `x = 1` y la segunda con `__proto__ = 2`.
- **AC-06 → FR-01:** Dado el sentido TOML → JSON y, una a una, las entradas `[x.__proto__]`, `[[x.__proto__]]` y `[[__proto__.b]]`, cada una con `polluted = true` debajo, cuando se convierte cada una, la conversión termina sin error y la salida JSON, leída con `JSON.parse`, tiene como claves propias (según `Object.hasOwn`), respectivamente: `x` con la clave `__proto__` y dentro `polluted: true`; `x` con un array de un elemento que tiene la clave `__proto__` y dentro `polluted: true`; y `__proto__` con un array de un elemento que tiene la clave `b` y dentro `polluted: true`.
- **AC-07 → FR-03:** Dado el sentido JSON → TOML y, una a una, las entradas `{"K": {"v": "a.b"}}` con cada clave `K` de esta lista, cuando se convierte cada una, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, la cabecera indicada y `v = "a.b"`:
  - `(`, `)`, `[`, `]`, `{`, `}`, `*`, `+`, `?`, `.`, `|`, `^`, `$`, `$&`, `$1`, `#`, `=`, `a b` (con un espacio), `a.b`, `ñ`, `😀` (un par de sustitutos válido; en el JSON, `"\ud83d\ude00"`) y `(a+)+b`: la clave entre comillas dobles, sin más cambios (`["("]`, `["$&"]`, `["a b"]`, `["a.b"]`, `["ñ"]`, `["😀"]`, `["(a+)+b"]`…).
  - `\` (en el JSON, `"\\"`): `["\\"]`.
  - `"` (en el JSON, `"\""`): `["\""]`.
  - La clave vacía (`""`): `[""]`.
  - `a`, un salto de línea y `b` (en el JSON, `"a\nb"`): `["a\nb"]`. Y con U+0009, U+000D, U+0008 y U+000C en lugar del salto de línea: `["a\tb"]`, `["a\rb"]`, `["a\bb"]` y `["a\fb"]`.
  - U+0001 y U+007F (en el JSON, `"\u0001"` y `"\u007f"`): `["\u0001"]` y `["\u007F"]`.
  - Las claves «bare» `abc`, `A-Z_09` y `-`: tal cual, sin comillas (`[abc]`, `[A-Z_09]` y `[-]`).
- **AC-08 → FR-03:** Dado el sentido JSON → TOML y, una a una, estas entradas, cuando se convierte cada una, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, las indicadas:
  - `{"(x": 1, "t": {"[t.v": 1}, "a.b": {"c": 2}, "[y": [{"e f": 1}]}`: `"(x" = 1`, `[t]`, `"[t.v" = 1`, `["a.b"]`, `c = 2`, `[["[y"]]` y `"e f" = 1`.
  - `{"": {"y": [{"v": 1}]}}` (la clave vacía en la raíz, con una tabla de array dentro): `[""]`, `[["".y]]` y `v = 1`.
  - `{"a b": {"c.d": [{"v": 1}]}}`: `["a b"]`, `[["a b"."c.d"]]` y `v = 1`.
- **AC-09 → NFR-01:** Dado el sentido JSON → TOML y la entrada `{"(a+)+b": {"[aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!": 1}}` (la clave de dentro es `[`, 40 letras `a` y `!`), cuando se convierte, la conversión termina sin error en menos de 1 segundo y las líneas no vacías de la salida son exactamente, en este orden, `["(a+)+b"]` y `"[aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!" = 1`.
- **AC-10 → NFR-01:** Dado el sentido JSON → TOML y la entrada `{"a": {"(a+)+b": {"[a.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!": 1}}}` (una tabla anidada, fuera de FR-03; la clave más interna es `[a.`, 40 letras `a` y `!`), cuando se convierte, la conversión termina sin error en menos de 1 segundo. Este AC no dice nada de la salida, que depende del fallo de las tablas de más de un nivel (§2).
- **AC-11 → FR-03:** Dado el sentido JSON → TOML y, una a una, las entradas (escritas tal cual en el JSON, con el escape `\u`) `{"a\ud800b": 1}` (en la raíz), `{"[y": [{"\udc00": 1}]}` (en una tabla de array del primer nivel) y `{"t": {"u": {"\ud800x": 1}}}` (en una tabla anidada), cuando se convierte cada una, la herramienta muestra un error y ninguna salida TOML, y el texto del error contiene `TOML` y la clave escrita como cadena JSON: `"a\ud800b"`, `"\udc00"` y `"\ud800x"`, respectivamente.

## 6. Casos límite, errores y decisiones pendientes

- **Casos límite y errores:**
  - Tablas de array con esas claves en cualquier tramo (`[[__proto__]]`, `[[x.__proto__]]`, `[[__proto__.b]]`): mismo trato que con cualquier otro nombre; no dan error (AC-03, AC-04, AC-06).
  - Valores escalares o arrays en esas claves, en la raíz o dentro de una tabla (`__proto__ = 1`, `[t]` con `__proto__ = [1]`): se conservan con su valor (AC-04, AC-05).
  - Rutas encadenadas (`[constructor.prototype]`, `[x.__proto__]`): cada tramo es una clave propia (AC-01, AC-03).
  - Claves con metacaracteres de expresión regular como nombre de tabla (`(`, `[`, `|`…): se convierten sin error, entre comillas, y sin cambiar las líneas de dentro (AC-07).
  - Claves con punto (`a.b`): se escriben entre comillas, como una sola clave y no como dos tramos (AC-07, AC-08).
  - Una clave dentro de una tabla que empieza por `[`, el nombre de esa tabla y un punto (`{"t": {"[t.v": 1}}`): se escribe entera y entre comillas (`"[t.v" = 1`), sin recortarla (AC-08).
  - La clave vacía: se escribe `""`, también como tramo de una tabla de array (`[["".y]]`) (AC-07, AC-08).
  - La raíz que no es un objeto (`null`, por ejemplo): queda fuera, con el resto del comportamiento de la herramienta (§2).
  - Claves con saltos de línea u otros caracteres de control: se escriben con los escapes de TOML, así que no parten la línea de la salida (AC-07).
  - Caracteres que no son ASCII (`ñ`, `😀`): la clave va entre comillas, porque no es «bare», y el carácter se escribe tal cual (AC-07).
  - Claves con un sustituto UTF-16 suelto, en cualquier posición: la conversión termina con un error que nombra la clave, sin salida (AC-11).
  - Claves pensadas para el retroceso catastrófico de una expresión regular: la conversión termina en tiempo acotado, también en una tabla anidada, fuera de FR-03 (AC-09, AC-10).
- **Decisiones pendientes:** ninguna. La persona decidió que las tres claves se conservan y no se rechazan (comentario en VIC-146). Las claves que no son «bare» se escriben como cadena básica de TOML entre comillas, y las «bare» no cambian (decisión de la persona en el PR #12, https://github.com/victor-lg/augmented-dev-tools/pull/12#issuecomment-7589396947). Una clave con un sustituto UTF-16 suelto da un error claro que la nombra (decisión de la persona, https://github.com/victor-lg/augmented-dev-tools/pull/12#issuecomment-7589848175).

## 10. Requisitos no funcionales

- **NFR-01:** En el sentido JSON → TOML, un JSON válido de hasta 1024 caracteres cuya raíz es un objeto se convierte sin error, salvo las claves que TOML no puede representar, que dan el error de FR-03, en menos de 1 segundo en la máquina de la CI, sean cuales sean los nombres de sus claves y su posición, también en las tablas anidadas que FR-03 excluye.

## 12. Supuestos y riesgos

- **Riesgo:** R2. La entrada no es confiable, y la contaminación del prototipo afecta a toda la app (hallazgo de Semgrep `prototype-pollution-loop`). Una clave pensada para el retroceso catastrófico puede colgar la herramienta (denegación de servicio en la propia app).

## 13. Entregas

- VIC-146: conversión fiel de las claves especiales sin alterar objetos compartidos, con el test en rojo antes del arreglo (AC-01, AC-02, AC-03, AC-04, AC-05, AC-06)
- VIC-150: claves con cualquier carácter en JSON → TOML, escritas como claves TOML válidas o con un error claro si TOML no puede representarlas, en tiempo acotado, con el test en rojo antes del arreglo (AC-07, AC-08, AC-09, AC-10, AC-11)
