---
id: SPEC-JSONTOML-001
titulo: Conversión fiel de claves, tablas anidadas y valores de cadena en json-toml
estado: en-revision
version: 0.6
riesgo: R2
sustituye: null
adr: []
transversales: []
---

# SPEC-JSONTOML-001 — Conversión fiel de claves, tablas anidadas y valores de cadena en json-toml

## 1. Objetivo

Que el conversor JSON / TOML (herramienta `json-toml`) trate las claves `__proto__`, `constructor` y `prototype` como claves normales: las conserva en la salida y no altera ningún objeto compartido de la app. Hoy, un TOML con la tabla `[__proto__]` añade propiedades a `Object.prototype`, lo que afecta a todos los objetos de la app (contaminación del prototipo).

Y que, en el sentido JSON → TOML, una clave con cualquier carácter, también los que tienen significado en una expresión regular, se convierta sin error y sin colgar la herramienta, escrita como una clave TOML válida (entre comillas cuando no es una clave «bare») y sin alterar el resto de la salida; y que una clave que TOML no puede representar (con un sustituto UTF-16 suelto) dé un error claro que la nombre, en lugar de una excepción genérica o de una salida inválida. Hoy una tabla llamada `(` hace fallar la conversión, una llamada `|` cambia los `.` de sus valores por `[`, una llamada `(a+)+b` puede dejar la conversión colgada (retroceso catastrófico de una expresión regular), y las claves que TOML obliga a entrecomillar salen sin comillas, así que la salida no es TOML válido.

Y que, en el sentido JSON → TOML, un objeto a cualquier profundidad salga como una tabla con su ruta completa: hoy `{"a": {"b": {"c": 1}}}` sale como `[b]` en lugar de `[a.b]`, así que la salida no representa la entrada (VIC-151). Y que ningún valor de cadena añada estructura a la salida ni la deje inválida: hoy una cadena dentro de un array solo escapa `\` y `"`, así que `{"a": ["x\n[evil]\nb = 1"]}` sale con una cabecera `[evil]` y una clave `b` que no estaban en el JSON, y una cadena con U+0008, U+000C o U+0001 da una salida que no es TOML válido (VIC-165).

## 2. Alcance y exclusiones

- **Incluye:** el trato que da el conversor a las claves `__proto__`, `constructor` y `prototype` en los dos sentidos (JSON → TOML y TOML → JSON), en las posiciones que enumera FR-01. También que ninguna conversión altere objetos compartidos de la app (FR-02). Y, en el sentido JSON → TOML, que una clave con cualquier carácter se convierta sin error, escrita como clave TOML válida y sin cambios en el resto de la salida, o con un error claro si TOML no puede representarla (FR-03) y en un tiempo acotado (NFR-01). También, en ese sentido, que cada objeto, a cualquier profundidad, salga como una tabla con su ruta completa y en un orden fijado (FR-04), y que cada valor de cadena se escriba como cadena TOML válida o con un error claro si TOML no puede representarlo (FR-05).
- **Excluye:**
  - El resto del comportamiento de la herramienta: el soporte de la especificación TOML, el formato de la salida (salvo cómo se escriben las claves, FR-03; las cabeceras y el orden de las tablas, FR-04; y los valores de cadena, FR-05) y la interfaz. Se especificará cuando se toque.
  - El soporte incompleto de TOML del parser heredado, que queda como está. Esta spec no exige que el conversor entienda construcciones que hoy no entiende, como las claves entre comillas (`["__proto__"]`) o las claves con punto en una línea `clave = valor`. La ida y vuelta JSON → TOML → JSON con la propia herramienta solo se exige con la entrada de AC-15, que usa lo que el parser heredado entiende.
  - En el sentido JSON → TOML, los valores que no son cadenas ni objetos, que siguen como están: los números (un número que `JSON.parse` da como `Infinity`, los enteros por encima de 2^53, que pierden precisión, `1.0`, que sale como `1`, y `-0`, que sale como `0`; VIC-174), `null` (hoy, la cadena `"null"`) y los arrays que mezclan objetos con otros valores o que contienen arrays (hoy, `[]` con un comentario).
  - Las claves con cualquier carácter en el sentido TOML → JSON: el parser heredado no construye expresiones regulares con la entrada, y su soporte incompleto queda como está. En particular, no lee claves entre comillas, así que una salida de JSON → TOML con claves entre comillas no se puede volver a convertir a JSON con esta herramienta.
  - Otras claves con el nombre de una propiedad heredada (`toString`, `hasOwnProperty`…). FR-01 no dice cómo se convierten. FR-02 sí las cubre: tampoco pueden alterar objetos compartidos.

## 3. Actores

La persona que usa la herramienta y pega un texto JSON o TOML, que puede venir de cualquier sitio (entrada no confiable).

## 4. Requisitos funcionales

- **FR-01:** Cuando la entrada contiene una clave llamada `__proto__`, `constructor` o `prototype` en una de estas posiciones, el conversor la conserva en la salida como una clave propia más, con su valor (escalar, array o tabla), igual que haría con cualquier otro nombre. No la rechaza ni la omite. Las posiciones cubiertas son:
  - **TOML → JSON:** cualquier tramo del nombre de una tabla (`[k]`, `[a.k]`, `[k.b]`) o de una tabla de array (`[[k]]`, `[[a.k]]`, `[[k.b]]`); y la clave, sin puntos ni comillas, de una línea `k = valor`, en la raíz o dentro de una tabla.
  - **JSON → TOML:** una clave de cualquier objeto, a cualquier profundidad: el objeto raíz, el valor de otra clave o un elemento de un array de objetos (tabla de array, FR-04). No cubre los objetos de los arrays que el conversor no escribe (los que mezclan objetos con otros valores o contienen arrays, §2): esos arrays siguen como están.
- **FR-02:** Convertir cualquier entrada, en cualquiera de los dos sentidos, no añade, cambia ni elimina propiedades de ningún objeto que no haya creado la propia conversión. En particular, no toca `Object.prototype`, `Array.prototype`, `Function.prototype`, ni las funciones globales `Object` y `Function`.
- **FR-03:** En el sentido JSON → TOML, en cualquier posición (las que FR-01 cubre para ese sentido), el conversor escribe cada clave, con su texto ya decodificado (el que da `JSON.parse`), así:
  - si es una clave «bare» de TOML, es decir, uno o más caracteres de `A-Z`, `a-z`, `0-9`, `_` y `-`, tal cual;
  - si no lo es (también la clave vacía), como cadena básica de TOML: entre comillas dobles, con `"` escrita como `\"`, `\` como `\\` y los caracteres de control (U+0000 a U+001F y U+007F) con los escapes de TOML: `\b`, `\t`, `\n`, `\f` y `\r` para U+0008, U+0009, U+000A, U+000C y U+000D, y `\uXXXX`, con cuatro cifras hexadecimales en mayúscula, para los demás. Los demás caracteres se escriben tal cual.

  En el nombre de una tabla o de una tabla de array con varios tramos, cada tramo se escribe por separado con esta regla, y los tramos se unen con `.`. Con cualquier otra clave, la conversión termina sin error, y el nombre de una clave no cambia ninguna otra parte de la salida: ni las líneas de las demás claves ni los valores.

  Una clave con un sustituto UTF-16 suelto (una unidad de código entre U+D800 y U+DFFF que no forma par con otra), que `JSON.parse` acepta, no se puede representar en TOML, ni tal cual ni con un escape. Cuando la entrada tiene una clave así, en cualquier posición (también dentro de un array que el conversor no escribe, §2), la conversión termina con un error y sin salida TOML. El mensaje del error dice que la clave no se puede representar en TOML y la nombra escrita como cadena JSON, como la escribe `JSON.stringify` (con el sustituto como `\uXXXX`, en minúscula). No es una excepción genérica ni una salida inválida.
- **FR-04:** En el sentido JSON → TOML, cada objeto que es el valor de una clave, a cualquier profundidad, se escribe como una tabla, y cada array no vacío cuyos elementos son todos objetos (un array de objetos), como una tabla de array por elemento. Aquí y en FR-05, un objeto es un objeto JSON (`{…}`): ni un array ni `null`. Así, `{"m": [[{"a": 1}]]}` no es un array de objetos, sino un array que contiene arrays (§2). La cabecera (`[ruta]` o `[[ruta]]`) lleva la ruta completa desde la raíz: en orden, la clave de cada objeto o array de objetos que lo contiene y la suya, cada tramo escrito con la regla de FR-03 y unidos con `.`. Así, `{"a": {"b": {"c": 1}}}` da `[a]` y `[a.b]`, y un objeto en la clave `t` de un elemento de la tabla de array `[[x]]` da `[x.t]`, dentro del contenido de ese elemento. Cada objeto lleva su cabecera aunque no tenga claves que se escriban como `clave = valor` o esté vacío.

  Dentro de la raíz, de cada tabla y de cada elemento de una tabla de array, el contenido va en este orden, sea cual sea el orden de las claves en el JSON: primero las líneas `clave = valor` de sus claves cuyo valor no es un objeto ni un array de objetos, en el orden del JSON; después cada tabla hija con todo su contenido, en el orden del JSON; y después cada array de objetos hijo, elemento a elemento, cada uno con su cabecera y todo su contenido, en el orden del JSON. «El orden del JSON» es el de las propiedades del objeto que da `JSON.parse`: el del texto, salvo las claves que son índices de array de JavaScript (los enteros de `"0"` a `"4294967294"`, escritos sin ceros a la izquierda), que van antes, en orden numérico ascendente.

  Con la entrada de AC-15, que solo usa lo que entiende el parser heredado, la salida se convierte de nuevo con la herramienta en el sentido TOML → JSON y da las mismas claves y valores que la entrada. Con otras entradas no se exige (§2).
- **FR-05:** En el sentido JSON → TOML, cada valor de cadena, sea el valor de una clave o un elemento de un array cuyos elementos no son objetos ni arrays (`null` cuenta aquí como un valor más, no como un objeto: `{"a": ["x", null]}` es un array de esos y se escribe, con `null` como hoy, §2), a cualquier profundidad, se escribe como cadena básica de TOML, siempre entre comillas dobles (también la cadena vacía o una que sería una clave «bare»), con los mismos escapes que FR-03 da a las claves que no son «bare». Ningún valor de cadena añade a la salida líneas, cabeceras ni claves.

  Un valor de cadena con un sustituto UTF-16 suelto, que `JSON.parse` acepta, no se puede representar en TOML. Cuando la entrada tiene uno, en cualquier posición (también dentro de un array que el conversor no escribe, como uno que mezcla objetos con otros valores o contiene arrays, §2), la conversión termina con un error y sin salida TOML. El mensaje dice que el valor no se puede representar en TOML y nombra, escrita como cadena JSON igual que en FR-03, la clave más cercana que lo contiene: la del propio valor o la del array, a cualquier profundidad, en el que está. Si la entrada tiene más de una clave o valor de cadena así, la conversión termina con uno solo de los dos errores, el de FR-03 o el de este requisito, para una de esas claves o valores, sin fijar cuál.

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
- **AC-10 → NFR-01:** Dado el sentido JSON → TOML y la entrada `{"a": {"(a+)+b": {"[a.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!": 1}}}` (una tabla anidada; la clave más interna es `[a.`, 40 letras `a` y `!`), cuando se convierte, la conversión termina sin error en menos de 1 segundo. Este AC no dice nada de la salida, que fijan FR-03 y FR-04.
- **AC-11 → FR-03:** Dado el sentido JSON → TOML y, una a una, las entradas (escritas tal cual en el JSON, con el escape `\u`) `{"a\ud800b": 1}` (en la raíz), `{"[y": [{"\udc00": 1}]}` (en una tabla de array del primer nivel) y `{"t": {"u": {"\ud800x": 1}}}` (en una tabla anidada), cuando se convierte cada una, la herramienta muestra un error y ninguna salida TOML, y el texto del error contiene `TOML` y la clave escrita como cadena JSON: `"a\ud800b"`, `"\udc00"` y `"\ud800x"`, respectivamente.
- **AC-12 → FR-04:** Dado el sentido JSON → TOML y, una a una, estas entradas, cuando se convierte cada una, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, las indicadas:
  - `{"a": {"b": {"c": 1}}}`: `[a]`, `[a.b]` y `c = 1`.
  - `{"a": {"b": {}}}`: `[a]` y `[a.b]`.
  - `{"x": [{"t": {"u": {"c": 1}}}]}`: `[[x]]`, `[x.t]`, `[x.t.u]` y `c = 1`.
  - `{"a": {"b": {"c": [{"v": 1}]}}}`: `[a]`, `[a.b]`, `[[a.b.c]]` y `v = 1`.
  - `{"x": [{"y": [{"z": {"v": 1}}]}]}`: `[[x]]`, `[[x.y]]`, `[x.y.z]` y `v = 1`.
  - `{"a b": {"c.d": {"": {"v": 1}}}}`: `["a b"]`, `["a b"."c.d"]`, `["a b"."c.d".""]` y `v = 1`.
- **AC-13 → FR-04:** Dado el sentido JSON → TOML y, una a una, estas entradas, cuando se convierte cada una, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, las indicadas:
  - `{"a": {"b": {"c": 1}, "d": 2}}` y `{"a": {"d": 2, "b": {"c": 1}}}` (la misma tabla intermedia, con sus claves en los dos órdenes): las dos dan `[a]`, `d = 2`, `[a.b]` y `c = 1`.
  - `{"x": [{"t": {"c": 1}, "d": 2}]}`: `[[x]]`, `d = 2`, `[x.t]` y `c = 1`.
  - `{"r": [{"v": 1}], "t": {"w": [{"z": 2}], "u": {"y": 3}, "k": 4}}`: `[t]`, `k = 4`, `[t.u]`, `y = 3`, `[[t.w]]`, `z = 2`, `[[r]]` y `v = 1`.
  - `{"b": 1, "2": 2, "t": {"10": 1, "1": 2}}` (claves que son índices de array): `2 = 2`, `b = 1`, `[t]`, `1 = 2` y `10 = 1`.
- **AC-14 → FR-01:** Dado el sentido JSON → TOML y la entrada `{"a": {"__proto__": {"constructor": {"prototype": 1}}}}`, cuando se convierte, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, `[a]`, `[a.__proto__]`, `[a.__proto__.constructor]` y `prototype = 1`.
- **AC-15 → FR-04:** Dado el sentido JSON → TOML y la entrada `{"a": {"b": {"c": 1}, "d": 2}, "x": [{"t": {"u": {"v": "s"}}}, {"w": true}]}`, cuando se convierte y la salida se convierte de nuevo con la herramienta en el sentido TOML → JSON, las dos conversiones terminan sin error y la salida JSON, leída con `JSON.parse`, tiene las mismas claves y valores que la entrada, sin importar el orden de las claves.
- **AC-16 → FR-05:** Dado el sentido JSON → TOML y, una a una, estas entradas, cuando se convierte cada una, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, las indicadas. En el JSON y en la salida, `\n`, `\t` y los demás escapes se escriben tal cual: una barra invertida y lo que la sigue.
  - `{"a": ["x\n[evil]\nb = 1"]}`: `a = ["x\n[evil]\nb = 1"]` (una sola línea, sin la cabecera `[evil]` ni la clave `b`).
  - `{"a": "x\n[evil]\nb = 1"}`: `a = "x\n[evil]\nb = 1"`.
  - `{"a": "\b\f\u0001\u007f\t\r"}`: `a = "\b\f\u0001\u007F\t\r"`.
  - `{"a": ["\"", "\\", "", "ñ😀", "a, b", "abc"]}`: `a = ["\"", "\\", "", "ñ😀", "a, b", "abc"]`.
  - `{"t": {"u": {"s": ["]\n[x]"]}}}`: `[t]`, `[t.u]` y `s = ["]\n[x]"]`.
  - `{"x": [{"s": "a\u0000b"}]}`: `[[x]]` y `s = "a\u0000b"`.
- **AC-17 → FR-05:** Dado el sentido JSON → TOML y, una a una, las entradas (escritas tal cual en el JSON, con el escape `\u`) `{"a": "x\ud800"}` (el valor de una clave en la raíz), `{"t": {"u": ["ok", "\udc00"]}}` (en un array, dentro de una tabla anidada), `{"x": [{"k y": "\ud800"}]}` (en una tabla de array), `{"m": [1, ["\udc00"]]}` (en un array que contiene arrays, que el conversor no escribe) y `{"m": [1, {"k": "\ud800"}]}` (en un objeto de un array mixto, que el conversor no escribe), cuando se convierte cada una, la herramienta muestra un error y ninguna salida TOML, y el texto del error contiene `TOML` y la clave escrita como cadena JSON: `"a"`, `"u"`, `"k y"`, `"m"` y `"k"`, respectivamente.
- **AC-18 → FR-03:** Dado el sentido JSON → TOML y la entrada (escrita tal cual en el JSON, con el escape `\u`) `{"m": [1, {"\ud800": 2}]}` (una clave en un objeto de un array mixto, que el conversor no escribe), cuando se convierte, la herramienta muestra un error y ninguna salida TOML, y el texto del error contiene `TOML` y `"\ud800"`.
- **AC-19 → FR-05:** Dado el sentido JSON → TOML y, una a una, las entradas (escritas tal cual en el JSON, con el escape `\u`) `{"a\ud800": "\udc00"}` (la clave y su valor) y `{"a\ud800": 1, "b": "\udc00"}` (una clave y el valor de otra), cuando se convierte cada una, la herramienta muestra un error y ninguna salida TOML, y el texto del error contiene `TOML` y una de las claves escrita como cadena JSON: `"a\ud800"` en la primera; `"a\ud800"` o `"b"` en la segunda.
- **AC-20 → FR-02:** Dadas, una a una, en el sentido JSON → TOML, la entrada de AC-14 y `{"x": [{"__proto__": {"polluted": true}}], "a": {"constructor": {"prototype": {"polluted": true}}}}`, cuando se convierte cada una, la conversión termina sin error, y las propiedades propias (nombre y valor) de `Object.prototype`, `Array.prototype`, `Function.prototype`, `Object` y `Function` son las mismas que antes de convertir. En particular, `({} as any).polluted` y `([] as any).polluted` siguen siendo `undefined`.
- **AC-21 → NFR-01:** Dado el sentido JSON → TOML y la entrada `{"t": {"v": ["(a+)+b", "[aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!\n[x]"], "w": "(a+)+b[aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!"}}` (valores de cadena con 40 letras `a`; `\n` escrito tal cual en el JSON, un salto de línea en la cadena), cuando se convierte, la conversión termina sin error en menos de 1 segundo.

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
  - Claves con un sustituto UTF-16 suelto, en cualquier posición, también dentro de un array que el conversor no escribe: la conversión termina con un error que nombra la clave, sin salida (AC-11, AC-18).
  - Claves pensadas para el retroceso catastrófico de una expresión regular: la conversión termina en tiempo acotado, también en una tabla anidada (AC-09, AC-10).
  - Tablas a cualquier profundidad, también dentro de tablas de array y con tablas de array dentro: cabecera con la ruta completa (AC-12).
  - Una tabla sin líneas `clave = valor` o vacía: lleva su cabecera igualmente (AC-12).
  - Una tabla con líneas, subtablas y tablas de array, en cualquier orden en el JSON: primero las líneas, después las subtablas y al final las tablas de array (AC-13).
  - Las claves especiales en una tabla anidada: se conservan como cualquier otra (AC-14).
  - Valores de cadena con saltos de línea, `[`, `]`, `=`, `,` o comillas: no parten la línea ni añaden cabeceras o claves (AC-16).
  - Valores de cadena con un sustituto UTF-16 suelto, en cualquier posición: error que nombra la clave que los contiene, sin salida (AC-17).
  - Una clave y un valor de cadena con un sustituto suelto en la misma entrada: un solo error, de los dos posibles, sin fijar cuál (AC-19).
  - Claves que son índices enteros (`"2"`): van antes que las demás en su tabla, en orden numérico, porque es el orden que da `JSON.parse` (FR-04).
  - Claves especiales en tablas anidadas o en tablas de array: tampoco alteran objetos compartidos (AC-20).
  - Claves especiales dentro de un array que el conversor no escribe: FR-01 no las cubre; ese array sigue saliendo como `[]` con un comentario (§2).
- **Decisiones pendientes:** ninguna. La persona decidió que las tres claves se conservan y no se rechazan (comentario en VIC-146). Las claves que no son «bare» se escriben como cadena básica de TOML entre comillas, y las «bare» no cambian (decisión de la persona en el PR #12, https://github.com/victor-lg/augmented-dev-tools/pull/12#issuecomment-7589396947). Una clave con un sustituto UTF-16 suelto da un error claro que la nombra (decisión de la persona, https://github.com/victor-lg/augmented-dev-tools/pull/12#issuecomment-7589848175). En la versión 0.6, decisiones de la persona al redactarla (https://github.com/victor-lg/augmented-dev-tools/pull/18#issuecomment-7652539887): cada tabla intermedia conserva su cabecera, y las líneas de una tabla van antes que sus subtablas sea cual sea el orden del JSON; la ida y vuelta se exige solo con lo que entiende el parser heredado; un valor de cadena con un sustituto suelto da un error que nombra la clave que lo contiene; y los números quedan fuera, en VIC-174.

## 10. Requisitos no funcionales

- **NFR-01:** En el sentido JSON → TOML, un JSON válido de hasta 1024 caracteres cuya raíz es un objeto se convierte sin error, salvo las claves y los valores de cadena que TOML no puede representar, que dan el error de FR-03 o de FR-05, en menos de 1 segundo en la máquina de la CI, sean cuales sean los nombres de sus claves, sus valores de cadena y su posición, también en las tablas anidadas.

## 12. Supuestos y riesgos

- **Riesgo:** R2. La entrada no es confiable, y la contaminación del prototipo afecta a toda la app (hallazgo de Semgrep `prototype-pollution-loop`). Una clave pensada para el retroceso catastrófico puede colgar la herramienta (denegación de servicio en la propia app). Un valor de cadena puede meter cabeceras y claves en la salida TOML que la persona copia a otro sitio (inyección de estructura).

## 13. Entregas

- VIC-146: conversión fiel de las claves especiales sin alterar objetos compartidos, con el test en rojo antes del arreglo (AC-01, AC-02, AC-03, AC-04, AC-05, AC-06)
- VIC-150: claves con cualquier carácter en JSON → TOML, escritas como claves TOML válidas o con un error claro si TOML no puede representarlas, en tiempo acotado, con el test en rojo antes del arreglo (AC-07, AC-08, AC-09, AC-10, AC-11)
- VIC-151: en JSON → TOML, tablas a cualquier profundidad con su ruta completa y en orden fijo, con el test en rojo antes del arreglo (AC-12, AC-13, AC-14, AC-15, AC-20; AC-20 puede cumplirse ya antes del arreglo). Sustituye los tests de caracterización de `json-toml.component.spec.ts` que fijan la salida heredada de las tablas de más de un nivel (`[a]`, `[b]`), que FR-04 contradice
- VIC-165: en JSON → TOML, valores de cadena escritos como cadena TOML válida, sin inyectar estructura, o con un error claro si TOML no puede representarlos, con el test en rojo antes del arreglo (AC-16, AC-17, AC-18, AC-19, AC-21; AC-18, AC-19 y AC-21 ya se cumplen hoy y sus tests no estarán en rojo)
