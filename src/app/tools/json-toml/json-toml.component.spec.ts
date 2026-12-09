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
