"""
FrostPom (v5.0.0) — accesibilidad con axe-core (las reglas WCAG 2.0, 2.1 y 2.2 AA y las buenas prácticas).

Revisa las mismas pantallas que tests/visual.py (registro, Enfocar, la bandeja, las ventanas, Progreso,
Ranking, Perfil, Ajustes y los diálogos) y las páginas legales, en celular y computador, en tema claro
y oscuro, y en español e inglés. Falla si axe encuentra cualquier problema: contraste, etiquetas,
nombres de botones, texto alternativo, estructura, etc. Guía: docs/LANZAMIENTO-LEGAL.md (puntos 10 a 14).

Necesita axe-core (ya está en package.json): npm install
Uso (con la app servida: python -m http.server 8000):
    python tests/e2e_accesibilidad.py http://localhost:8000/
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import visual as V
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
AXE = os.path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js')
if not os.path.exists(AXE):
    print('Falta axe-core: corre «npm install» en la carpeta del proyecto.')
    sys.exit(1)
AXE_JS = open(AXE, encoding='utf-8').read()
REGLAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']
CORRER = """async (reglas) => {
  const r = await axe.run(document, { runOnly: { type: 'tag', values: reglas } });
  return r.violations.map((v) => ({ id: v.id, help: v.help,
    nodes: v.nodes.map((n) => n.target.join(' ') + ' → ' + ((n.any.concat(n.all, n.none)[0] || {}).message || '')) }));
}"""
problemas = []   # (dónde, regla, ayuda, elementos)
revisadas = []


def auditar(pg, donde):
    if not pg.evaluate('() => !!window.axe'):
        pg.evaluate(AXE_JS)
    revisadas.append(donde)
    for v in pg.evaluate(CORRER, REGLAS):
        problemas.append((donde, v['id'], v['help'], v['nodes']))


class Auditor(V.Fotos):
    """Las pantallas de tests/visual.py, pero en vez de tomar la foto se revisan con axe."""
    def foto(self, pantalla, completa=False):
        auditar(self.pg, f'{self.nombre}/{pantalla}')


def celebraciones(f):
    """(v6.0.0) Aurora · Fase 8: las celebraciones a pantalla completa (racha, rango, sesión completada)."""
    f.abrir(V.semilla(f.tema), sesion={'st2_unlocked': '1'}, local={'st2_board': V.TABLERO_UNIDO}, servidor=V.en_el_ranking)
    for nombre, js in [
        ('racha', "import('./js/ui/streak.js').then(m => m.showStreakLit({ days: 1, first: true }))"),
        ('racha-hito', "import('./js/ui/streak.js').then(m => m.showStreakLit({ days: 10, milestone: true }))"),
        ('rango', "Promise.all([import('./js/ui/celebrations.js'), import('./js/game.js')]).then(([c, G]) => c.play([{ type: 'rankup', from: G.rankForXp(900), to: G.rankForXp(6000), gems: 20 }]))"),
        ('sesion-completada', "import('./js/ui/session-done.js').then(m => m.sessionDone({ actualSec: 1500, mode: 'study' }, { reward: { xp: 28 } }, { breakMin: 5 }))"),
        # (v6.0.0) Las propuestas aprobadas: cofre, personalizar, aviso de notificaciones, widget y precios
        ('cofre-oferta', "import('./js/ui/chest.js').then(m => m.openChestFlow())"),
        ('cofre', "import('./js/ui/chest.js').then(m => m.chestCeremony({ id: 'epico', gems: 60 }))"),
        ('personalizar', "import('./js/ui/keypad.js').then(m => m.keypadDialog())"),
        ('aviso-notificaciones', "import('./js/ui/notify-ask.js').then(m => m.askNotificationsCard())"),
        ('widget', "import('./js/ui/welcome.js').then(m => m.widgetTour())"),
        ('precios', "import('./js/ui/premium.js').then(m => m.premiumDialog())"),
    ]:
        f.pg.evaluate('() => { ' + js + '; }')
        f.pg.wait_for_timeout(9000 if nombre in ('cofre', 'widget') else 3200)
        f.foto(f'celebracion-{nombre}')
        f.pg.evaluate("() => { const d = document.getElementById('dlg'); if (d.open) d.close('x'); }")
        f.pg.wait_for_timeout(400)


class Args:
    update = False
    pantalla = ''


with sync_playwright() as p:
    browser = p.chromium.launch(**({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
    _new_context = browser.new_context
    # La política de seguridad (CSP) de la app no deja correr scripts de afuera: solo en la prueba
    browser.new_context = lambda **kw: _new_context(bypass_csp=True, **kw)
    configs = [(('cel-412', 412, 915, True), ('claro', 'light'), 'es'),
               (('cel-412', 412, 915, True), ('oscuro', 'dark'), 'es'),
               (('escritorio', 1366, 768, False), ('claro', 'light'), 'en')]
    # TRAMO=0, 1 o 2 revisa una sola de las tres, para correrlas a la vez (la revisión completa pasa de 15 minutos)
    if os.environ.get('TRAMO'):
        configs = [configs[int(os.environ['TRAMO'])]]
    for tamano, tema, idioma in configs:
        f = Auditor(browser, URL, tamano, tema, idioma, Args())
        for grupo, _ in V.GRUPOS:
            grupo(f)
        celebraciones(f)
        f.cerrar()
    # Las páginas legales (fuera de la app)
    ctx = browser.new_context(viewport={'width': 412, 'height': 915})
    pg = ctx.new_page()
    for pagina in ['privacidad.html', 'terminos.html', 'normas.html', 'eliminar-cuenta.html']:
        pg.goto(URL + pagina)
        pg.wait_for_timeout(300)
        auditar(pg, pagina)
    ctx.close()
    browser.close()

for donde, regla, ayuda, nodos in problemas:
    print(f'FALLA {donde}: {regla} ({ayuda})')
    for n in nodos[:4]:
        print(f'        {n[:220]}')
print()
print(f'{len(revisadas)} pantallas revisadas con axe-core; {len(problemas)} con problemas.')
print('Todo bien.' if not problemas else f'{len(problemas)} fallas.')
sys.exit(1 if problemas else 0)
