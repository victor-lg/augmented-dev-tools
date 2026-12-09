---
id: SPEC-JSONTOML-001
titulo: Conversión fiel de claves especiales en json-toml
estado: en-revision
version: 0.1
riesgo: R2
sustituye: null
adr: []
transversales: []
---

# SPEC-JSONTOML-001 — Conversión fiel de claves especiales en json-toml

## 1. Objetivo

Que el conversor JSON / TOML (herramienta `json-toml`) trate las claves `__proto__`, `constructor` y `prototype` como claves normales: las conserva en la salida y no altera el prototipo de ningún objeto de la app. Hoy, un TOML con la tabla `[__proto__]` añade propiedades a `Object.prototype`, lo que afecta a todos los objetos de la app (contaminación del prototipo).

## 2. Alcance y exclusiones

- **Incluye:** cómo trata el conversor, en los dos sentidos (JSON → TOML y TOML → JSON), las claves cuyo nombre coincide con una propiedad heredada de los objetos de JavaScript: `__proto__`, `constructor`, `prototype` y, por la misma regla, nombres como `toString` o `hasOwnProperty` (ver §12).
- **Excluye:** el resto del comportamiento de la herramienta (el soporte de la especificación TOML, el formato de la salida, la interfaz). Se especificará cuando se toque. En concreto, el soporte incompleto de TOML del parser heredado queda como está: esta spec no exige que el conversor entienda construcciones que hoy no entiende, como las claves con punto en una línea `clave = valor`. Tampoco cubre el fallo de JSON → TOML con tablas de más de un nivel (`{"a": {"b": {"c": 1}}}` sale como `[b]` en lugar de `[a.b]`), que afecta a cualquier clave.

## 3. Actores

La persona que usa la herramienta y pega un texto JSON o TOML, que puede venir de cualquier sitio (entrada no confiable).

## 4. Requisitos funcionales

- **FR-01:** Cuando la entrada contiene una clave llamada `__proto__`, `constructor` o `prototype` (o con el nombre de otra propiedad heredada de los objetos), en una posición que el conversor ya admite para claves, el conversor la conserva en la salida como una clave propia más, con su valor, igual que haría con cualquier otro nombre. No la rechaza ni la omite.
- **FR-02:** Convertir cualquier entrada, en cualquiera de los dos sentidos, no añade, cambia ni elimina propiedades de `Object.prototype` ni de `Array.prototype`.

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

  cuando se convierte, la salida JSON contiene las claves propias `__proto__` (con `polluted: true`), `constructor` (con `prototype.polluted: true`) y `a` (con `prototype: 1`).
- **AC-02 → FR-01:** Dado el sentido JSON → TOML y la entrada `{"__proto__": {"polluted": true}, "constructor": {"polluted": true}, "prototype": 1}`, cuando se convierte, la salida TOML contiene la línea `prototype = 1`, la tabla `[__proto__]` con `polluted = true` y la tabla `[constructor]` con `polluted = true`.
- **AC-03 → FR-02:** Dadas las entradas de AC-01 y AC-02, y además un TOML con la tabla de array `[[__proto__]]`, cuando se convierten, `({} as any).polluted` y `([] as any).polluted` siguen siendo `undefined`, y las propiedades propias de `Object.prototype` y `Array.prototype` son las mismas que antes de convertir.

## 6. Casos límite, errores y decisiones pendientes

- **Casos límite y errores:**
  - Tablas de array con esas claves (`[[__proto__]]`): mismo trato que una tabla normal; no deben dar error ni contaminar.
  - Clave con valor escalar (`__proto__ = 1` en TOML, `{"__proto__": 1}` en JSON): se conserva como clave propia con su valor.
  - Rutas encadenadas (`[constructor.prototype]`): cada tramo es una clave propia; ninguno llega a un objeto compartido de la app.
  - Cambiar de sentido con el botón de la herramienta reutiliza la salida como entrada: las mismas reglas aplican a esa nueva conversión.
- **Decisiones pendientes:** ninguna crítica.

## 12. Supuestos y riesgos

- **Supuesto (inferido, a confirmar al aprobar):** la persona decidió que `__proto__`, `constructor` y `prototype` se conservan porque «la conversión tiene que ser fiel a la entrada». Se aplica la misma regla a cualquier otra clave con el nombre de una propiedad heredada (`toString`, `hasOwnProperty`…), que hoy tampoco se convierte bien. Si la persona prefiere limitarlo a las tres claves, se quita la frase entre paréntesis de FR-01.
- **Riesgo:** R2 porque la entrada es no confiable y la contaminación del prototipo afecta a toda la app (hallazgo de Semgrep `prototype-pollution-loop`).

## 13. Entregas

- VIC-146: conversión fiel de las claves especiales sin contaminar el prototipo, con el test en rojo antes del arreglo (AC-01, AC-02, AC-03)
