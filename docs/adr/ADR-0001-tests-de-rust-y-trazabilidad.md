---
id: ADR-0001
titulo: Los tests de Rust que citan AC van en src-tauri/tests/
estado: Propuesto
fecha: 2026-12-08
sustituye: null
sustituido_por: null
referencias: ["VIC-123"]
---

# ADR-0001 — Los tests de Rust que citan AC van en `src-tauri/tests/`

## 1. Contexto

- El check `trazabilidad` de `checks-sdd` exige que cada AC de un PR tenga al menos un test que lo cite como `SPEC-XXX-NNN/AC-NN`. `.github/sdd/checks.py` decide qué fichero es un test por su ruta: una carpeta `tests/`, `test/`, `__tests__/`, `spec/` o `e2e/`, o un nombre como `*.spec.*`, `*.test.*` o `*_test.*` (`es_test()`).
- Los tests de Angular (`*.spec.ts`) encajan con esa regla. Los tests unitarios de Rust no: van en el mismo fichero que el código, dentro de un módulo `#[cfg(test)]`, como hacen los 4 tests de `src-tauri/src/commands/image.rs`. Una cita en ellos no cuenta, y el check `tests` no los lista.
- La lógica de las herramientas nuevas irá en un crate de Rust separado de la interfaz, y sus tests deben ser de su API pública.
- Sin decidir, cualquier AC que dependa de código Rust dejaría `trazabilidad` en rojo, o empujaría a poner tests en sitios que la CI no reconoce.

## 2. Alternativas consideradas

### Opción A: tests de integración en `src-tauri/tests/`

- Ventajas: `checks.py` los reconoce sin cambios (la carpeta `tests/`), y es la forma estándar de Cargo de probar la API pública de un crate. `checks.py` sigue igual que en la plantilla del workflow.
- Inconvenientes: solo ven la API pública. Hoy el crate `dev_core_tools_lib` solo exporta `run()`, así que para probar un comando hay que exponer su lógica.
- Riesgos: hacer público más de lo necesario solo para poder probarlo.

### Opción B: adaptar `es_test()` para que cuente los `.rs` con `#[cfg(test)]`

- Ventajas: los tests unitarios de Rust contarían donde están.
- Inconvenientes: `checks.py` se separaría de la plantilla, y cada actualización habría que fusionarla a mano. Además, una cita fuera del módulo de test, en el código, contaría igual.
- Riesgos: que la trazabilidad se cumpla con un comentario en el código y no con un test.

### Opción C: arreglarlo en la plantilla del workflow

- Ventajas: lo aprovecharían todos los proyectos con Rust.
- Inconvenientes: bloquea la adopción del workflow en este repo hasta que llegue a la plantilla.

## 3. Decisión

Opción A, elegida por la persona en VIC-123.

- Un test de Rust que cita un AC va en `src-tauri/tests/` (o en la carpeta `tests/` del crate de Rust que lo contenga) y prueba la API pública de la librería.
- Los `#[cfg(test)]` siguen permitidos para detalles internos, pero no cuentan para la trazabilidad: no citan AC.
- `.github/sdd/checks.py` se mantiene igual que en la plantilla.

## 4. Consecuencias

- La lógica que prueba un AC tiene que estar en la API pública de un crate de librería. Eso encaja con separar la lógica de las herramientas en su propio crate.
- Los 4 tests de `image.rs` no cambian: no citan AC.
- `AGENTS.md` («Este proyecto») recoge la regla para los agentes.

## 5. Validación

- Un PR que cubre un AC con un test en `src-tauri/tests/` pasa `trazabilidad`.
- La revisión G4 rechaza un AC citado solo en un `#[cfg(test)]`.

## 6. Seguimiento

- Revisar este ADR si la plantilla del workflow pasa a reconocer los tests unitarios de Rust, o si la API pública crece solo para poder probarla.
