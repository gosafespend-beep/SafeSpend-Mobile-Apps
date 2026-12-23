const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;

/**
 * There is no linter in this project, and a bundle builds happily with a name
 * that was never imported: it only fails when someone opens that screen.
 */
const KNOWN = new Set('console fetch setTimeout clearTimeout setInterval clearInterval require process global Promise Date Math JSON Object Array String Number Boolean Set Map Error TypeError RegExp Intl URL URLSearchParams Uint8Array isNaN isFinite parseInt parseFloat undefined NaN Infinity __DEV__ encodeURIComponent decodeURIComponent requestAnimationFrame atob btoa Blob FormData AbortController'.split(' '));
const root = path.join(__dirname, '..', '..', '..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const full = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === '__tests__' ? [] : walk(full);
  return e.name.endsWith('.js') ? [full] : [];
});

test('every name used is defined or imported', () => {
  const missing = [];
  [...walk(path.join(root, 'src')), path.join(root, 'App.js')].forEach((file) => {
    const ast = parser.parse(fs.readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
    traverse(ast, { Program(p) {
      Object.entries(p.scope.globals).forEach(([name, node]) => { if (!KNOWN.has(name)) missing.push(`${path.relative(root, file)}:${node.loc.start.line} ${name}`); });
      p.stop();
    } });
  });
  expect(missing).toEqual([]);
});
