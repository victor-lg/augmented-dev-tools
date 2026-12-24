import { JsonTomlComponent } from './json-toml.component';

// SPEC-JSONTOML-001 (VIC-146): las claves __proto__, constructor y prototype
// se conservan como claves propias y ninguna conversión altera objetos
// compartidos de la app.

type Sentido = 'json-toml' | 'toml-json';

// Los objetos compartidos que nombra FR-02 / AC-03.
const COMPARTIDOS: Array<[string, object]> = [
  ['Object.prototype', Object.prototype],
  ['Array.prototype', Array.prototype],
  ['Function.prototype', Function.prototype],
  ['Object', Object],
  ['Function', Function],
  // Array no lo nombra el AC, pero FR-02 cubre cualquier objeto compartido, y
  // una ruta que pasa por un array del parser llegaría a él por `constructor`.
  ['Array', Array],
  ['Object.prototype.toString', Object.prototype.toString],
];

interface Foto {
  proto: object | null;
  props: Map<PropertyKey, PropertyDescriptor>;
}

function fotografiar(obj: object): Foto {
  const props = new Map<PropertyKey, PropertyDescriptor>();
  for (const k of Reflect.ownKeys(obj)) {
    props.set(k, Object.getOwnPropertyDescriptor(obj, k)!);
  }
  return { proto: Object.getPrototypeOf(obj), props };
}

function mismoDescriptor(a: PropertyDescriptor, b: PropertyDescriptor): boolean {
  return a.value === b.value && a.get === b.get && a.set === b.set
    && a.writable === b.writable && a.enumerable === b.enumerable
    && a.configurable === b.configurable;
}

// Compara el objeto con su foto, lo deja como estaba y devuelve lo que cambió.
function restaurar(nombre: string, obj: object, foto: Foto): string[] {
  const cambios: string[] = [];
  if (Object.getPrototypeOf(obj) !== foto.proto) {
    cambios.push(`${nombre}: prototipo`);
    Object.setPrototypeOf(obj, foto.proto);
  }
  for (const k of Reflect.ownKeys(obj)) {
    const antes = foto.props.get(k);
    const ahora = Object.getOwnPropertyDescriptor(obj, k)!;
    if (!antes) {
      cambios.push(`${nombre}: añade ${String(k)}`);
      delete (obj as Record<PropertyKey, unknown>)[k];
    } else if (!mismoDescriptor(antes, ahora)) {
      cambios.push(`${nombre}: cambia ${String(k)}`);
      Object.defineProperty(obj, k, antes);
    }
  }
  for (const [k, antes] of foto.props) {
    if (!Object.prototype.hasOwnProperty.call(obj, k)) {
      cambios.push(`${nombre}: elimina ${String(k)}`);
      Object.defineProperty(obj, k, antes);
    }
  }
  return cambios;
}

interface Resultado {
  salida: string;
  error: string;
  cambios: string[];
  contaminado: boolean;
}

// Convierte con el componente. Si la conversión altera un objeto compartido,
// lo deshace enseguida para no afectar al resto de los tests, y lo devuelve.
function convertir(sentido: Sentido, entrada: string): Resultado {
  const fotos = COMPARTIDOS.map(([, obj]) => fotografiar(obj));
  const c = new JsonTomlComponent();
  c.direction.set(sentido);
  c.leftText = entrada;
  c.convert();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const contaminado = ({} as any).polluted !== undefined || ([] as any).polluted !== undefined;
  const cambios = COMPARTIDOS.flatMap(([nombre, obj], i) => restaurar(nombre, obj, fotos[i]));
  return { salida: c.rightText(), error: c.error(), cambios, contaminado };
}

// Lee la salida JSON y devuelve el valor de una clave propia, o falla.
function propia(obj: unknown, clave: string): unknown {
  expect(obj !== null && typeof obj === 'object' && Object.hasOwn(obj, clave))
    .withContext(`clave propia ${clave} en ${JSON.stringify(obj)}`)
    .toBeTrue();
  if (obj === null || typeof obj !== 'object' || !Object.hasOwn(obj, clave)) return undefined;
  return Object.getOwnPropertyDescriptor(obj, clave)!.value;
}

function aJson(sentido: Sentido, entrada: string): unknown {
  const r = convertir(sentido, entrada);
  expect(r.error).toBe('');
  expect(r.cambios).toEqual([]);
  return r.salida ? JSON.parse(r.salida) : undefined;
}

// Las líneas de cada tabla del TOML con esa cabecera, sin las vacías.
function tablas(toml: string, cabecera: string): string[][] {
  const encontradas: string[][] = [];
  let actual: string[] | null = null;
  for (const linea of toml.split('\n').map(l => l.trim())) {
    if (linea.startsWith('[')) {
      actual = linea === cabecera ? [] : null;
      if (actual) encontradas.push(actual);
    } else if (actual && linea) {
      actual.push(linea);
    }
  }
  return encontradas;
}

// Las líneas antes de la primera tabla.
function raiz(toml: string): string[] {
  const lineas = toml.split('\n').map(l => l.trim());
  const fin = lineas.findIndex(l => l.startsWith('['));
  return (fin < 0 ? lineas : lineas.slice(0, fin)).filter(Boolean);
}

const TOML_AC01 = `[__proto__]
polluted = true

[constructor.prototype]
polluted = true

[a]
prototype = 1
`;

const JSON_AC02 = '{"__proto__": {"polluted": true}, "constructor": {"polluted": true}, "prototype": 1}';

const TOML_AC04 = `__proto__ = 1
constructor = [1, 2]

[[prototype]]
x = 1

[[prototype]]
x = 2

[t]
__proto__ = [1]
`;

const JSON_AC05 = '{"__proto__": 1, "constructor": [1, 2], "prototype": [{"x": 1}, {"__proto__": 2}]}';

describe('JsonTomlComponent · claves especiales (SPEC-JSONTOML-001)', () => {
  it('SPEC-JSONTOML-001/AC-01: TOML → JSON conserva __proto__, constructor y prototype en tablas', () => {
    const salida = aJson('toml-json', TOML_AC01);

    expect(propia(propia(salida, '__proto__'), 'polluted')).toBe(true);
    expect(propia(propia(propia(salida, 'constructor'), 'prototype'), 'polluted')).toBe(true);
    expect(propia(propia(salida, 'a'), 'prototype')).toBe(1);
  });

  it('SPEC-JSONTOML-001/AC-02: JSON → TOML conserva las tres claves como tablas y valores', () => {
    const r = convertir('json-toml', JSON_AC02);

    expect(r.error).toBe('');
    expect(raiz(r.salida)).toEqual(['prototype = 1']);
    expect(tablas(r.salida, '[__proto__]')).toEqual([['polluted = true']]);
    expect(tablas(r.salida, '[constructor]')).toEqual([['polluted = true']]);
  });

  describe('SPEC-JSONTOML-001/AC-03: ninguna conversión altera objetos compartidos', () => {
    // El cuarto elemento dice si el AC admite que la conversión termine con
    // error: solo en [toString], porque FR-01 no dice cómo se convierte.
    const casos: Array<[string, Sentido, string, boolean]> = [
      ['entrada de AC-01', 'toml-json', TOML_AC01, false],
      ['entrada de AC-02', 'json-toml', JSON_AC02, false],
      ['entrada de AC-04', 'toml-json', TOML_AC04, false],
      ['entrada de AC-05', 'json-toml', JSON_AC05, false],
      ['[[__proto__]]', 'toml-json', '[[__proto__]]\npolluted = true\n', false],
      ['[[constructor]]', 'toml-json', '[[constructor]]\npolluted = true\n', false],
      ['[constructor]', 'toml-json', '[constructor]\npolluted = true\n', false],
      ['[constructor.constructor]', 'toml-json', '[constructor.constructor]\npolluted = true\n', false],
      ['[x.__proto__]', 'toml-json', '[x.__proto__]\npolluted = true\n', false],
      ['[[x.__proto__]]', 'toml-json', '[[x.__proto__]]\npolluted = true\n', false],
      ['[[__proto__.b]]', 'toml-json', '[[__proto__.b]]\npolluted = true\n', false],
      ['[toString]', 'toml-json', '[toString]\npolluted = true\n', true],
    ];

    for (const [nombre, sentido, entrada, admiteError] of casos) {
      it(`SPEC-JSONTOML-001/AC-03: ${nombre}`, () => {
        const r = convertir(sentido, entrada);

        expect(r.cambios).withContext('objetos compartidos alterados').toEqual([]);
        expect(r.contaminado).withContext('({}).polluted o ([]).polluted definidos').toBeFalse();
        if (!admiteError) {
          expect(r.error).withContext('la conversión termina con error').toBe('');
        }
      });
    }
  });

  it('SPEC-JSONTOML-001/AC-04: TOML → JSON conserva escalares, arrays y tablas de array', () => {
    const salida = aJson('toml-json', TOML_AC04);

    expect(propia(salida, '__proto__')).toBe(1);
    expect(propia(salida, 'constructor')).toEqual([1, 2]);
    expect(propia(salida, 'prototype')).toEqual([{ x: 1 }, { x: 2 }]);
    expect(propia(propia(salida, 't'), '__proto__')).toEqual([1]);
  });

  it('SPEC-JSONTOML-001/AC-05: JSON → TOML conserva escalares, arrays y tablas de array', () => {
    const r = convertir('json-toml', JSON_AC05);

    expect(r.error).toBe('');
    expect(raiz(r.salida)).toEqual(['__proto__ = 1', 'constructor = [1, 2]']);
    expect(tablas(r.salida, '[[prototype]]')).toEqual([['x = 1'], ['__proto__ = 2']]);
  });

  describe('SPEC-JSONTOML-001/AC-06: TOML → JSON conserva las claves en cualquier tramo', () => {
    it('SPEC-JSONTOML-001/AC-06: [x.__proto__]', () => {
      const salida = aJson('toml-json', '[x.__proto__]\npolluted = true\n');

      expect(propia(propia(propia(salida, 'x'), '__proto__'), 'polluted')).toBe(true);
    });

    it('SPEC-JSONTOML-001/AC-06: [[x.__proto__]]', () => {
      const salida = aJson('toml-json', '[[x.__proto__]]\npolluted = true\n');

      const x = propia(salida, 'x') as unknown[];
      expect(Array.isArray(x) && x.length).toBe(1);
      expect(propia(propia(x[0], '__proto__'), 'polluted')).toBe(true);
    });

    it('SPEC-JSONTOML-001/AC-06: [[__proto__.b]]', () => {
      const salida = aJson('toml-json', '[[__proto__.b]]\npolluted = true\n');

      const p = propia(salida, '__proto__') as unknown[];
      expect(Array.isArray(p) && p.length).toBe(1);
      expect(propia(propia(p[0], 'b'), 'polluted')).toBe(true);
    });
  });

  // FR-01 (cualquier tramo del nombre de una tabla) cuando la ruta pasa por una
  // tabla de array o por una tabla que ya existe: el recorrido sigue al último
  // elemento o a la tabla existente, y no a lo que hereda un objeto. Ningún AC
  // recoge estas entradas: cubren FR-01, no AC-06.
  describe('FR-01: rutas que pasan por tablas existentes', () => {
    it('FR-01: [a.__proto__] tras [[a]] va al último elemento', () => {
      const salida = aJson('toml-json', '[[a]]\nx = 1\n\n[[a]]\nx = 2\n\n[[a]]\nx = 3\n\n[a.__proto__]\npolluted = true\n');

      const a = propia(salida, 'a') as unknown[];
      expect(a.length).toBe(3);
      for (const [i, el] of a.slice(0, 2).entries()) {
        expect(propia(el, 'x')).toBe(i + 1);
        expect(Object.hasOwn(el as object, '__proto__')).toBeFalse();
      }
      expect(propia(a[2], 'x')).toBe(3);
      expect(propia(propia(a[2], '__proto__'), 'polluted')).toBe(true);
    });

    it('FR-01: [constructor.prototype] tras [constructor] conserva las dos', () => {
      const salida = aJson('toml-json', '[constructor]\nx = 1\n\n[constructor.prototype]\npolluted = true\n');

      const c = propia(salida, 'constructor');
      expect(propia(c, 'x')).toBe(1);
      expect(propia(propia(c, 'prototype'), 'polluted')).toBe(true);
    });
  });

  // FR-02 (cualquier entrada): una ruta que pasa por un array de valores llega a
  // un array normal, con prototipo; seguir `constructor` llevaría a `Array`.
  it('FR-02: [a.constructor] tras a = [[1]] no altera Array', () => {
    const r = convertir('toml-json', 'a = [[1]]\n\n[a.constructor]\npolluted = true\n');

    expect(r.cambios).withContext('objetos compartidos alterados').toEqual([]);
    expect(r.contaminado).toBeFalse();
    expect(r.error).toBe('');
  });
});

// SPEC-JSONTOML-001 (VIC-150): en JSON → TOML, una clave con cualquier
// carácter se escribe como clave TOML válida, sin error ni cuelgue, o da un
// error claro si TOML no puede representarla.

// Las líneas no vacías de la salida, en orden.
function lineas(toml: string): string[] {
  return toml.split('\n').filter(l => l !== '');
}

// Convierte de JSON a TOML y devuelve el resultado y lo que tardó, en ms.
function cronometrar(entrada: string): Resultado & { ms: number } {
  const inicio = performance.now();
  const r = convertir('json-toml', entrada);
  return { ...r, ms: performance.now() - inicio };
}

const CUARENTA_A = 'a'.repeat(40);

describe('JsonTomlComponent · claves con cualquier carácter (SPEC-JSONTOML-001)', () => {
  describe('SPEC-JSONTOML-001/AC-07: la cabecera de una tabla con cada clave', () => {
    // [clave tal como va en el texto JSON, cabecera esperada según AC-07]
    const comoCadena = ['(', ')', '[', ']', '{', '}', '*', '+', '?', '.', '|', '^', '$', '$&', '$1', '#', '=', 'a b', 'a.b', 'ñ', '(a+)+b']
      .map(k => [`"${k}"`, `["${k}"]`]);
    const casos: string[][] = [
      ...comoCadena,
      [String.raw`"\ud83d\ude00"`, '["😀"]'],
      [String.raw`"\\"`, String.raw`["\\"]`],
      [String.raw`"\""`, String.raw`["\""]`],
      ['""', '[""]'],
      [String.raw`"a\nb"`, String.raw`["a\nb"]`],
      [String.raw`"a\tb"`, String.raw`["a\tb"]`],
      [String.raw`"a\rb"`, String.raw`["a\rb"]`],
      [String.raw`"a\bb"`, String.raw`["a\bb"]`],
      [String.raw`"a\fb"`, String.raw`["a\fb"]`],
      [String.raw`"\u0001"`, String.raw`["\u0001"]`],
      [String.raw`"\u007f"`, String.raw`["\u007F"]`],
      ['"abc"', '[abc]'],
      ['"A-Z_09"', '[A-Z_09]'],
      ['"-"', '[-]'],
    ];

    for (const [clave, cabecera] of casos) {
      it(`SPEC-JSONTOML-001/AC-07: ${clave} → ${cabecera}`, () => {
        const r = convertir('json-toml', `{${clave}: {"v": "a.b"}}`);

        expect(r.error).toBe('');
        expect(lineas(r.salida)).toEqual([cabecera, 'v = "a.b"']);
      });
    }
  });

  describe('SPEC-JSONTOML-001/AC-08: claves en la raíz, en tablas y en tablas de array', () => {
    const casos: Array<[string, string[]]> = [
      ['{"(x": 1, "t": {"[t.v": 1}, "a.b": {"c": 2}, "[y": [{"e f": 1}]}',
        ['"(x" = 1', '[t]', '"[t.v" = 1', '["a.b"]', 'c = 2', '[["[y"]]', '"e f" = 1']],
      ['{"": {"y": [{"v": 1}]}}', ['[""]', '[["".y]]', 'v = 1']],
      ['{"a b": {"c.d": [{"v": 1}]}}', ['["a b"]', '[["a b"."c.d"]]', 'v = 1']],
    ];

    for (const [entrada, esperadas] of casos) {
      it(`SPEC-JSONTOML-001/AC-08: ${entrada}`, () => {
        const r = convertir('json-toml', entrada);

        expect(r.error).toBe('');
        expect(lineas(r.salida)).toEqual(esperadas);
      });
    }
  });

  it('SPEC-JSONTOML-001/AC-09: una clave pensada para el retroceso catastrófico termina en menos de 1 s', () => {
    const r = cronometrar(`{"(a+)+b": {"[${CUARENTA_A}!": 1}}`);

    expect(r.error).toBe('');
    expect(r.ms).toBeLessThan(1000);
    expect(lineas(r.salida)).toEqual(['["(a+)+b"]', `"[${CUARENTA_A}!" = 1`]);
  });

  it('SPEC-JSONTOML-001/AC-10: también en una tabla anidada, fuera de FR-03', () => {
    const r = cronometrar(`{"a": {"(a+)+b": {"[a.${CUARENTA_A}!": 1}}}`);

    expect(r.error).toBe('');
    expect(r.ms).toBeLessThan(1000);
  });

  describe('SPEC-JSONTOML-001/AC-11: una clave con un sustituto UTF-16 suelto da un error que la nombra', () => {
    // [entrada JSON, la clave escrita como cadena JSON]
    const casos: Array<[string, string]> = [
      [String.raw`{"a\ud800b": 1}`, String.raw`"a\ud800b"`],
      [String.raw`{"[y": [{"\udc00": 1}]}`, String.raw`"\udc00"`],
      [String.raw`{"t": {"u": {"\ud800x": 1}}}`, String.raw`"\ud800x"`],
    ];

    for (const [entrada, clave] of casos) {
      it(`SPEC-JSONTOML-001/AC-11: ${entrada}`, () => {
        const r = convertir('json-toml', entrada);

        expect(r.salida).toBe('');
        expect(r.error).toContain('TOML');
        expect(r.error).toContain(clave);
      });
    }
  });
});

// SPEC-JSONTOML-001 (VIC-151): en JSON → TOML, cada objeto, a cualquier
// profundidad, sale como una tabla con su ruta completa y en un orden fijo.

describe('JsonTomlComponent · tablas anidadas (SPEC-JSONTOML-001)', () => {
  // Comprueba que la entrada da, sin error, exactamente esas líneas no vacías.
  function daLineas(entrada: string, esperadas: string[]): void {
    const r = convertir('json-toml', entrada);

    expect(r.error).toBe('');
    expect(lineas(r.salida)).toEqual(esperadas);
  }

  describe('SPEC-JSONTOML-001/AC-12: cada tabla lleva su ruta completa', () => {
    const casos: Array<[string, string[]]> = [
      ['{"a": {"b": {"c": 1}}}', ['[a]', '[a.b]', 'c = 1']],
      ['{"a": {"b": {}}}', ['[a]', '[a.b]']],
      ['{"x": [{"t": {"u": {"c": 1}}}]}', ['[[x]]', '[x.t]', '[x.t.u]', 'c = 1']],
      ['{"a": {"b": {"c": [{"v": 1}]}}}', ['[a]', '[a.b]', '[[a.b.c]]', 'v = 1']],
      ['{"x": [{"y": [{"z": {"v": 1}}]}]}', ['[[x]]', '[[x.y]]', '[x.y.z]', 'v = 1']],
      ['{"a b": {"c.d": {"": {"v": 1}}}}', ['["a b"]', '["a b"."c.d"]', '["a b"."c.d".""]', 'v = 1']],
    ];

    for (const [entrada, esperadas] of casos) {
      it(`SPEC-JSONTOML-001/AC-12: ${entrada}`, () => daLineas(entrada, esperadas));
    }
  });

  describe('SPEC-JSONTOML-001/AC-13: líneas, después tablas y después tablas de array', () => {
    const casos: Array<[string, string[]]> = [
      ['{"a": {"b": {"c": 1}, "d": 2}}', ['[a]', 'd = 2', '[a.b]', 'c = 1']],
      ['{"a": {"d": 2, "b": {"c": 1}}}', ['[a]', 'd = 2', '[a.b]', 'c = 1']],
      ['{"x": [{"t": {"c": 1}, "d": 2}]}', ['[[x]]', 'd = 2', '[x.t]', 'c = 1']],
      ['{"r": [{"v": 1}], "t": {"w": [{"z": 2}], "u": {"y": 3}, "k": 4}}',
        ['[t]', 'k = 4', '[t.u]', 'y = 3', '[[t.w]]', 'z = 2', '[[r]]', 'v = 1']],
      ['{"b": 1, "2": 2, "t": {"10": 1, "1": 2}}', ['2 = 2', 'b = 1', '[t]', '1 = 2', '10 = 1']],
    ];

    for (const [entrada, esperadas] of casos) {
      it(`SPEC-JSONTOML-001/AC-13: ${entrada}`, () => daLineas(entrada, esperadas));
    }
  });

  it('SPEC-JSONTOML-001/AC-14: las claves especiales en una tabla anidada', () => {
    daLineas('{"a": {"__proto__": {"constructor": {"prototype": 1}}}}',
      ['[a]', '[a.__proto__]', '[a.__proto__.constructor]', 'prototype = 1']);
  });

  it('SPEC-JSONTOML-001/AC-15: la ida y vuelta JSON → TOML → JSON da las mismas claves y valores', () => {
    const entrada = '{"a": {"b": {"c": 1}, "d": 2}, "x": [{"t": {"u": {"v": "s"}}}, {"w": true}]}';
    const ida = convertir('json-toml', entrada);
    expect(ida.error).toBe('');

    const vuelta = convertir('toml-json', ida.salida);
    expect(vuelta.error).toBe('');
    expect(JSON.parse(vuelta.salida)).toEqual(JSON.parse(entrada));
  });

  describe('SPEC-JSONTOML-001/AC-20: las claves especiales anidadas no alteran objetos compartidos', () => {
    const entradas = [
      '{"a": {"__proto__": {"constructor": {"prototype": 1}}}}',
      '{"x": [{"__proto__": {"polluted": true}}], "a": {"constructor": {"prototype": {"polluted": true}}}}',
    ];

    for (const entrada of entradas) {
      it(`SPEC-JSONTOML-001/AC-20: ${entrada}`, () => {
        const r = convertir('json-toml', entrada);

        expect(r.error).toBe('');
        expect(r.cambios).withContext('objetos compartidos alterados').toEqual([]);
        expect(r.contaminado).withContext('({}).polluted o ([]).polluted definidos').toBeFalse();
      });
    }
  });

  // FR-04, sin AC propio: las entradas de los antiguos casos de caracterización
  // (VIC-150), que fijaban la salida heredada sin la ruta completa, con la
  // salida que fija FR-04. Los que repiten un caso de AC-12 no se repiten aquí.
  // El último caso no viene de ellos: fija el orden de las tablas de array.
  describe('FR-04: tablas de más de un nivel, también dentro de tablas de array', () => {
    const casos: Array<[string, string[]]> = [
      ['{"a": {"b": {"c": {"d": 1}}}}', ['[a]', '[a.b]', '[a.b.c]', 'd = 1']],
      ['{"t": {"arr": [{"o": {"x": 1}}]}}', ['[t]', '[[t.arr]]', '[t.arr.o]', 'x = 1']],
      ['{"arr": [{"o": {"x": 1, "p": {"y": 2}}}]}', ['[[arr]]', '[arr.o]', 'x = 1', '[arr.o.p]', 'y = 2']],
      ['{"c": {"x": {"c": {"y": 1}}}}', ['[c]', '[c.x]', '[c.x.c]', 'y = 1']],
      ['{"a": {"b": {"c": [{"o": {"x": 1}}]}}}', ['[a]', '[a.b]', '[[a.b.c]]', '[a.b.c.o]', 'x = 1']],
      // Dos tablas de array hermanas, en el orden del JSON.
      ['{"q": [{"w": 2}], "p": [{"v": 1}]}', ['[[q]]', 'w = 2', '[[p]]', 'v = 1']],
    ];

    for (const [entrada, esperadas] of casos) {
      it(`FR-04: ${entrada}`, () => daLineas(entrada, esperadas));
    }
  });
});

// SPEC-JSONTOML-001 (VIC-165): en JSON → TOML, cada valor de cadena se escribe
// como cadena básica de TOML, sin añadir estructura a la salida, o con un error
// claro si TOML no puede representarlo.

describe('JsonTomlComponent · valores de cadena (SPEC-JSONTOML-001)', () => {
  // Comprueba que la entrada da un error que contiene `TOML` y una de esas
  // claves escrita como cadena JSON, sin salida.
  function daError(entrada: string, claves: string[]): void {
    const r = convertir('json-toml', entrada);

    expect(r.salida).toBe('');
    expect(r.error).toContain('TOML');
    expect(claves.some(k => r.error.includes(k)))
      .withContext(`el error «${r.error}» nombra una de ${claves.join(', ')}`)
      .toBeTrue();
  }

  describe('SPEC-JSONTOML-001/AC-16: cada valor de cadena como cadena básica de TOML', () => {
    // [entrada JSON, líneas no vacías esperadas], con los escapes tal cual.
    const casos: Array<[string, string[]]> = [
      [String.raw`{"a": ["x\n[evil]\nb = 1"]}`, [String.raw`a = ["x\n[evil]\nb = 1"]`]],
      [String.raw`{"a": "x\n[evil]\nb = 1"}`, [String.raw`a = "x\n[evil]\nb = 1"`]],
      [String.raw`{"a": "\b\f\u0001\u007f\t\r"}`, [String.raw`a = "\b\f\u0001\u007F\t\r"`]],
      [String.raw`{"a": ["\"", "\\", "", "ñ😀", "a, b", "abc"]}`, [String.raw`a = ["\"", "\\", "", "ñ😀", "a, b", "abc"]`]],
      [String.raw`{"t": {"u": {"s": ["]\n[x]"]}}}`, ['[t]', '[t.u]', String.raw`s = ["]\n[x]"]`]],
      [String.raw`{"x": [{"s": "a\u0000b"}]}`, ['[[x]]', String.raw`s = "a\u0000b"`]],
    ];

    for (const [entrada, esperadas] of casos) {
      it(`SPEC-JSONTOML-001/AC-16: ${entrada}`, () => {
        const r = convertir('json-toml', entrada);

        expect(r.error).toBe('');
        expect(lineas(r.salida)).toEqual(esperadas);
      });
    }
  });

  describe('SPEC-JSONTOML-001/AC-17: un valor con un sustituto UTF-16 suelto da un error que nombra su clave', () => {
    // [entrada JSON, la clave más cercana escrita como cadena JSON]
    const casos: Array<[string, string]> = [
      [String.raw`{"a": "x\ud800"}`, '"a"'],
      [String.raw`{"t": {"u": ["ok", "\udc00"]}}`, '"u"'],
      [String.raw`{"x": [{"k y": "\ud800"}]}`, '"k y"'],
      [String.raw`{"m": [1, ["\udc00"]]}`, '"m"'],
      [String.raw`{"m": [1, {"k": "\ud800"}]}`, '"k"'],
    ];

    for (const [entrada, clave] of casos) {
      it(`SPEC-JSONTOML-001/AC-17: ${entrada}`, () => daError(entrada, [clave]));
    }
  });

  it('SPEC-JSONTOML-001/AC-18: una clave irrepresentable en un objeto de un array mixto', () => {
    daError(String.raw`{"m": [1, {"\ud800": 2}]}`, [String.raw`"\ud800"`]);
  });

  describe('SPEC-JSONTOML-001/AC-19: una clave y un valor irrepresentables dan un solo error', () => {
    const casos: Array<[string, string[]]> = [
      [String.raw`{"a\ud800": "\udc00"}`, [String.raw`"a\ud800"`]],
      [String.raw`{"a\ud800": 1, "b": "\udc00"}`, [String.raw`"a\ud800"`, '"b"']],
    ];

    for (const [entrada, claves] of casos) {
      it(`SPEC-JSONTOML-001/AC-19: ${entrada}`, () => daError(entrada, claves));
    }
  });

  // FR-05, sin AC propio: el valor de una clave va siempre entre comillas,
  // también si sería una clave «bare».
  it('FR-05: un valor de cadena que sería una clave «bare» va entre comillas', () => {
    const r = convertir('json-toml', '{"a": "abc"}');

    expect(r.error).toBe('');
    expect(lineas(r.salida)).toEqual(['a = "abc"']);
  });

  // FR-05, sin AC propio: el mensaje dice si lo que no se puede representar es
  // una clave (FR-03) o un valor (FR-05).
  it('FR-05: el error de un valor dice que es el valor, y el de una clave, que es la clave', () => {
    const deValor = convertir('json-toml', String.raw`{"a": "x\ud800"}`);
    const deClave = convertir('json-toml', String.raw`{"a\ud800": 1}`);

    expect(deValor.error).toMatch(/\bvalue\b/i);
    expect(deClave.error).toMatch(/^Error: Key /);
    expect(deClave.error).not.toMatch(/\bvalue\b/i);
  });

  it('SPEC-JSONTOML-001/AC-21: valores de cadena pensados para el retroceso catastrófico terminan en menos de 1 s', () => {
    const r = cronometrar(String.raw`{"t": {"v": ["(a+)+b", "[${CUARENTA_A}!\n[x]"], "w": "(a+)+b[${CUARENTA_A}!"}}`);

    expect(r.error).toBe('');
    expect(r.ms).toBeLessThan(1000);
  });
});
