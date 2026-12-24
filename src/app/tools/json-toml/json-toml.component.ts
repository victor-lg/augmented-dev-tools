import { Component, signal, computed } from '@angular/core';
import { TopbarComponent } from '../../layout/topbar/topbar.component';
import { IconComponent } from '../../core/icon.component';
import { CodeEditorComponent } from '../../core/components/code-editor/code-editor.component';

// ---- JSON -> TOML serializer ----
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TomlValue = any;

// La entrada no es confiable: la salida se construye por estructura, sin
// expresiones regulares hechas con sus claves, y cada clave se escribe como
// clave TOML válida (SPEC-JSONTOML-001, FR-03).

// Una pieza de la salida: un bloque de líneas `clave = valor` o la cabecera
// de una tabla (`[ruta]`) o de una tabla de array (`[[ruta]]`).
type Pieza = { lineas: string } | { ruta: string[]; deArray: boolean };

const ESCAPES_TOML: Record<number, string> = { 8: '\\b', 9: '\\t', 10: '\\n', 12: '\\f', 13: '\\r' };

// Una cadena básica de TOML: entre comillas dobles, con `"`, `\` y los
// caracteres de control escapados (FR-03 y FR-05).
function cadenaToml(s: string): string {
  let r = '"';
  for (const c of s) {
    const n = c.codePointAt(0)!;
    if (c === '"' || c === '\\') r += '\\' + c;
    else if (ESCAPES_TOML[n]) r += ESCAPES_TOML[n];
    else if (n < 0x20 || n === 0x7f) r += '\\u' + n.toString(16).toUpperCase().padStart(4, '0');
    else r += c;
  }
  return r + '"';
}

// Una clave «bare» se escribe tal cual; las demás, como cadena básica.
function claveToml(k: string): string {
  return /^[A-Za-z0-9_-]+$/.test(k) ? k : cadenaToml(k);
}

// Una clave, o el valor de cadena de esa clave, que TOML no puede representar.
type Irrepresentable = { clave: string; deValor: boolean };

// La primera clave o el primer valor de cadena, en cualquier posición, con un
// sustituto UTF-16 suelto. De un valor se da la clave más cercana que lo
// contiene: la suya o la del array en el que está (FR-03 y FR-05).
function irrepresentable(valor: TomlValue, clave?: string): Irrepresentable | undefined {
  if (typeof valor === 'string') {
    return clave !== undefined && /\p{Cs}/u.test(valor) ? { clave, deValor: true } : undefined;
  }
  if (valor === null || typeof valor !== 'object') return undefined;
  if (Array.isArray(valor)) {
    for (const x of valor) {
      const dentro = irrepresentable(x, clave);
      if (dentro) return dentro;
    }
    return undefined;
  }
  for (const [k, v] of Object.entries(valor)) {
    if (/\p{Cs}/u.test(k)) return { clave: k, deValor: false };
    const dentro = irrepresentable(v, k);
    if (dentro) return dentro;
  }
  return undefined;
}

// Cada objeto sale como una tabla, y cada array de objetos como una tabla de
// array por elemento, con su ruta completa desde la raíz. Dentro de cada uno,
// primero las líneas `clave = valor`, después las tablas hijas y al final las
// tablas de array hijas, cada grupo en el orden del JSON (FR-04).
function piezas(obj: Record<string, TomlValue>, prefijo: string[]): Pieza[] {
  const lines: string[] = [];
  const tables: Array<{ ruta: string[]; val: Record<string, TomlValue> }> = [];
  const arrayTables: Array<{ ruta: string[]; val: Record<string, TomlValue>[] }> = [];

  for (const [k, v] of Object.entries(obj)) {
    const ruta = [...prefijo, k];
    const key = claveToml(k);
    if (v === null) { lines.push(`${key} = "null"`); }
    else if (typeof v === 'boolean') { lines.push(`${key} = ${v}`); }
    else if (typeof v === 'number') { lines.push(`${key} = ${v}`); }
    else if (typeof v === 'string') { lines.push(`${key} = ${cadenaToml(v)}`); }
    else if (Array.isArray(v)) {
      if (v.length === 0) { lines.push(`${key} = []`); }
      else if (v.every(x => typeof x !== 'object' || x === null)) {
        const items = v.map(x => x === null ? '"null"' : typeof x === 'string' ? cadenaToml(x) : String(x));
        lines.push(`${key} = [${items.join(', ')}]`);
      } else if (v.every(x => x !== null && typeof x === 'object' && !Array.isArray(x))) {
        arrayTables.push({ ruta, val: v as Record<string, TomlValue>[] });
      } else {
        lines.push(`${key} = []  # mixed array not fully supported`);
      }
    } else if (typeof v === 'object') {
      tables.push({ ruta, val: v as Record<string, TomlValue> });
    }
  }

  const result: Pieza[] = [];
  if (lines.length) result.push({ lineas: lines.join('\n') });

  for (const { ruta, val } of tables) {
    result.push({ ruta, deArray: false });
    result.push(...piezas(val, ruta));
  }

  for (const { ruta, val } of arrayTables) {
    for (const item of val) {
      result.push({ ruta, deArray: true });
      result.push(...piezas(item, ruta));
    }
  }

  return result;
}

function jsonToToml(obj: Record<string, TomlValue>): string {
  const sinRepresentar = irrepresentable(obj);
  if (sinRepresentar) {
    const clave = JSON.stringify(sinRepresentar.clave);
    const sujeto = sinRepresentar.deValor ? `The value of key ${clave}` : `Key ${clave}`;
    throw new Error(`${sujeto} cannot be represented in TOML: it contains an unpaired UTF-16 surrogate.`);
  }
  return piezas(obj, []).map(p => {
    if ('lineas' in p) return p.lineas;
    const nombre = p.ruta.map(claveToml).join('.');
    return p.deArray ? `\n[[${nombre}]]` : `\n[${nombre}]`;
  }).join('\n');
}

// ---- TOML -> JSON parser ----
// La entrada no es confiable: las tablas no tienen prototipo, el recorrido solo
// sigue claves propias y las claves se crean como propiedades propias, aunque
// se llamen __proto__, constructor o prototype (SPEC-JSONTOML-001).
type TomlTable = Record<string, unknown>;

function newTable(): TomlTable {
  return Object.create(null) as TomlTable;
}

function ownValue(obj: TomlTable, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function setOwn(obj: TomlTable, key: string, val: unknown): void {
  Object.defineProperty(obj, key, { value: val, writable: true, enumerable: true, configurable: true });
}

function tomlToJson(text: string): unknown {
  const lines = text.split('\n');
  const root = newTable();
  let current: TomlTable = root;

  function getPath(obj: TomlTable, parts: string[]): TomlTable {
    let cur = obj;
    for (const p of parts) {
      let next = ownValue(cur, p);
      if (Array.isArray(next)) {
        next = next.at(-1);
      } else if (next === undefined) {
        next = newTable();
        setOwn(cur, p, next);
      }
      cur = next as TomlTable;
    }
    return cur;
  }

  function parseValue(s: string): unknown {
    s = s.trim();
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (s === '') return '';
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      return s.slice(1, -1).replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    if (s.startsWith('[')) {
      const inner = s.slice(1, s.lastIndexOf(']')).trim();
      if (!inner) return [];
      return inner.split(',').map(x => parseValue(x.trim()));
    }
    const n = Number(s);
    if (!isNaN(n) && s !== '') return n;
    return s;
  }

  let i = 0;
  while (i < lines.length) {
    let line = lines[i].trim();
    i++;
    if (!line || line.startsWith('#')) continue;
    const commentIdx = line.indexOf(' #');
    if (commentIdx > 0) line = line.slice(0, commentIdx).trim();

    if (line.startsWith('[[') && line.endsWith(']]')) {
      const key = line.slice(2, -2).trim();
      const parts = key.split('.');
      let arr = ownValue(root, parts[0]);
      if (arr === undefined) {
        arr = [];
        setOwn(root, parts[0], arr);
      }
      const newEntry = newTable();
      (arr as TomlTable[]).push(newEntry);
      current = getPath(newEntry, parts.slice(1));
    } else if (line.startsWith('[') && line.endsWith(']')) {
      const key = line.slice(1, -1).trim();
      current = getPath(root, key.split('.'));
    } else if (line.includes('=')) {
      const eq = line.indexOf('=');
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim();
      setOwn(current, key, parseValue(val));
    }
  }

  return root;
}

@Component({
    selector: 'dt-tool-json-toml',
    imports: [TopbarComponent, IconComponent, CodeEditorComponent],
    styles: [`:host{display:flex;flex-direction:column;flex:1;min-height:0}`],
    template: `
<div style="flex:1;display:flex;flex-direction:column;min-height:0;background:var(--bg)">
  <dt-topbar [crumbs]="['Data Transform', 'JSON / TOML Converter']" [toolId]="'json-toml'" />
  <div style="display:flex;align-items:center;gap:12px;padding:16px 22px 12px;border-bottom:1px solid var(--border);flex-shrink:0">
    <div style="width:32px;height:32px;border-radius:8px;background:var(--maroon-soft);display:grid;place-items:center">
      <dt-icon name="database" [size]="16" color="var(--maroon)" />
    </div>
    <div>
      <div style="font-size:15.5px;font-weight:600">JSON / TOML Converter</div>
      <div style="font-size:12px;color:var(--text-muted)">Convert between JSON and TOML configuration formats</div>
    </div>
    <div style="flex:1"></div>
    <button (click)="toggleDirection()"
      style="background:var(--surface);border:1px solid var(--border);border-radius:7px;padding:6px 14px;font-size:12.5px;cursor:pointer;color:var(--text-muted);display:flex;align-items:center;gap:6px">
      <dt-icon name="arrow-path" [size]="13" color="var(--text-muted)" />
      {{ direction() === 'json-toml' ? 'JSON → TOML' : 'TOML → JSON' }}
    </button>
  </div>

  <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;min-height:0;overflow:hidden">
    <!-- Left -->
    <div style="display:flex;flex-direction:column;border-right:1px solid var(--border);min-height:0">
      <div style="padding:8px 14px;border-bottom:1px solid var(--border);font-size:12px;font-weight:600;color:var(--text-muted);flex-shrink:0">
        {{ direction() === 'json-toml' ? 'JSON Input' : 'TOML Input' }}
      </div>
      <dt-code-editor [language]="direction() === 'json-toml' ? 'json' : 'plaintext'" style="flex:1;min-height:0" [value]="leftText" (valueChange)="leftText = $event; convert()" />
    </div>
    <!-- Right -->
    <div style="display:flex;flex-direction:column;min-height:0">
      <div style="padding:8px 14px;border-bottom:1px solid var(--border);font-size:12px;font-weight:600;color:var(--text-muted);flex-shrink:0;display:flex;align-items:center;gap:6px">
        {{ direction() === 'json-toml' ? 'TOML Output' : 'JSON Output' }}
        <div style="flex:1"></div>
        @if (rightText()) {
          <button (click)="copyOut()" style="background:transparent;border:1px solid var(--border);border-radius:5px;padding:2px 8px;font-size:11px;cursor:pointer;color:var(--text-muted);display:flex;align-items:center;gap:4px">
            <dt-icon [name]="copied() ? 'check' : 'clipboard'" [size]="11" color="var(--text-muted)" />
            {{ copied() ? 'Copied!' : 'Copy' }}
          </button>
        }
      </div>
      @if (error()) {
        <div style="margin:10px;padding:8px 12px;background:#fee2e2;border:1px solid #fca5a5;border-radius:6px;color:#b91c1c;font-size:12px">{{ error() }}</div>
      }
      <dt-code-editor [language]="direction() === 'json-toml' ? 'plaintext' : 'json'" style="flex:1;min-height:0" [value]="rightText()" [readOnly]="true" />
    </div>
  </div>
</div>
`
})
export class JsonTomlComponent {
  direction = signal<'json-toml' | 'toml-json'>('json-toml');
  leftText = '';
  rightText = signal('');
  error = signal('');
  copied = signal(false);

  leftPlaceholder = computed(() =>
    this.direction() === 'json-toml'
      ? '{\n  "name": "my-app",\n  "version": "1.0.0"\n}'
      : '[package]\nname = "my-app"\nversion = "1.0.0"'
  );

  toggleDirection() {
    const prev = this.rightText();
    this.direction.update(d => d === 'json-toml' ? 'toml-json' : 'json-toml');
    this.leftText = prev;
    this.convert();
  }

  convert() {
    this.error.set('');
    if (!this.leftText.trim()) { this.rightText.set(''); return; }
    try {
      if (this.direction() === 'json-toml') {
        const obj = JSON.parse(this.leftText);
        this.rightText.set(jsonToToml(obj));
      } else {
        const obj = tomlToJson(this.leftText);
        this.rightText.set(JSON.stringify(obj, null, 2));
      }
    } catch (e: any) {
      this.error.set('Error: ' + (e?.message ?? String(e)));
      this.rightText.set('');
    }
  }

  copyOut() {
    navigator.clipboard.writeText(this.rightText()).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    });
  }
}
