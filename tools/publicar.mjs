/*
 * FrostPom — (v6.0.0, auditoría P09) arma la carpeta dist/, que es lo que se publica en la web.
 *
 * El código se sigue escribiendo y probando como siempre, archivo por archivo y sin compilar. Esto solo
 * lo empaqueta al publicar: los ~70 módulos de JavaScript del arranque quedan en uno, las 8 hojas de
 * estilo en una, y todo sin comentarios ni espacios. En la primera visita se baja mucho menos y en menos
 * viajes. También pone _headers (los encabezados de seguridad) para Cloudflare Pages o Netlify.
 *
 * Uso: npm run publicar        (deja dist/; no toca nada más)
 *      npm run publicar:ver    (la sirve en http://localhost:8010 con sus encabezados)
 * En GitHub lo corre solo .github/workflows/publicar.yml. Guía: docs/PUBLICAR.md
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['privacidad.html', 'normas.html', 'terminos.html', 'eliminar-cuenta.html'];
// Lo que se pide aparte, solo cuando hace falta: sigue en su propio archivo y en la misma ruta.
const ALONE_JS = ['js/i18n-en.js', 'js/ui/snow-worker.js'];
const ALONE_CSS = ['css/pip.css', 'css/legal.css'];

const read = (f) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
/** Cambia un trozo que TIENE que estar: si no está, se detiene (mejor eso que publicar algo a medias). */
function swap(text, find, put, what) {
  const out = text.replace(find, put);
  if (out === text) throw new Error(`No encontré ${what}: revisa tools/publicar.mjs`);
  return out;
}

/** Las hojas de estilo de index.html, en su orden. */
export const styles = (html) => [...html.matchAll(/^ *<link rel="stylesheet" href="([^"]+)">\n/gm)].map((m) => m[1]);

export async function publicar(OUT = join(ROOT, 'dist')) {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const write = (f, text) => { mkdirSync(dirname(join(OUT, f)), { recursive: true }); writeFileSync(join(OUT, f), text); };
  for (const f of [...PAGES, 'manifest.webmanifest', '_headers']) write(f, read(f));
  write('.nojekyll', '');
  cpSync(join(ROOT, 'assets'), join(OUT, 'assets'), { recursive: true });

  // El JavaScript del arranque, en js/main.js (la misma ruta, así los import() de idiomas siguen sirviendo)
  const { metafile } = await build({
    absWorkingDir: ROOT,
    entryPoints: ['js/main.js'],
    outfile: join(OUT, 'js/main.js'),
    bundle: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'none', logLevel: 'warning', metafile: true,
    plugins: [{
      name: 'aparte', // Capacitor solo se usa dentro de la app de Android: en la web no se empaqueta
      setup: (b) => b.onResolve({ filter: /vendor\/capacitor-core\.js$/ }, () => ({ path: './vendor/capacitor-core.js', external: true })),
    }],
  });
  // Un import() de un archivo que ya va en el paquete lo vuelve "perezoso", y con el await de i18n.js la app se
  // quedaba para siempre en la pantalla de carga, sin ningún error. Se usa un import normal.
  for (const [file, info] of Object.entries(metafile.inputs)) {
    const bad = info.imports.find((i) => i.kind === 'dynamic-import' && !i.external);
    if (bad) throw new Error(`${file} usa import('${bad.original}'): cámbialo por un import normal al principio del archivo`);
  }
  cpSync(join(ROOT, 'js/vendor'), join(OUT, 'js/vendor'), { recursive: true });
  const small = async (f, loader) => write(f, (await transform(read(f), { loader, minify: true, legalComments: 'none' })).code);
  const langs = readdirSync(join(ROOT, 'js/i18n')).filter((f) => f.endsWith('.js')).map((f) => `js/i18n/${f}`);
  await Promise.all([...ALONE_JS, ...langs].map((f) => small(f, 'js')));
  await Promise.all(ALONE_CSS.map((f) => small(f, 'css')));

  // Los estilos, uno detrás del otro en el mismo orden (están en la misma carpeta: sus rutas no cambian)
  let html = read('index.html');
  const sheets = styles(html);
  if (sheets.some((f) => dirname(f) !== 'css')) throw new Error('Una hoja de estilo no está en css/: sus rutas cambiarían');
  write('css/app.css', (await transform(sheets.map(read).join('\n'), { loader: 'css', minify: true, legalComments: 'none' })).code);

  html = swap(html, `  <link rel="stylesheet" href="${sheets[0]}">\n`, '  <link rel="stylesheet" href="css/app.css">\n', 'la primera hoja de estilo');
  for (const f of sheets.slice(1)) html = swap(html, `  <link rel="stylesheet" href="${f}">\n`, '', f);
  html = swap(html, / *<!-- precarga:[\s\S]*?<!-- \/precarga -->\n/, '', 'la lista de precarga');
  write('index.html', html);

  // El service worker: la misma lista, sin los archivos que ahora van dentro del paquete. Su versión lleva
  // la huella de lo guardado: si algo cambió, el navegador se entera solo.
  let sw = read('service-worker.js');
  const gone = (f) => (f.startsWith('js/') && f !== 'js/main.js' && !ALONE_JS.includes(f)) || sheets.includes(f);
  sw = sw.replace(/'\.\/([^']+\.(?:js|css))',?/g, (all, f) => (gone(f) ? '' : all));
  sw = swap(sw, 'const PRECACHE = [', "const PRECACHE = [\n  './css/app.css',", 'la lista del service worker');
  const list = [...sw.slice(sw.indexOf('const PRECACHE'), sw.indexOf('];', sw.indexOf('const PRECACHE'))).matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  const hash = createHash('sha256');
  for (const f of list) {
    if (!existsSync(join(OUT, f))) throw new Error(`El service worker guarda ${f}, que no está en dist/`);
    hash.update(f).update(readFileSync(join(OUT, f)));
  }
  // La huella de cada archivo que la app puede guardar, para que al actualizar solo se baje lo que cambió. Las
  // banderas no: son 215, pesan muy poco y se guardan al verlas.
  const print = (f) => createHash('sha256').update(readFileSync(join(OUT, f))).digest('hex').slice(0, 16);
  const all = readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => relative(OUT, join(e.parentPath, e.name)).split(sep).join('/'))
    .filter((f) => list.includes(f) || (/^(assets|js|css)\//.test(f) && !/^assets\/(flags|screenshots)\//.test(f)));
  const hashes = Object.fromEntries([['./', print('index.html')], ...all.sort().map((f) => [`./${f}`, print(f)])]);
  sw = swap(sw, 'const HASHES = {};', `const HASHES = ${JSON.stringify(hashes)};`, 'las huellas del service worker');
  sw = swap(sw, /const VERSION = '([^']+)'/, (all, v) => `const VERSION = '${v}+${hash.digest('hex').slice(0, 10)}'`, 'la versión del service worker');
  write('service-worker.js', (await transform(sw, { loader: 'js', minify: true, legalComments: 'none' })).code);

  // Una dirección que no existe (sin esto, Cloudflare Pages respondería con la app)
  const url = /publicUrl: '([^']+)'/.exec(read('js/config.js'))[1];
  write('404.html', `<!doctype html>\n<html lang="es">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>FrostPom</title></head>\n<body><p>Esta página no existe. <a href="${url}">Abrir FrostPom</a></p>\n<p lang="en">This page doesn’t exist. <a href="${url}">Open FrostPom</a></p></body>\n</html>\n`);
  return OUT;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = await publicar();
  const kb = (f) => `${Math.round(statSync(join(out, f)).size / 1024)} KB`;
  console.log(`[OK] dist/ lista: js/main.js ${kb('js/main.js')}, css/app.css ${kb('css/app.css')}`);
}
