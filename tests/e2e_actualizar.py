"""
FrostPom v6.0.0 — al publicar una versión nueva, cada persona baja solo lo que cambió.
Uso: npm run publicar && python tests/e2e_actualizar.py

Antes, cada versión volvía a bajar todo lo guardado (más de 4 MB, sobre todo sonidos y dibujos iguales), porque GitHub
Pages cambia la etiqueta de TODOS los archivos en cada publicación. Aquí se publican dos versiones en un servidor de
mentira que hace lo mismo y se cuentan los bytes. También se comprueba que lo guardado es exactamente lo publicado, que
una copia dañada se vuelve a bajar y que tu idioma sigue disponible sin conexión después de actualizar.
"""
import gzip, hashlib, os, re, shutil, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = sys.argv[1] if len(sys.argv) > 1 and os.path.isdir(sys.argv[1]) else os.path.join(ROOT, 'dist')
WEB = os.path.join(tempfile.mkdtemp(prefix='frostpom-act-'), 'web')
shutil.copytree(DIST, WEB)
fails, log, state = [], [], {'deploy': 1, 'corta': None}
TIPOS = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png',
         '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json'}


def check(ok, name):
    print(('OK    ' if ok else 'FALLA ') + name)
    if not ok:
        fails.append(name)


class Pages(BaseHTTPRequestHandler):
    """Como GitHub Pages: comprime el texto y cambia todas las etiquetas (ETag) en cada publicación."""
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = self.path.split('?')[0]
        f = os.path.join(WEB, 'index.html' if path == '/' else path.lstrip('/'))
        ext = os.path.splitext(f)[1]
        ok = os.path.isfile(f) and path != state['corta']
        body = open(f, 'rb').read() if ok else b''
        tag = f'"{state["deploy"]}-{len(body)}"'
        same = ok and self.headers.get('If-None-Match') == tag
        zipped = ok and ext in ('.html', '.js', '.css', '.svg', '.webmanifest')
        if zipped:
            body = gzip.compress(body, 6)
        if same:
            body = b''
        log.append((path, len(body)))
        self.send_response(304 if same else 200 if ok else 404)
        self.send_header('ETag', tag)
        self.send_header('Cache-Control', 'max-age=600')
        if zipped and not same:
            self.send_header('Content-Encoding', 'gzip')
        self.send_header('Content-Type', TIPOS.get(ext, 'text/plain'))
        if not same:
            self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def huella(f):
    return hashlib.sha256(open(os.path.join(WEB, f), 'rb').read()).hexdigest()


def publicar(n):
    """Una versión nueva con dos archivos distintos (como haría tools/publicar.mjs)."""
    state['deploy'] = n
    sw = open(os.path.join(WEB, 'service-worker.js'), encoding='utf8').read()
    for f in ('js/main.js', 'js/i18n/de.js'):
        old = huella(f)[:16]
        with open(os.path.join(WEB, f), 'a', encoding='utf8') as h:
            h.write(f'\n/* v{n} */')
        sw = sw.replace(old, huella(f)[:16])
    sw = re.sub(r'(VERSION="[^"+]+\+)[^"]+', rf'\g<1>prueba{n}', sw)
    open(os.path.join(WEB, 'service-worker.js'), 'w', encoding='utf8').write(sw)


srv = ThreadingHTTPServer(('127.0.0.1', 0), Pages)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/'
ESPERA = """async () => { const r = await navigator.serviceWorker.register('/service-worker.js'); await r.update().catch(() => {});
  for (let i = 0; i < 300; i++) { if (r.active && r.active.state === 'activated' && !r.installing && !r.waiting) return (await caches.keys()).filter((k) => k.startsWith('frostpom')); await new Promise((k) => setTimeout(k, 100)); }
  return null; }"""
GUARDADO = """async () => { const out = {}; const k = (await caches.keys()).find((x) => x.startsWith('frostpom')); const c = await caches.open(k);
  for (const r of await c.keys()) { const b = await (await c.match(r)).arrayBuffer(); const h = await crypto.subtle.digest('SHA-256', b);
    out[new URL(r.url).pathname] = [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join(''); } return out; }"""


def bytes_de(pg):
    log.clear()
    keys = pg.evaluate(ESPERA)
    pedidos = [x for x in log if x[0] != '/service-worker.js']
    return keys, pedidos, sum(n for _, n in pedidos)


def igual(pg):
    g = pg.evaluate(GUARDADO)
    return g, [p for p, h in g.items() if h != huella('index.html' if p == '/' else p.lstrip('/'))]


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'))
    pg = b.new_page()
    # 404.html: una página del sitio que no carga la app (aquí solo interesa el service worker)
    pg.goto(URL + '404.html')
    keys, pedidos, primera = bytes_de(pg)
    g, malos = igual(pg)
    check(len(keys or []) == 1 and len(g) > 100 and not malos, f'la primera vez se guarda todo ({len(g)} archivos, {primera // 1024} KB)')
    # Usa la app en alemán y con las olas: esos dos archivos se guardan al pedirlos
    pg.reload()
    pg.evaluate("() => Promise.all(['/js/i18n/de.js', '/assets/sounds/olas.mp3'].map((u) => fetch(u).then((r) => r.arrayBuffer())))"); pg.wait_for_timeout(300)

    publicar(2)
    keys, pedidos, bajado = bytes_de(pg)
    g, malos = igual(pg)
    print(f'      actualizar: {len(pedidos)} archivos, {bajado / 1024:.0f} KB (primera vez: {primera / 1024:.0f} KB)')
    check(sorted(u for u, _ in pedidos) == ['/js/i18n/de.js', '/js/main.js'], 'al actualizar solo se piden los archivos que cambiaron')
    check(bajado < primera * 0.1, 'y se baja menos de la décima parte')
    check(len(keys or []) == 1 and len(g) > 100 and not malos, 'todo lo guardado es exactamente lo publicado' + (f': {malos[:3]}' if malos else ''))
    srv_ok = '/js/i18n/de.js' in g and '/assets/sounds/olas.mp3' in g
    check(srv_ok, 'tu idioma y tu sonido siguen guardados: después de actualizar funcionan sin conexión')

    # Una copia dañada no se hereda
    pg.evaluate("""async () => { const k = (await caches.keys()).find((x) => x.startsWith('frostpom')); const c = await caches.open(k);
      await c.put('./css/app.css', new Response('dañado', { headers: { 'Content-Type': 'text/css' } })); }""")
    publicar(3)
    _, pedidos, _ = bytes_de(pg)
    _, malos = igual(pg)
    check('/css/app.css' in [u for u, _ in pedidos] and not malos, 'una copia dañada se vuelve a bajar')

    # Si falta un archivo, no se instala nada y sigue la versión que había
    antes = pg.evaluate('caches.keys()')
    state['corta'] = '/js/main.js'
    publicar(4)
    pg.evaluate("async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); for (let i = 0; i < 100 && r.installing; i++) await new Promise((k) => setTimeout(k, 100)); }")
    g = pg.evaluate("async (k) => (await (await caches.open(k)).keys()).length", antes[0])
    check(g > 100 and pg.evaluate("async () => !!(await navigator.serviceWorker.getRegistration()).active"), 'si una descarga falla, sigue la versión anterior completa')
    b.close()
srv.shutdown()
shutil.rmtree(os.path.dirname(WEB), ignore_errors=True)
print('\nTodo bien.' if not fails else f'\n{len(fails)} fallo(s).')
sys.exit(1 if fails else 0)
