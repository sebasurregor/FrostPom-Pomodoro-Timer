// FrostPom v6.0.0 — rediseño Aurora Editorial: lo que no debe romperse entre fases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const CSS = readdirSync(join(ROOT, 'css')).filter((f) => f.endsWith('.css'));

test('aurora fase 1: las letras nuevas existen y llevan su licencia', () => {
  const base = read('css/base.css');
  const urls = [...base.matchAll(/url\("\.\.\/(assets\/fonts\/[^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 10, 'base.css declara las letras');
  for (const u of urls) assert.ok(existsSync(join(ROOT, u)), `${u} existe`);
  for (const fam of ['Archivo', 'Plus Jakarta Sans']) {
    assert.match(base, new RegExp(`font-family: "${fam}"`), `${fam} tiene @font-face`);
  }
  assert.ok(existsSync(join(ROOT, 'assets/fonts/OFL-Archivo.txt')), 'licencia de Archivo');
  assert.ok(existsSync(join(ROOT, 'assets/fonts/OFL-PlusJakartaSans.txt')), 'licencia de Plus Jakarta Sans');
  assert.doesNotMatch(base, /"Lilita One"/, 'la app ya no declara Lilita One');
  const html = read('index.html');
  for (const m of html.matchAll(/rel="preload" href="([^"]+\.woff2)"/g)) {
    assert.ok(existsSync(join(ROOT, m[1])), `${m[1]} (precarga) existe`);
  }
});

test('aurora fase 1: las pilas de letras caen en Nunito y en el sistema', () => {
  const tokens = read('css/tokens.css');
  // la última definición es la que vale
  const last = (name) => [...tokens.matchAll(new RegExp(`${name}:\\s*([^;]+);`, 'g'))].pop()[1];
  assert.match(last('--font-display'), /^"Archivo", "Nunito", system-ui/);
  assert.match(last('--font-body'), /^"Plus Jakarta Sans", "Nunito", system-ui/);
});

test('aurora fase 1: los tokens --ae- están y no quedan marcadores del paquete', () => {
  const tokens = read('css/tokens.css');
  for (const t of ['--ae-ink-2', '--ae-lq-bg', '--ae-liquid-bg', '--ae-lens-bg', '--ae-ease-out', '--ae-sky-noche', '--ae-ink-2-on-glass']) {
    assert.ok(tokens.includes(`${t}:`), `${t} en tokens.css`);
  }
  for (const f of CSS) {
    const css = read(`css/${f}`);
    assert.doesNotMatch(css, /MODO-LIGERO|ESCRIBIENDO/, `${f} usa las clases reales (perf-lite, is-typing)`);
  }
  const comp = read('css/components.css');
  for (const c of ['.ae-display', '.ae-glass', '.ae-liquid', '.ae-lens', '.ae-lq', '.ae-lq-thick', '.ae-lq-clear']) {
    assert.ok(comp.includes(`${c} {`), `${c} existe`);
  }
  assert.match(comp, /html\.perf-lite \.ae-lq/, 'el modo liviano vuelve sólido el cristal');
});

test('aurora fase 1: todo lo que usa la letra de títulos dice su peso', () => {
  for (const f of CSS) {
    const css = read(`css/${f}`);
    for (const m of css.matchAll(/font-family: var\(--font-display\);(.{0,80})/g)) {
      assert.match(m[1], /^ font-weight: var\(--ae-display(-ui)?-weight\)/, `${f}: «${m[0].slice(0, 70)}…» lleva peso`);
    }
  }
});

test('aurora fase 2: el paisaje tiene las 4 horas y la noche ártica, sin estilos en línea', () => {
  const sc = read('js/ui/scenery.js');
  const css = read('css/scenery.css');
  // la política de seguridad (style-src 'self') bloquea el atributo style: solo CSSOM
  assert.doesNotMatch(sc, /\bstyle: `|\bstyle: '/, 'scenery.js no escribe el atributo style');
  for (const p of ['dawn', 'day', 'dusk', 'night']) assert.match(css, new RegExp(`\\.sc-sky--${p} \\{ background: linear-gradient`), `cielo de ${p}`);
  for (const c of ['#7FB2EC', '#8FAFE3', '#5C64AE', '#060C24', '#34497C', '#C3C9EA', '#B7A6CF']) assert.ok(css.includes(c) || sc.includes(c), `color del tablero ${c}`);
  for (const cls of ['scenery__sky', 'scenery__celestial', 'scenery__night', 'scenery__bergs', 'sc-aurora--green', 'sc-aurora--violet', 'sc-shoot', 'sc-twinkle', 'sc-sea', 'sc-berg']) {
    assert.ok(sc.includes(cls), `scenery.js arma ${cls}`);
  }
  // los caminantes, la fogata con el oso y el zorro, y la contaminación siguen
  for (const keep of ['WALKERS', 'oso-malvavisco', 'zorro-malvavisco', 'fogata-lenos', 'sc-smog', 'sc-factory', 'sc-trash']) assert.ok(sc.includes(keep), `sigue ${keep}`);
  // «Menos animaciones», el sistema y el modo liviano detienen lo nuevo
  assert.match(css, /\.reduce-motion \.sc-shoot \{ display: none; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.sc-shoot/);
  assert.match(css, /\.perf-lite :is\(\.sc-aurora, \.sc-twinkle\) \{ animation: none !important;/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\] \.scenery::after/, 'el tema oscuro ya no apaga el paisaje');
});

test('aurora fase 3: HUD en dos cápsulas, pestañas con lente y hojas de cristal, con los mismos ids', () => {
  const html = read('index.html');
  for (const id of ['hudAvatar', 'hudNick', 'hudRank', 'hudEmblem', 'hudXpBar', 'hudXpFill', 'hudXpText', 'hudStreak', 'hudStreakN', 'hudCrown', 'hudCrownLabel', 'hudGems', 'hudGemsN', 'toasts', 'dlg']) {
    assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, `#${id} sigue (una vez)`);
  }
  assert.match(html, /class="hud__card hud__card--me ae-lq"/);
  assert.match(html, /class="hud__card hud__stats ae-lq" role="group" aria-label="Racha, gemas y Premium"/);
  assert.match(html, /<nav class="tabs ae-liquid" aria-label="Secciones">/);
  assert.equal((html.match(/class="tab" href="#\/\w+" data-route="\w+"/g) || []).length, 4, 'las 4 pestañas con su data-route');
  const comp = read('css/components.css');
  assert.match(comp, /\.tab\[aria-current="page"\] \{ color: var\(--ink\); background: var\(--ae-lens-bg\); box-shadow: var\(--ae-lens-shadow\); \}/, 'lente dorada');
  assert.match(comp, /\.sheet-full \.shell::before \{[^}]*backdrop-filter: blur\(14px\) saturate\(1\.25\)/, 'transición de cristal');
  assert.match(comp, /:is\(\.reduce-motion, \.perf-lite\)\.sheet-full \.shell::before \{[^}]*backdrop-filter: none/, 'sin desenfoque con menos animaciones o modo liviano');
  assert.match(read('js/ui/feedback.js'), /class: `toast toast--\$\{tone\} ae-lq`/, 'los avisos son de cristal');
  // el texto nuevo está en los 15 idiomas
  for (const f of ['js/i18n-en.js', ...readdirSync(join(ROOT, 'js/i18n')).map((x) => `js/i18n/${x}`)]) {
    assert.match(read(f), /['"]Racha, gemas y Premium['"]:/, `${f} traduce «Racha, gemas y Premium»`);
  }
});

test('aurora: todos los archivos de js/ se pueden leer (sin errores de sintaxis)', async () => {
  const { execFileSync } = await import('node:child_process');
  const files = ['js', 'js/ui', 'js/i18n'].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.js')).map((f) => join(ROOT, d, f)));
  for (const f of files) execFileSync(process.execPath, ['--check', f]);
});
