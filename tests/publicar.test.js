// FrostPom v6.0.0 — la web empaquetada (tools/publicar.mjs) y los encabezados para publicarla.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publicar, styles } from '../tools/publicar.mjs';
import { parseHeaders } from '../tools/servir-publicado.mjs';

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('publicar (P09): un solo JavaScript y una sola hoja de estilo, y no falta nada', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'frostpom-'));
  try {
    await publicar(join(dir, 'dist'));
    const out = (f) => readFileSync(join(dir, 'dist', f), 'utf8');
    const html = out('index.html');
    assert.deepEqual(styles(html), ['css/app.css']);
    assert.doesNotMatch(html, /modulepreload/);
    assert.equal(html.match(/<script/g).length, 1);
    const csp = (h) => /Content-Security-Policy" content="([^"]+)"/.exec(h)[1];
    assert.equal(csp(html), csp(src('index.html')), 'la política de seguridad es la misma');
    const js = out('js/main.js');
    assert.doesNotMatch(js, /(?:from|import)\s*["']\.\//, 'el paquete no pide otros módulos al arrancar');
    assert.match(js, /import\(["']\.\/vendor\/capacitor-core\.js["']\)/, 'Capacitor sigue aparte');
    // Lo que se pide después está en la misma ruta de siempre
    for (const f of ['js/i18n-en.js', 'js/i18n/ar.js', 'js/ui/snow-worker.js', 'js/vendor/capacitor-core.js', 'css/pip.css', 'css/legal.css', 'privacidad.html', '404.html', '_headers']) assert.ok(existsSync(join(dir, 'dist', f)), f);
    // Todas las imágenes y letras que nombran los estilos
    const css = out('css/app.css');
    for (const [, u] of css.matchAll(/url\("?(\.\.\/[^")?#]+)/g)) assert.ok(existsSync(join(dir, 'dist/css', u)), u);
    // El service worker guarda solo lo que existe (publicar() falla si no) y su versión cambia con el contenido
    const sw = out('service-worker.js');
    assert.match(sw, /VERSION="[^"+]+\+[0-9a-f]{10}"/);
    assert.match(sw, /"\.\/css\/app\.css"/);
    assert.doesNotMatch(sw, /js\/engine\.js|css\/tokens\.css/);
    // Con la huella de cada archivo, una versión nueva baja solo lo que cambió (tests/e2e_actualizar.py)
    const hashes = JSON.parse(/HASHES=(\{[^}]*\})/.exec(sw)[1].replace(/([{,])([^",{}]+):/g, '$1"$2":'));
    const sha = (f) => createHash('sha256').update(readFileSync(join(dir, 'dist', f))).digest('hex');
    for (const [f, h] of Object.entries(hashes)) assert.ok(sha(f === './' ? 'index.html' : f).startsWith(h) && h.length === 16, f);
    for (const f of ['./', './index.html', './js/main.js', './css/app.css', './js/i18n/ar.js', './assets/sounds/olas.mp3']) assert.ok(hashes[f], `falta la huella de ${f}`);
    // Nada de documentos, pruebas ni servidor en la web publicada
    for (const f of ['docs', 'tests', 'server', 'CLAUDE.md', 'package.json']) assert.ok(!existsSync(join(dir, 'dist', f)), f);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('publicar (S18): _headers trae todos los encabezados de seguridad', () => {
  const all = parseHeaders(src('_headers')).find((r) => r.path === '/*').headers;
  assert.match(all['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.equal(all['X-Content-Type-Options'], 'nosniff');
  assert.match(all['Strict-Transport-Security'], /max-age=31536000/);
  assert.equal(all['Referrer-Policy'], 'no-referrer');
  assert.equal(all['Cross-Origin-Opener-Policy'], 'same-origin');
  // La misma política que la del HTML, más lo que solo funciona como encabezado
  const meta = /Content-Security-Policy" content="([^"]+)"/.exec(src('index.html'))[1].split('; ');
  const head = all['Content-Security-Policy'].split('; ');
  for (const d of meta) assert.ok(head.includes(d), d);
});

test('publicar: en GitHub, el trabajo que corre npm no puede publicar', () => {
  const yml = src('.github/workflows/publicar.yml').replace(/\r\n/g, '\n');
  const build = yml.slice(yml.indexOf('  armar:'), yml.indexOf('  publicar:'));
  const deploy = yml.slice(yml.indexOf('  publicar:'));
  assert.match(yml.slice(0, yml.indexOf('jobs:')), /permissions:\n  contents: read\n/);
  assert.match(build, /npm test/);
  assert.doesNotMatch(build, /: write/);
  assert.match(deploy, /pages: write\n +id-token: write/);
  assert.doesNotMatch(deploy, /run:|checkout/);
});
