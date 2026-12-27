/*
 * FrostPom — la lista de módulos que index.html pide por adelantado (<link rel="modulepreload">).
 *
 * Sin la lista, el navegador descubre los archivos JS en fila: baja main.js, ve qué importa, baja esos,
 * ve qué importan… y cada vuelta espera a la red. Con la lista los pide todos juntos.
 *
 * Uso: node tools/precarga.mjs   (después de agregar o quitar un archivo JS que se importe al arrancar)
 * Una prueba (tests/aurora.test.js) avisa si la lista quedó vieja.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const START = '  <!-- precarga: la escribe tools/precarga.mjs -->\n';
const END = '  <!-- /precarga -->\n';

/** Todos los módulos que se importan al arrancar desde js/main.js (los import() dinámicos no cuentan). */
export function startupModules(entry = 'js/main.js') {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(join(ROOT, file), 'utf8');
    for (const [, spec] of code.matchAll(/^(?:import|export)\s(?:[^'"`;]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)) {
      visit(posix.join(posix.dirname(file), spec));
    }
  };
  visit(entry);
  seen.delete(entry); // main.js ya está en su <script>
  return [...seen].sort();
}

export const preloadBlock = () => START + startupModules().map((f) => `  <link rel="modulepreload" href="${f}">\n`).join('') + END;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = join(ROOT, 'index.html');
  const html = readFileSync(file, 'utf8');
  const from = html.indexOf(START);
  const to = html.indexOf(END);
  if (from < 0 || to < 0) throw new Error('index.html no tiene las marcas de la precarga');
  writeFileSync(file, html.slice(0, from) + preloadBlock() + html.slice(to + END.length));
  console.log(`[OK] ${startupModules().length} módulos en la precarga de index.html`);
}
