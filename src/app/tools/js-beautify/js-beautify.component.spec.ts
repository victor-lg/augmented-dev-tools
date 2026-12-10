import { JsBeautifyComponent } from './js-beautify.component';

// Tests de caracterización (VIC-166): fijan la salida que daba el embellecedor
// en la app original. No hay spec del embellecedor; los AC no aplican porque
// esta entrega solo restaura ese comportamiento.
//
// No reproducen el fallo de la app: el bundle de Karma (webpack) resuelve el
// `typeof define` de js-beautify al compilar, y el `define.amd` global que deja
// el cargador de Monaco solo lo ve el bundle de producción (esbuild).

type Modo = 'js' | 'css' | 'html';

function embellecer(modo: Modo, entrada: string, indent = '2'): string {
  const c = new JsBeautifyComponent();
  c.mode.set(modo);
  c.indentSize = indent;
  c.inputVal.set(entrada);
  return c.output();
}

function embellecerSample(modo: Modo): string {
  const c = new JsBeautifyComponent();
  c.mode.set(modo);
  c.loadSample();
  return c.output();
}

describe('JsBeautifyComponent · salida de js-beautify (caracterización, VIC-166)', () => {
  it('JS: formatea el ejemplo de la regresión en las 7 líneas de la app original', () => {
    expect(embellecer('js', 'function f(a,b){if(a){return b}else{return 1}}')).toBe([
      'function f(a, b) {',
      '  if (a) {',
      '    return b',
      '  } else {',
      '    return 1',
      '  }',
      '}',
    ].join('\n'));
  });

  it('JS: con indent 4 sangra con cuatro espacios', () => {
    expect(embellecer('js', 'function f(a,b){if(a){return b}else{return 1}}', '4')).toBe([
      'function f(a, b) {',
      '    if (a) {',
      '        return b',
      '    } else {',
      '        return 1',
      '    }',
      '}',
    ].join('\n'));
  });

  it('JS: formatea el Sample', () => {
    expect(embellecerSample('js')).toBe([
      'function greet(name) {',
      '  if (!name) {',
      "    return 'Hello, World!';",
      '  }',
      "  const msg = 'Hello, ' + name + '!';",
      '  console.log(msg);',
      '  return msg;',
      '}',
      'const arr = [1, 2, 3].map(x => x * 2).filter(x => x > 2);',
    ].join('\n'));
  });

  it('CSS: formatea el Sample', () => {
    expect(embellecerSample('css')).toBe([
      '.container {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 16px;',
      '  padding: 24px 32px;',
      '  background-color: #fff;',
      '  border: 1px solid #e2e8f0;',
      '  border-radius: 8px;',
      '}',
      '',
      '.title {',
      '  font-size: 24px;',
      '  font-weight: 700;',
      '  color: #1a202c;',
      '}',
    ].join('\n'));
  });

  it('HTML: formatea el Sample con el contenido de <html> sangrado', () => {
    expect(embellecerSample('html')).toBe([
      '<!DOCTYPE html>',
      '<html lang="en">',
      '',
      '  <head>',
      '    <meta charset="UTF-8">',
      '    <title>Page</title>',
      '  </head>',
      '',
      '  <body>',
      '    <div class="container">',
      '      <h1>Hello</h1>',
      '      <p>World</p>',
      '    </div>',
      '  </body>',
      '',
      '</html>',
    ].join('\n'));
  });

  it('ignora los espacios y saltos de línea alrededor de la entrada', () => {
    expect(embellecer('css', '  \n\t.a{color:red} \n')).toBe('.a {\n  color: red\n}');
  });

  it('JS: conserva las líneas en blanco de la entrada', () => {
    expect(embellecer('js', 'var a = 1;\n\n\nvar b = 2;')).toBe('var a = 1;\n\n\nvar b = 2;');
  });

  it('cuenta las líneas de la salida', () => {
    const c = new JsBeautifyComponent();
    c.inputVal.set('function f(a,b){if(a){return b}else{return 1}}');
    expect(c.lineNumbers()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('con la entrada vacía o solo con espacios no muestra nada', () => {
    expect(embellecer('js', '   \n ')).toBe('');
    const c = new JsBeautifyComponent();
    expect(c.lineNumbers()).toEqual([]);
  });
});
