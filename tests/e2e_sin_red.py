"""
FrostPom — la app con mala señal, sin internet y justo después de publicar una versión nueva.
Levanta su propio servidor (no hace falta http.server) con una COPIA de la app, para poder apagarlo,
volverlo lento o "publicar" otra versión.

Uso:  python tests/e2e_sin_red.py
"""
import functools, http.server, os, re, shutil, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
results = []


def check(cond, msg):
    results.append((bool(cond), msg))
    print(('OK   ' if cond else 'FALLA') + ' ' + msg)


WEB = tempfile.mkdtemp(prefix='frostpom-sin-red-')
for d in ('js', 'css', 'assets', 'logos'):
    shutil.copytree(os.path.join(ROOT, d), os.path.join(WEB, d))
for f in os.listdir(ROOT):
    if f.endswith('.html') or f in ('manifest.webmanifest', 'service-worker.js'):
        shutil.copy(os.path.join(ROOT, f), WEB)

NET = {'hang': False}
free = threading.Event(); free.set()


class Server(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

    def end_headers(self):
        self.send_header('Cache-Control', 'max-age=600')  # como GitHub Pages
        super().end_headers()

    def do_GET(self):
        if NET['hang']:
            free.wait(60)  # hay señal, pero no llega nada
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Server, directory=WEB))
srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_address[1]}/'
READY = "() => document.documentElement.classList.contains('is-ready')"
ACTIVE = """async () => { const r = await navigator.serviceWorker.getRegistration();
  return !!(r && r.active && r.active.state === 'activated' && !r.installing && !r.waiting && navigator.serviceWorker.controller); }"""


def edit(path, old, new):
    p = os.path.join(WEB, path)
    s = open(p, encoding='utf8').read()
    assert old in s, f'{path}: no está «{old}»'
    open(p, 'w', encoding='utf8').write(s.replace(old, new, 1))


def publish(n):
    """Publica una versión: cambia un poco el HTML, un CSS y la versión del service worker."""
    html = open(os.path.join(WEB, 'index.html'), encoding='utf8').read()
    html = re.sub(r'<html( data-v="\d+")?', f'<html data-v="{n}"', html, count=1)
    open(os.path.join(WEB, 'index.html'), 'w', encoding='utf8').write(html)
    css = os.path.join(WEB, 'css', 'editorial.css')
    s = re.sub(r'\n:root\{--prueba-v:\d+\}', '', open(css, encoding='utf8').read())
    open(css, 'w', encoding='utf8').write(s + f'\n:root{{--prueba-v:{n}}}')
    sw = os.path.join(WEB, 'service-worker.js')
    s = re.sub(r"const VERSION = '[^']+'", f"const VERSION = 'prueba-{n}'", open(sw, encoding='utf8').read())
    open(sw, 'w', encoding='utf8').write(s)


def versions(pg):
    return pg.evaluate("() => [document.documentElement.dataset.v, getComputedStyle(document.documentElement).getPropertyValue('--prueba-v').trim()]")


def until(pg, js, secs=40):
    """Espera a que una función async de la página dé verdadero."""
    end = time.time() + secs
    while time.time() < end:
        if pg.evaluate(js):
            return True
        pg.wait_for_timeout(200)
    return False


def open_app(pg, path='', wait=20000):
    t = time.time()
    try:
        pg.goto(URL + path, wait_until='commit', timeout=wait)
        pg.wait_for_function(READY, timeout=wait)
        return time.time() - t
    except Exception:
        return None


with sync_playwright() as p:
    browser = p.chromium.launch(**({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
    ctx = browser.new_context(viewport={'width': 412, 'height': 900}, locale='es-CO')
    ctx.route(re.compile(r'supabase\.co|cloudflare\.com'), lambda r: r.abort())
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    publish(1)
    check(open_app(pg) is not None, 'la primera visita abre')
    check(until(pg, ACTIVE), 'la app queda guardada para usarla sin internet')

    # 1. Señal sin datos: el servidor acepta la conexión y nunca contesta
    NET['hang'] = True; free.clear()
    t = open_app(pg)
    check(t is not None and t < 5, f'con señal pero sin datos, la app abre enseguida ({"nunca" if t is None else f"{t:.1f} s"})')
    t = open_app(pg, '?code=abcdefgh12345678')
    check(t is not None and t < 5, 'también al volver de «Continuar con Google» (?code=…)')
    t0 = time.time(); pg.goto(URL + 'privacidad.html', wait_until='commit', timeout=20000); t = time.time() - t0
    check(t < 6 and 'rivacidad' in pg.inner_text('h1'), f'la política de privacidad espera 3 s a la red y muestra la guardada ({t:.1f} s)')
    NET['hang'] = False; free.set()

    # 2. Se publica una versión nueva: nunca se mezclan los archivos de las dos
    pg.goto('about:blank')
    publish(2)
    open_app(pg)
    v = versions(pg)
    check(v == ['1', '1'], f'justo después de publicar, abre completa la versión que ya tenía {v}')
    check(until(pg, "async () => (await caches.keys()).join() === 'frostpom-prueba-2'"), 'la versión nueva se descarga sola, detrás')
    open_app(pg)
    v = versions(pg)
    check(v == ['2', '2'], f'a la siguiente visita, completa la versión nueva (aunque la vieja siga en la copia de 10 min del navegador) {v}')

    # 3. Sin internet del todo
    ctx.set_offline(True)
    srv.shutdown(); srv.server_close()
    for r in ('', '#/progreso', '#/perfil', '#/ajustes', 'index.html'):
        check(open_app(pg, r) is not None, f'sin internet abre /{r}')
    pg.goto(URL + 'terminos.html'); check('rminos' in pg.inner_text('h1'), 'sin internet abren los términos')
    check(not errs, 'sin errores' + (': ' + ' | '.join(errs[:3]) if errs else ''))
    browser.close()

shutil.rmtree(WEB, ignore_errors=True)
bad = [m for ok, m in results if not ok]
print(f'\n{len(results) - len(bad)} de {len(results)} bien.' + (f' {len(bad)} fallas.' if bad else ''))
sys.exit(1 if bad else 0)
