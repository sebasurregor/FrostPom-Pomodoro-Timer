/*
 * FrostPom — sirve dist/ en tu computador igual que Cloudflare Pages: con los encabezados de _headers,
 * comprimida y sin ".html" en las direcciones (/privacidad.html lleva a /privacidad).
 * Sirve para comprobar los encabezados antes de publicar:
 *     npm run publicar && npm run publicar:ver
 *     curl -I http://localhost:8010/
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.argv[2]) || 8010;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };

/** _headers → [{ path, headers }]. Solo rutas exactas y con * al final (lo que usa FrostPom). */
export function parseHeaders(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) rules.push({ path: line.trim(), headers: {} });
    else { const at = line.indexOf(':'); rules.at(-1).headers[line.slice(0, at).trim()] = line.slice(at + 1).trim(); }
  }
  return rules;
}
const matches = (rule, path) => (rule.endsWith('*') ? path.startsWith(rule.slice(0, -1)) : rule === path);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rules = parseHeaders(readFileSync(join(ROOT, '_headers'), 'utf8'));
  createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = decodeURIComponent(url.pathname);
    const headers = Object.assign({ 'Cache-Control': 'public, max-age=0, must-revalidate' }, ...rules.filter((r) => matches(r.path, path)).map((r) => r.headers));
    if (path.endsWith('.html') && path !== '/404.html') {
      res.writeHead(308, { ...headers, Location: path.replace(/(index)?\.html$/, '') + url.search }).end();
      return;
    }
    let file = join(ROOT, normalize(path === '/' ? '/index.html' : path));
    if (!existsSync(file) && existsSync(`${file}.html`)) file += '.html';
    const ok = file.startsWith(ROOT) && path !== '/_headers' && existsSync(file) && statSync(file).isFile();
    if (!ok) file = join(ROOT, '404.html');
    let body = readFileSync(file);
    headers['Content-Type'] = TYPES[extname(file)] || 'application/octet-stream';
    if (/gzip/.test(req.headers['accept-encoding'] || '') && /\.(html|js|css|svg|webmanifest)$/.test(file)) { body = gzipSync(body); headers['Content-Encoding'] = 'gzip'; }
    res.writeHead(ok ? 200 : 404, headers).end(req.method === 'HEAD' ? undefined : body);
  }).listen(PORT, '127.0.0.1', () => console.log(`FrostPom publicada en http://localhost:${PORT}/ (Ctrl + C para cerrar)`));
}
