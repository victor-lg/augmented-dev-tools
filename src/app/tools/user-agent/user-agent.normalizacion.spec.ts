import { UserAgentComponent } from './user-agent.component';

// La regla «Chrome» → «Mobile Chrome» de normalizeResult (VIC-124) solo vale
// para los móviles Android: ni las tabletas Android ni Chrome en iOS la llevan.

function parse(ua: string): { browser: string; json: { browser: { name?: string }; device: { type?: string }; os: { name?: string } } } {
  const c = new UserAgentComponent();
  c.uaInput = ua;
  c.parseUA();
  return { browser: c.cards()[0].rows[0].value, json: JSON.parse(c.jsonResult()) };
}

describe('UserAgentComponent (normalización de «Mobile Chrome»)', () => {

  it('deja «Chrome» en una tableta Android, como la 2.x', () => {
    const r = parse('Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Safari/537.36');
    expect(r.json.os.name).toBe('Android');
    expect(r.json.device.type).toBe('tablet');
    expect(r.browser).toBe('Chrome');
    expect(r.json.browser.name).toBe('Chrome');
  });

  it('no traduce Chrome en un móvil que no es Android (CriOS en iPhone)', () => {
    const r = parse('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1');
    expect(r.json.os.name).toBe('iOS');
    expect(r.json.device.type).toBe('mobile');
    expect(r.browser).toBe('Chrome');
    expect(r.json.browser.name).toBe('Chrome');
  });
});
