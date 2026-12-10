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

Y que, en el sentido JSON → TOML, una clave con cualquier carácter, también los que tienen significado en una expresión regular, se convierta sin error, sin alterar el resto de la salida y sin colgar la herramienta. Hoy una tabla llamada `(` hace fallar la conversión, una llamada `|` cambia los `.` de sus valores por `[`, y una llamada `(a+)+b` puede dejar la conversión colgada (retroceso catastrófico de una expresión regular).

## 2. Alcance y exclusiones

- **Incluye:** el trato que da el conversor a las claves `__proto__`, `constructor` y `prototype` en los dos sentidos (JSON → TOML y TOML → JSON), en las posiciones que enumera FR-01. También que ninguna conversión altere objetos compartidos de la app (FR-02). Y, en el sentido JSON → TOML, que una clave con cualquier carácter se convierta sin error ni cambios en el resto de la salida (FR-03) y en un tiempo acotado (NFR-01).
- **Excluye:**
  - El resto del comportamiento de la herramienta: el soporte de la especificación TOML, el formato de la salida y la interfaz. Se especificará cuando se toque.
  - El soporte incompleto de TOML del parser heredado, que queda como está. Esta spec no exige que el conversor entienda construcciones que hoy no entiende, como las claves entre comillas (`["__proto__"]`) o las claves con punto en una línea `clave = valor`.
  - El fallo de JSON → TOML con tablas de más de un nivel, que afecta a cualquier clave: `{"a": {"b": {"c": 1}}}` sale como `[b]` en lugar de `[a.b]`.
  - Que la salida TOML sea válida cuando una clave lleva caracteres que TOML obliga a entrecomillar (`(`, `[`, un espacio…): hoy la clave se escribe sin comillas ni escapes, y así sigue (formato de la salida). FR-03 solo exige que se convierta sin error y sin alterar el resto.
  - Cómo se escriben las claves con saltos de línea (`\n`, `\r`) en JSON → TOML: la clave partiría la línea de la salida, que es un problema del formato. FR-03 no las cubre; NFR-01 sí.
  - Las claves con cualquier carácter en el sentido TOML → JSON: el parser heredado no construye expresiones regulares con la entrada, y su soporte incompleto queda como está.
  - Otras claves con el nombre de una propiedad heredada (`toString`, `hasOwnProperty`…). FR-01 no dice cómo se convierten. FR-02 sí las cubre: tampoco pueden alterar objetos compartidos.

## 3. Actores

La persona que usa la herramienta y pega un texto JSON o TOML, que puede venir de cualquier sitio (entrada no confiable).

## 4. Requisitos funcionales

- **FR-01:** Cuando la entrada contiene una clave llamada `__proto__`, `constructor` o `prototype` en una de estas posiciones, el conversor la conserva en la salida como una clave propia más, con su valor (escalar, array o tabla), igual que haría con cualquier otro nombre. No la rechaza ni la omite. Las posiciones cubiertas son:
  - **TOML → JSON:** cualquier tramo del nombre de una tabla (`[k]`, `[a.k]`, `[k.b]`) o de una tabla de array (`[[k]]`, `[[a.k]]`, `[[k.b]]`); y la clave, sin puntos ni comillas, de una línea `k = valor`, en la raíz o dentro de una tabla.
  - **JSON → TOML:** una clave del objeto raíz, de un objeto del primer nivel o de un objeto dentro de un array del primer nivel (tabla de array). Se excluye el caso en que esa clave, dentro de un objeto del primer nivel o de un objeto de un array del primer nivel, tiene como valor otro objeto: daría una tabla anidada, que sale del soporte heredado (§2).
- **FR-02:** Convertir cualquier entrada, en cualquiera de los dos sentidos, no añade, cambia ni elimina propiedades de ningún objeto que no haya creado la propia conversión. En particular, no toca `Object.prototype`, `Array.prototype`, `Function.prototype`, ni las funciones globales `Object` y `Function`.
- **FR-03:** En el sentido JSON → TOML, cuando una clave, en una de las posiciones que FR-01 cubre para ese sentido (con su misma exclusión), contiene cualquier carácter salvo los saltos de línea (o ninguno: la clave vacía), en particular `(`, `)`, `[`, `]`, `{`, `}`, `*`, `+`, `?`, `\`, `.`, `|`, `^` o `$`, el conversor termina sin error y da la misma salida que daría con esa clave cambiada por un nombre sin esos caracteres, con la clave original en su lugar: su texto ya decodificado (el que da `JSON.parse`), sin comillas ni escapes. El nombre de una clave no cambia ninguna otra línea de la salida: ni las de las demás claves ni sus valores.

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
- **AC-07 → FR-03:** Dado el sentido JSON → TOML y, una a una, las entradas `{"K": {"v": "a.b"}}` con `K` igual a cada una de las claves `(`, `)`, `[`, `]`, `{`, `}`, `*`, `+`, `?`, `\` (en el JSON, `"\\"`), `.`, `|`, `^`, `$`, `$&`, `$1`, `#`, `=`, `"` (en el JSON, `"\""`), `a b` (con un espacio), la clave vacía (`""`) y `(a+)+b`, cuando se convierte cada una, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, `[K]` y `v = "a.b"`.
- **AC-08 → FR-03:** Dado el sentido JSON → TOML y la entrada `{"(x": 1, "t": {"[t.v": 1}, "[y": [{"v": 1}]}`, cuando se convierte, la conversión termina sin error y las líneas no vacías de la salida son exactamente, en este orden, `(x = 1`, `[t]`, `[t.v = 1`, `[[[y]]` y `v = 1`. Y dada la entrada `{"": {"y": [{"v": 1}]}}` (la clave vacía en la raíz, con una tabla de array dentro), las líneas no vacías de la salida son exactamente, en este orden, `[]`, `[[.y]]` y `v = 1`, las mismas que con la clave `x` (`[x]`, `[[x.y]]` y `v = 1`) con la clave vacía en su lugar.
- **AC-09 → NFR-01:** Dado el sentido JSON → TOML y la entrada `{"(a+)+b": {"[aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!": 1}}` (la clave de dentro es `[`, 40 letras `a` y `!`), cuando se convierte, la conversión termina sin error en menos de 1 segundo y las líneas no vacías de la salida son exactamente, en este orden, `[(a+)+b]` y `[aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa! = 1`.
- **AC-10 → NFR-01:** Dado el sentido JSON → TOML y la entrada `{"a": {"(a+)+b": {"[a.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!": 1}}}` (una tabla anidada, fuera de FR-03; la clave más interna es `[a.`, 40 letras `a` y `!`), cuando se convierte, la conversión termina sin error en menos de 1 segundo. Este AC no dice nada de la salida, que depende del fallo de las tablas de más de un nivel (§2).

## 6. Casos límite, errores y decisiones pendientes

- **Casos límite y errores:**
  - Tablas de array con esas claves en cualquier tramo (`[[__proto__]]`, `[[x.__proto__]]`, `[[__proto__.b]]`): mismo trato que con cualquier otro nombre; no dan error (AC-03, AC-04, AC-06).
  - Valores escalares o arrays en esas claves, en la raíz o dentro de una tabla (`__proto__ = 1`, `[t]` con `__proto__ = [1]`): se conservan con su valor (AC-04, AC-05).
  - Rutas encadenadas (`[constructor.prototype]`, `[x.__proto__]`): cada tramo es una clave propia (AC-01, AC-03).
  - Claves con metacaracteres de expresión regular como nombre de tabla (`(`, `[`, `|`…): se convierten sin error y sin cambiar las líneas de dentro (AC-07).
  - Una clave dentro de una tabla que empieza por `[`, el nombre de esa tabla y un punto (`{"t": {"[t.v": 1}}`): se escribe tal cual, sin recortarla (AC-08).
  - La clave vacía: se convierte como cualquier otra, también con una tabla de array dentro (AC-07, AC-08).
  - La raíz que no es un objeto (`null`, por ejemplo): queda fuera, con el resto del comportamiento de la herramienta (§2).
  - Claves con saltos de línea: su salida queda fuera (§2), pero la conversión termina en tiempo acotado (NFR-01).
  - Claves pensadas para el retroceso catastrófico de una expresión regular: la conversión termina en tiempo acotado, también en una tabla anidada, fuera de FR-03 (AC-09, AC-10).
- **Decisiones pendientes:** ninguna. La persona decidió que las tres claves se conservan y no se rechazan (comentario en VIC-146). Las claves con cualquier carácter se escriben sin comillas, como hoy, porque el formato de la salida queda fuera (§2).

## 10. Requisitos no funcionales

- **NFR-01:** En el sentido JSON → TOML, un JSON válido de hasta 1024 caracteres cuya raíz es un objeto se convierte sin error, en menos de 1 segundo en la máquina de la CI, sean cuales sean los nombres de sus claves y su posición, también en las tablas anidadas que FR-03 excluye.

## 12. Supuestos y riesgos

- **Riesgo:** R2. La entrada no es confiable, y la contaminación del prototipo afecta a toda la app (hallazgo de Semgrep `prototype-pollution-loop`). Una clave pensada para el retroceso catastrófico puede colgar la herramienta (denegación de servicio en la propia app).

## 13. Entregas

- VIC-146: conversión fiel de las claves especiales sin alterar objetos compartidos, con el test en rojo antes del arreglo (AC-01, AC-02, AC-03, AC-04, AC-05, AC-06)
- VIC-150: claves con cualquier carácter en JSON → TOML, sin error y en tiempo acotado, con el test en rojo antes del arreglo (AC-07, AC-08, AC-09, AC-10)
