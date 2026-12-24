const fs = require('fs');
const path = require('path');

jest.mock('react-native', () => ({ Easing: { bezier: () => 0, out: () => 0, in: () => 0, cubic: 0 }, Platform: { OS: 'android', select: (o) => o.android } }), { virtual: true });
const { TOK_DARK, TOK_LIGHT } = require('../../theme/tokens');

/** Rules a reviewer would otherwise have to remember. Reads the source as text. */
const root = path.join(__dirname, '..', '..');
const files = (function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : walk(full);
    return e.name.endsWith('.js') ? [full] : [];
  });
}(root)).map((f) => ({
  name: path.relative(root, f).replace(/\\/g, '/'),
  // Without comments, so notes in the code are free to say anything.
  code: fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1'),
}));
const ui = files.filter((f) => /^(screens|sheets|components|navigation|contexts)\//.test(f.name));
const hits = (re, list = files) => list.flatMap((f) => [...f.code.matchAll(re)].map((m) => `${f.name}: ${m[0].slice(0, 90).replace(/\s+/g, ' ')}`));

const luminance = (triplet) => {
  const [h, s, l] = triplet.match(/[\d.]+/g).map(Number);
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const ch = [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe.each([['dark', TOK_DARK], ['light', TOK_LIGHT]])('%s theme', (_, t) => {
  test('every text colour is readable on every surface', () => {
    const bad = [];
    ['fg', 'fgMuted', 'primary', 'income', 'expense', 'savings', 'warning'].forEach((text) => {
      ['bg', 'surface', 'surfaceElevated', 'surfaceSecondary'].forEach((back) => {
        const r = contrast(t[text], t[back]);
        if (r < 4.5) bad.push(`${text} on ${back} ${r.toFixed(2)}`);
      });
    });
    ['primary', 'expense'].forEach((fill) => { if (contrast(t.onPrimary, t[fill]) < 4.5) bad.push(`onPrimary on ${fill}`); });
    expect(bad).toEqual([]);
  });
});

describe('type', () => {
  test('uses the seven sizes', () => {
    const bad = files.flatMap((f) => [...f.code.matchAll(/fontSize: ([\d.]+)/g)].filter((m) => ![11, 13, 15, 17, 22, 28, 40].includes(Number(m[1]))).map((m) => `${f.name}: ${m[1]}`));
    expect(bad).toEqual([]);
  });
  test('names a font wherever it sets a size', () => {
    const bad = ui.flatMap((f) => [...f.code.matchAll(/<Text\b[\s\S]*?style=(\{\{[\s\S]*?\}\}|\{\[[\s\S]*?\]\})/g)].filter((m) => /fontSize/.test(m[1]) && !/fontFamily|num(?:Text)?\(|\.\.\./.test(m[1])).map((m) => `${f.name}: ${m[1].slice(0, 80)}`));
    expect(bad).toEqual([]);
  });
});

describe('icons', () => {
  const icons = new Set([...fs.readFileSync(path.join(root, 'components/Icon.js'), 'utf8').matchAll(/^ {2}([a-zA-Z0-9]+): ?['"`]/gm)].map((m) => m[1]));
  test('every icon that is named exists, so none falls back silently', () => {
    expect(icons.size).toBeGreaterThan(40);
    const used = files.flatMap((f) => [...f.code.matchAll(/(?:<Icon[^>]*?\bname=|\bicon=|\bicon: ?|\bleading=)\{?['"]([a-zA-Z0-9]+)['"]/g)].map((m) => [m[1], f.name]));
    expect([...new Set(used.filter(([n]) => !icons.has(n)).map((x) => x.join(' in ')))]).toEqual([]);
  });
});

describe('wording', () => {
  test('the app is called SafeSpend', () => expect(hits(/Safe Spend\b/g)).toEqual([]));
  test('no em dashes on screen', () => expect(hits(/['"`>][^'"`\n<]*\u2014[^'"`\n<]*['"`<]/g)).toEqual([]));
  test('no emoji on screen', () => expect(hits(/[\u{1F300}-\u{1FAFF}\u2728\u2705]/gu, ui)).toEqual([]));
  test('the server\u2019s own error text is not shown', () => {
    expect(hits(/Alert\.alert\([^)]*\b(?:e|err|error)\.message\s*\)/g, ui)).toEqual([]);
  });
});

describe('the mascot', () => {
  // React Native reads "57.33px" as 33, which throws the piece off the screen.
  test('joints are numbers, not text', () => expect(hits(/transformOrigin:\s*['"`][^,}]*/g)).toEqual([]));
});

describe('white text', () => {
  test('text and icons on a coloured fill use onPrimary', () => {
    const allowed = /Icon\.js|index\.js|FormSheet\.js|ProfileScreen\.js/; // icon default, toggle knob, colour swatches, photo overlay
    expect(hits(/['"]#fff(?:fff)?['"]/g, ui.filter((f) => !allowed.test(f.name)))).toEqual([]);
  });
});
