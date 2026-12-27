"""
FrostPom v6.0.0 — la luz del iglú queda siempre centrada en su entrada.
Uso: python tests/e2e_iglu.py http://localhost:8000/

En Windows la barra de desplazamiento ocupa sitio: al aparecer o desaparecer cambia el ancho del paisaje sin que la
ventana avise. El dibujo se volvía a centrar solo y lo que se mueve encima (la luz, la fogata) se quedaba atrás.
"""
import os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
fails = []


def check(ok, name):
    print(('OK    ' if ok else 'FALLA ') + name)
    if not ok:
        fails.append(name)


DESVIO = """() => {
  const c = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return [b.left + b.width / 2, b.bottom]; };
  const [a, b] = [c('.sc-igloo image'), c('.sc-igloo-glow')];
  return [innerWidth - document.documentElement.clientWidth, b[0] - a[0], (b[1] - a[1])];
}"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'), ignore_default_args=['--hide-scrollbars'])
    for w, h in ((1272, 700), (1440, 900), (393, 852)):
        pg = b.new_page(viewport={'width': w, 'height': h}, color_scheme='dark')
        pg.route('**/*supabase*/**', lambda r: r.abort())
        pg.goto(URL); pg.wait_for_selector('.sc-igloo-glow', state='attached'); pg.wait_for_timeout(500)
        vistos = set()
        for alto in ('10px', '3000px', '10px'):  # sin barra, con barra y otra vez sin ella
            pg.evaluate("""(alto) => { const d = document.documentElement.style; d.overflowY = alto === '10px' ? 'hidden' : 'scroll'; d.scrollbarGutter = 'auto'; }""", alto)
            pg.evaluate('() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')  # ya se pintó con el ancho nuevo
            barra, dx, dy = pg.evaluate(DESVIO)
            vistos.add(barra > 0)
            check(abs(dx) < 0.6, f'{w}x{h}, barra de {barra} px: la luz está centrada en la entrada (desvío {dx:.2f} px)')
        check(vistos == {True, False}, f'{w}x{h}: se probó con barra y sin barra')
        pg.close()
    b.close()

print('\nTodo bien.' if not fails else f'\n{len(fails)} fallo(s).')
sys.exit(1 if fails else 0)
