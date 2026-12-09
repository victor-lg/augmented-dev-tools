import { UserAgentComponent } from './user-agent.component';

// Test de caracterización (VIC-124): fija lo que muestra hoy la herramienta
// con ua-parser-js 2.0.10, para poder sustituir la librería sin cambiarlo.

interface Expected {
  cards: { section: string; icon: string; color: string; rows: { label: string; value: string }[] }[];
  json: object;
}

function parse(ua: string): UserAgentComponent {
  const c = new UserAgentComponent();
  c.uaInput = ua;
  c.parseUA();
  return c;
}

function cards(
  browser: [string, string, string, string],
  engine: [string, string],
  os: [string, string, string],
  device: [string, string, string, string],
  cpu: [string, string],
): Expected['cards'] {
  return [
    {
      section: 'Browser', icon: browser[0], color: 'var(--maroon)',
      rows: [
        { label: 'Name', value: browser[1] },
        { label: 'Version', value: browser[2] },
        { label: 'Major', value: browser[3] },
      ],
    },
    {
      section: 'Engine', icon: '⚙️', color: 'var(--teal)',
      rows: [
        { label: 'Name', value: engine[0] },
        { label: 'Version', value: engine[1] },
      ],
    },
    {
      section: 'OS', icon: os[0], color: 'var(--teal)',
      rows: [
        { label: 'Name', value: os[1] },
        { label: 'Version', value: os[2] },
      ],
    },
    {
      section: 'Device', icon: device[0], color: 'var(--maroon)',
      rows: [
        { label: 'Vendor', value: device[1] },
        { label: 'Model', value: device[2] },
        { label: 'Type', value: device[3] },
      ],
    },
    {
      section: 'CPU', icon: cpu[0], color: 'var(--teal)',
      rows: [{ label: 'Architecture', value: cpu[1] }],
    },
  ];
}

const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FIREFOX_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:121.0) Gecko/20100101 Firefox/121.0';
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1';
const EDGE_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

const EXPECTED: Record<string, Expected> = {
  [CHROME_WIN]: {
    cards: cards(['🟡', 'Chrome', '120.0.0.0', '120'], ['Blink', '120.0.0.0'], ['🪟', 'Windows', '10'],
      ['🖥️', '', '', 'desktop'], ['🧠', 'amd64']),
    json: {
      ua: CHROME_WIN,
      browser: { name: 'Chrome', version: '120.0.0.0', major: '120' },
      cpu: { architecture: 'amd64' },
      device: {},
      engine: { name: 'Blink', version: '120.0.0.0' },
      os: { name: 'Windows', version: '10' },
    },
  },
  [FIREFOX_MAC]: {
    cards: cards(['🦊', 'Firefox', '121.0', '121'], ['Gecko', '121.0'], ['🍎', 'macOS', '14.1'],
      ['🖥️', 'Apple', 'Macintosh', 'desktop'], ['🧠', '']),
    json: {
      ua: FIREFOX_MAC,
      browser: { name: 'Firefox', version: '121.0', major: '121' },
      cpu: {},
      device: { model: 'Macintosh', vendor: 'Apple' },
      engine: { name: 'Gecko', version: '121.0' },
      os: { name: 'macOS', version: '14.1' },
    },
  },
  [SAFARI_IPHONE]: {
    cards: cards(['🧭', 'Mobile Safari', '17.1', '17'], ['WebKit', '605.1.15'], ['🍎', 'iOS', '17.1'],
      ['📱', 'Apple', 'iPhone', 'mobile'], ['🧠', '']),
    json: {
      ua: SAFARI_IPHONE,
      browser: { name: 'Mobile Safari', version: '17.1', major: '17' },
      cpu: {},
      device: { type: 'mobile', model: 'iPhone', vendor: 'Apple' },
      engine: { name: 'WebKit', version: '605.1.15' },
      os: { name: 'iOS', version: '17.1' },
    },
  },
  [EDGE_WIN]: {
    cards: cards(['🔵', 'Edge', '120.0.0.0', '120'], ['Blink', '120.0.0.0'], ['🪟', 'Windows', '10'],
      ['🖥️', '', '', 'desktop'], ['🧠', 'amd64']),
    json: {
      ua: EDGE_WIN,
      browser: { name: 'Edge', version: '120.0.0.0', major: '120' },
      cpu: { architecture: 'amd64' },
      device: {},
      engine: { name: 'Blink', version: '120.0.0.0' },
      os: { name: 'Windows', version: '10' },
    },
  },
  [CHROME_ANDROID]: {
    cards: cards(['🟡', 'Mobile Chrome', '120.0.6099.144', '120'], ['Blink', '120.0.6099.144'], ['🤖', 'Android', '14'],
      ['📱', 'Google', 'Pixel 8', 'mobile'], ['🧠', '']),
    json: {
      ua: CHROME_ANDROID,
      browser: { name: 'Mobile Chrome', version: '120.0.6099.144', major: '120' },
      cpu: {},
      device: { type: 'mobile', model: 'Pixel 8', vendor: 'Google' },
      engine: { name: 'Blink', version: '120.0.6099.144' },
      os: { name: 'Android', version: '14' },
    },
  },
  [GOOGLEBOT]: {
    cards: cards(['🌐', '', '', ''], ['', ''], ['💻', '', ''], ['🖥️', '', '', 'desktop'], ['🧠', '']),
    json: { ua: GOOGLEBOT, browser: {}, cpu: {}, device: {}, engine: {}, os: {} },
  },
};

describe('UserAgentComponent (caracterización)', () => {

  it('ofrece los seis UA de ejemplo en este orden', () => {
    const c = new UserAgentComponent();
    expect(c.presets.map(p => p.label)).toEqual([
      'Chrome 120 (Win)', 'Firefox 121 (Mac)', 'Safari 17 (iPhone)',
      'Edge 120 (Win)', 'Chrome (Android)', 'Googlebot',
    ]);
    expect(c.presets.map(p => p.ua)).toEqual([
      CHROME_WIN, FIREFOX_MAC, SAFARI_IPHONE, EDGE_WIN, CHROME_ANDROID, GOOGLEBOT,
    ]);
  });

  for (const [ua, expected] of Object.entries(EXPECTED)) {
    it(`muestra las tarjetas de ${ua.slice(0, 60)}…`, () => {
      expect(parse(ua).cards()).toEqual(expected.cards);
    });

    it(`muestra el objeto completo, con sus claves en orden, de ${ua.slice(0, 60)}…`, () => {
      expect(parse(ua).jsonResult()).toBe(JSON.stringify(expected.json, null, 2));
    });
  }

  it('aplica un UA de ejemplo al pulsarlo', () => {
    const c = new UserAgentComponent();
    c.applyPreset(FIREFOX_MAC);
    expect(c.uaInput).toBe(FIREFOX_MAC);
    expect(c.cards()).toEqual(EXPECTED[FIREFOX_MAC].cards);
  });

  it('recorta los espacios del UA antes de analizarlo', () => {
    const c = parse(`  ${EDGE_WIN}\n`);
    expect(c.cards()).toEqual(EXPECTED[EDGE_WIN].cards);
    expect(c.jsonResult()).toBe(JSON.stringify(EXPECTED[EDGE_WIN].json, null, 2));
  });

  it('vacía el resultado con un UA en blanco', () => {
    const c = parse(CHROME_WIN);
    c.uaInput = '   ';
    c.parseUA();
    expect(c.cards()).toEqual([]);
    expect(c.jsonResult()).toBe('');
  });
});
