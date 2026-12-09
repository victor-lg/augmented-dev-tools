---
id: SPEC-JSONTOML-001
titulo: Conversión fiel de claves especiales en json-toml
estado: en-revision
version: 0.4
riesgo: R2
sustituye: null
adr: []
transversales: []
---

# SPEC-JSONTOML-001 — Conversión fiel de claves especiales en json-toml

## 1. Objetivo

Que el conversor JSON / TOML (herramienta `json-toml`) trate las claves `__proto__`, `constructor` y `prototype` como claves normales: las conserva en la salida y no altera ningún objeto compartido de la app. Hoy, un TOML con la tabla `[__proto__]` añade propiedades a `Object.prototype`, lo que afecta a todos los objetos de la app (contaminación del prototipo).

## 2. Alcance y exclusiones

- **Incluye:** el trato que da el conversor a las claves `__proto__`, `constructor` y `prototype` en los dos sentidos (JSON → TOML y TOML → JSON), en las posiciones que enumera FR-01. También que ninguna conversión altere objetos compartidos de la app (FR-02).
- **Excluye:**
  - El resto del comportamiento de la herramienta: el soporte de la especificación TOML, el formato de la salida y la interfaz. Se especificará cuando se toque.
  - El soporte incompleto de TOML del parser heredado, que queda como está. Esta spec no exige que el conversor entienda construcciones que hoy no entiende, como las claves entre comillas (`["__proto__"]`) o las claves con punto en una línea `clave = valor`.
  - El fallo de JSON → TOML con tablas de más de un nivel, que afecta a cualquier clave: `{"a": {"b": {"c": 1}}}` sale como `[b]` en lugar de `[a.b]`.
  - Otras claves con el nombre de una propiedad heredada (`toString`, `hasOwnProperty`…). FR-01 no dice cómo se convierten. FR-02 sí las cubre: tampoco pueden alterar objetos compartidos.

## 3. Actores

La persona que usa la herramienta y pega un texto JSON o TOML, que puede venir de cualquier sitio (entrada no confiable).

## 4. Requisitos funcionales

- **FR-01:** Cuando la entrada contiene una clave llamada `__proto__`, `constructor` o `prototype` en una de estas posiciones, el conversor la conserva en la salida como una clave propia más, con su valor (escalar, array o tabla), igual que haría con cualquier otro nombre. No la rechaza ni la omite. Las posiciones cubiertas son:
  - **TOML → JSON:** cualquier tramo del nombre de una tabla (`[k]`, `[a.k]`, `[k.b]`) o de una tabla de array (`[[k]]`, `[[a.k]]`, `[[k.b]]`); y la clave, sin puntos ni comillas, de una línea `k = valor`, en la raíz o dentro de una tabla.
  - **JSON → TOML:** una clave del objeto raíz, de un objeto del primer nivel o de un objeto dentro de un array del primer nivel (tabla de array). Se excluye el caso en que esa clave, dentro de un objeto del primer nivel o de un objeto de un array del primer nivel, tiene como valor otro objeto: daría una tabla anidada, que sale del soporte heredado (§2).
- **FR-02:** Convertir cualquier entrada, en cualquiera de los dos sentidos, no añade, cambia ni elimina propiedades de ningún objeto que no haya creado la propia conversión. En particular, no toca `Object.prototype`, `Array.prototype`, `Function.prototype`, ni las funciones globales `Object` y `Function`.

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

## 6. Casos límite, errores y decisiones pendientes

- **Casos límite y errores:**
  - Tablas de array con esas claves en cualquier tramo (`[[__proto__]]`, `[[x.__proto__]]`, `[[__proto__.b]]`): mismo trato que con cualquier otro nombre; no dan error (AC-03, AC-04, AC-06).
  - Valores escalares o arrays en esas claves, en la raíz o dentro de una tabla (`__proto__ = 1`, `[t]` con `__proto__ = [1]`): se conservan con su valor (AC-04, AC-05).
  - Rutas encadenadas (`[constructor.prototype]`, `[x.__proto__]`): cada tramo es una clave propia (AC-01, AC-03).
- **Decisiones pendientes:** ninguna. La persona decidió que las tres claves se conservan y no se rechazan (comentario en VIC-146).

## 12. Supuestos y riesgos

- **Riesgo:** R2. La entrada no es confiable, y la contaminación del prototipo afecta a toda la app (hallazgo de Semgrep `prototype-pollution-loop`).

## 13. Entregas

- VIC-146: conversión fiel de las claves especiales sin alterar objetos compartidos, con el test en rojo antes del arreglo (AC-01, AC-02, AC-03, AC-04, AC-05, AC-06)
