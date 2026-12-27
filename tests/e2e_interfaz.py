"""
FrostPom v6.0.0 — los siete ajustes de interfaz de diciembre de 2026.
Uso: python tests/e2e_interfaz.py http://localhost:8000/ [carpeta para las capturas]

1. La fábrica se asienta en la montaña, por encima del hielo, y el humo sale de su chimenea.
2. «Tu cuenta» en dos columnas en el computador.
3. Cada beneficio de Premium lleva su color, también «Sin anuncios de pantalla completa».
4. La bienvenida a Premium sin barra blanca ni desplazamiento de más.
5. Los rayos giran detrás del cofre y de la mascota.
6. La llama de la racha se mueve (y la apagada no).
7. El reflejo de Premium pasa una sola vez al entrar con el mouse.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _red_aislada  # noqa: F401
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True)
fails = []


def check(ok, name):
    print(('OK    ' if ok else 'FALLA ') + name)
    if not ok:
        fails.append(name)


SEED = """([dias, theme, premium, prefs]) => {
  const key = (off) => { const d = new Date(); d.setDate(d.getDate() - off); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const daily = {};
  for (const off of dias) daily[key(off)] = { studySec: 3600, creditedSec: 3600, sessions: 2, partials: 0, breaks: 1, xp: 60, noPauseSessions: 1, frozen: 0 };
  localStorage.clear();
  localStorage.setItem('st2_state', JSON.stringify({ v: 4, createdAt: new Date(Date.now() - 40 * 864e5).toISOString(),
    profile: { nick: 'pingu_qa', avatar: '🐧', companion: 'pinguino', country: 'CO', onboarded: true },
    premium: premium || {}, progress: { xp: 300, gems: 50, gifted: [] }, daily, settings: { reduceMotion: false, theme } }));
  sessionStorage.setItem('st2_acc_later', '1');
  localStorage.setItem('st2_motion_hint', '1');
  localStorage.setItem('st2_board', JSON.stringify({ asked: true, noticed: true }));
  localStorage.setItem('st2_perf', 'full');
  for (const [k, v] of Object.entries(prefs || {})) localStorage.setItem(k, v);
}"""


def abrir(b, w=1440, h=900, dias=(), theme='dark', premium=None, prefs=None, ruta='#/enfocar', **kw):
    kw.setdefault('locale', 'es-CO')
    ctx = b.new_context(viewport={'width': w, 'height': h}, service_workers='block', **kw)
    ctx.route('**/*supabase*/**', lambda r: r.abort())
    pg = ctx.new_page()
    pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    pg.goto(URL + ruta); pg.wait_for_selector('html.is-ready')
    pg.evaluate(SEED, [list(dias), theme, premium, prefs]); pg.reload(); pg.wait_for_selector('html.is-ready')
    pg.wait_for_timeout(500)
    for _ in range(4):
        if not pg.evaluate("document.getElementById('dlg').open"):
            break
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    return pg


def foto(pg, name, **kw):
    if SHOTS:
        pg.screenshot(path=os.path.join(SHOTS, f'{name}.png'), **kw)


# ---------- 1. Fábrica ----------
FABRICA = """() => {
  const r = (q) => document.querySelector(q).getBoundingClientRect();
  const f = r('.sc-factory image'), t = r('.sc-terrace'), nieve = r('.sc-snowfield'), oso = r('.sc-roast');
  // el humo, en el primer instante de su ciclo
  const humo = [...document.querySelectorAll('.sc-puff')].map((p) => {
    const a = p.getAnimations()[0]; if (!a) return null;
    a.pause(); a.currentTime = -(a.effect.getTiming().delay < 0 ? -a.effect.getTiming().delay : 0) + 0; a.effect.updateTiming({ delay: 0 }); a.currentTime = 0;
    const b = p.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];
  });
  return { f: [f.left, f.top, f.width, f.height], pie: f.bottom, terraza: [t.left, t.right, t.top, t.bottom], nieve: nieve.top, oso: oso.top,
    ve: Number(getComputedStyle(document.querySelector('.scenery__svg .sc-factory')).opacity),
    chimenea: [f.left + f.width * 0.756, f.top], humo, limpio: null };
}"""


def fabrica(b):
    for w, h in ((1440, 900), (1366, 768), (393, 852), (852, 393), (768, 1024)):
        pg = abrir(b, w, h)
        pg.evaluate("import('./js/ui/scenery.js').then((m) => { m.setHealth(0.05, 'critico'); m.setPhase('night'); })"); pg.wait_for_timeout(2700)
        foto(pg, f'1-fabrica-{w}x{h}')
        v = pg.evaluate(FABRICA)
        z = v['f'][3] / 97
        check(v['terraza'][2] < v['pie'] < v['terraza'][3], f"{w}x{h}: el pie de la fábrica queda detrás de la terraza ({v['pie']:.0f} entre {v['terraza'][2]:.0f} y {v['terraza'][3]:.0f})")
        check(v['terraza'][0] < v['f'][0] and v['f'][0] + v['f'][2] < v['terraza'][1], f'{w}x{h}: la terraza la sostiene a todo lo ancho')
        check(v['pie'] < v['nieve'] - 20 * z, f"{w}x{h}: por encima del hielo ({v['nieve'] - v['pie']:.0f} px)")
        check(abs(v['f'][2] / v['f'][3] - 150 / 134.6) < 0.02, f'{w}x{h}: sin aplastarse')
        check(v['ve'] == 1, f'{w}x{h}: con contaminación se ve sólida')
        check(all(p and abs(p[0] - v['chimenea'][0]) <= 2 and abs(p[1] - v['chimenea'][1]) <= 2 for p in v['humo']), f"{w}x{h}: el humo nace en la chimenea")
        # al cambiar de tamaño o con la barra de desplazamiento sigue pegada al relieve
        pg.set_viewport_size({'width': h, 'height': w}); pg.evaluate("document.documentElement.style.overflowY = 'scroll'"); pg.wait_for_timeout(400)
        u = pg.evaluate(FABRICA)
        check(u['terraza'][2] < u['pie'] < u['terraza'][3] and u['terraza'][0] < u['f'][0], f'{w}x{h}: al girar sigue en su sitio')
        check(all(abs(p[0] - u['chimenea'][0]) <= 2 and abs(p[1] - u['chimenea'][1]) <= 2 for p in u['humo']), f'{w}x{h}: y el humo con ella')
        pg.evaluate("import('./js/ui/scenery.js').then((m) => m.setHealth(1, 'limpio'))"); pg.wait_for_timeout(2700)
        check(pg.evaluate(FABRICA)['ve'] == 0, f'{w}x{h}: con el polo limpio no hay fábrica')
        pg.context.close()


# ---------- 2. Ajustes ----------
CUENTA = """() => { const r = (id) => { const p = document.getElementById(id).closest('.panel').getBoundingClientRect(); return [p.left, p.top, p.right, p.bottom]; };
  return { cuenta: r('h-cuenta'), region: r('h-region'), acerca: r('h-acerca'), desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    pestanas: (() => { const t = document.querySelector('.set-tabs').getBoundingClientRect(), g = document.querySelector('.settings-grid').getBoundingClientRect(); return t.width ? Math.abs((t.left + t.right) / 2 - (g.left + g.right) / 2) : 0; })(),
    foco: [...document.querySelectorAll('#setColCuenta :is(button, a, select, input)')].filter((e) => e.offsetParent).map((e) => e.id || e.textContent.trim().slice(0, 12)) }; }"""


def ajustes(b):
    for w, h, lang in ((1440, 900, 'es'), (1366, 768, 'de'), (1920, 1080, 'es'), (1000, 800, 'es'), (1440, 900, 'ar'), (999, 800, 'es'), (900, 800, 'de'), (899, 800, 'es'), (393, 852, 'es')):
        for theme in ('dark', 'light') if (w, lang) == (1440, 'es') else ('dark',):
            pg = abrir(b, w, h, theme=theme, prefs={'st2_lang': lang}, ruta='#/ajustes')
            v = pg.evaluate(CUENTA)
            c, r, a = v['cuenta'], v['region'], v['acerca']
            n = f'{w}x{h} {lang} {theme}'
            if w >= 1000:
                izq, der = (r, c) if lang == 'ar' else (c, r)
                check(izq[2] < der[0] and abs(c[1] - r[1]) < 1, f'{n}: cuenta y región, lado a lado y alineadas arriba')
                check(abs((der[0] - izq[2]) - 16) < 1 and abs((c[2] - c[0]) - (r[2] - r[0])) < 1, f'{n}: columnas iguales, separadas 16 px')
                check(abs(a[1] - max(c[3], r[3]) - 16) < 1 and abs((a[2] - a[0]) - (der[2] - izq[0])) < 1 and a[2] - a[0] <= 1080, f'{n}: «Acerca de» abajo, a todo lo ancho')
            else:
                check(c[3] < r[1] and r[3] < a[1], f'{n}: una sola columna')
            check(v['desborde'] <= 0 and v['pestanas'] < 1, f'{n}: nada se sale y las pestañas van centradas')
            foto(pg, f'2-cuenta-{w}x{h}-{lang}-{theme}')
            if (w, lang, theme) == (1440, 'es', 'dark'):
                check(v['foco'].index('accDeleteBtn') < v['foco'].index('setRegion') < v['foco'].index('setLang'), f'{n}: el orden del teclado no cambia')
                pg.click('#setTabReloj'); pg.wait_for_timeout(200)
                check(pg.is_visible('#setColReloj') and not pg.is_visible('#setColCuenta'), f'{n}: «Reloj y sonido» sigue igual')
                pg.click('#setTabCuenta'); pg.wait_for_timeout(200)
                check(pg.evaluate(CUENTA) == v, f'{n}: al volver, todo en el mismo sitio')
                # con las tarjetas de una cuenta en línea (conectar y correo) las de la izquierda quedan juntas
                pg.evaluate("for (const id of ['accCloudRow', 'accMailRow']) document.getElementById(id).hidden = false"); pg.wait_for_timeout(100)
                cajas = pg.evaluate("['h-cuenta', 'h-conectar', 'h-correo'].map((id) => { const r = document.getElementById(id).closest('.panel').getBoundingClientRect(); return [r.top, r.bottom]; })")
                check(all(abs(cajas[i + 1][0] - cajas[i][1] - 16) < 1 for i in (0, 1)), f'{n}: con cuenta en línea, tarjetas a 16 px entre sí')
            pg.context.close()


# ---------- 3, 4 y 5. Premium ----------
PREMIO = """() => {
  const box = document.querySelector('#dlg .dlg__box'), rays = document.querySelector('#dlg .rankup__rays').getBoundingClientRect(), img = document.querySelector('#dlg .prize__art img'), r = img.getBoundingClientRect();
  const dy = img.classList.contains('companion') ? parseFloat(getComputedStyle(img).getPropertyValue('--art-dy')) / 100 * r.height : 0;
  const btn = document.querySelector('#dlg [data-primary]').getBoundingClientRect(), t = document.querySelector('#dlg .rankup__name').getBoundingClientRect(), b = box.getBoundingClientRect();
  return { dx: rays.left + rays.width / 2 - (r.left + r.width / 2), dy: rays.top + rays.height / 2 - (r.top + r.height / 2 - dy), barra: box.offsetWidth - box.clientWidth, sobra: box.scrollHeight - box.clientHeight,
    texto: [t.left, t.top], boton: [btn.left, btn.top], cabe: r.top - dy + 1 >= b.top && btn.bottom <= b.bottom + 1, choca: r.bottom - dy * 0 > document.querySelector('#dlg .rankup__kicker').getBoundingClientRect().top + 1 && dy === 0 };
}"""


def premio(pg, n, normal=True):
    pg.wait_for_timeout(1400)
    ms = []
    for grado in (0, 0.1, 0.37, 0.62, 0.9):
        pg.evaluate("(g) => { const a = document.querySelector('#dlg .rankup__rays').getAnimations()[0]; if (a) { a.pause(); a.currentTime = 40000 * g; } }", grado)
        ms.append(pg.evaluate(PREMIO))
    check(all(abs(m['dx']) <= 2 and abs(m['dy']) <= 2 for m in ms), f"{n}: el centro del giro queda detrás del premio ({max(max(abs(m['dx']), abs(m['dy'])) for m in ms):.2f} px)")
    check(all(m['texto'] == ms[0]['texto'] and m['boton'] == ms[0]['boton'] for m in ms), f'{n}: el texto y los botones no se mueven')
    check(ms[0]['barra'] == 0, f'{n}: sin barra blanca')
    if normal:
        check(ms[0]['sobra'] <= 0 and ms[0]['cabe'], f"{n}: todo cabe sin desplazar (sobran {ms[0]['sobra']} px)")
    check(pg.evaluate("(() => { const c = document.querySelector('#dlg .prize').getBoundingClientRect(), d = document.getElementById('dlg').getBoundingClientRect(); return Math.abs(c.width - d.width) <= 3; })()"), f'{n}: los rayos llegan a los dos lados')
    check(not ms[0]['choca'], f'{n}: el dibujo no pisa el texto')


def estado(pg):
    return pg.evaluate("(() => { const s = JSON.parse(localStorage.getItem('st2_state')); return [s.progress.gems, s.progress.gifted, s.premium.giftPending, s.profile.companion]; })()")


def premium(b, tamanos):
    for i, (w, h, kw) in enumerate(tamanos):
        pg = abrir(b, w, h, theme='light' if i % 2 else 'dark', **kw)
        n = f"{w}x{h} {kw.get('prefs', {}).get('st2_lang', 'es')}"
        pg.click('#hudCrown'); pg.wait_for_selector('#dlg.dlg--premium[open]'); pg.wait_for_timeout(400)
        col = pg.evaluate("[...document.querySelectorAll('#dlg [data-perk]')].map((li) => [li.dataset.perk, getComputedStyle(li.querySelector('.premium__icon')).backgroundColor])")
        check(len({c for _, c in col}) == 6 and dict(col)['anuncio'] == 'rgb(255, 198, 216)', f'{n}: seis beneficios, seis colores; «Sin anuncios» en rosa')
        pg.evaluate("(() => { const li = document.querySelector('#dlg [data-perk=anuncio]'); li.parentElement.prepend(li); })()")
        check(pg.evaluate("getComputedStyle(document.querySelector('#dlg [data-perk=anuncio] .premium__icon')).backgroundColor") == 'rgb(255, 198, 216)', f'{n}: el color no depende del puesto')
        foto(pg, f'3-beneficios-{w}x{h}')
        pg.click('#dlg [data-primary]'); pg.wait_for_selector('#dlg.dlg--prize[open]')
        normal = h >= 640
        premio(pg, f'{n}, cofre', normal); foto(pg, f'4-cofre-{w}x{h}')
        if not normal:  # no cabe: se desplaza, y el foco del teclado muestra los botones
            pg.evaluate("document.querySelector('#dlg .dlg__box').scrollTop = 0"); pg.mouse.move(w / 2, h / 2); pg.mouse.wheel(0, 900); pg.wait_for_timeout(300)
            check(pg.evaluate("document.querySelector('#dlg .dlg__box').scrollTop > 0 && scrollY === 0"), f'{n}: con poco alto se desplaza con la rueda, y la página de atrás no')
            pg.evaluate("document.querySelector('#dlg [data-primary]').focus(); document.querySelector('#dlg .dlg__box').scrollTop = 0"); pg.keyboard.press('Shift+Tab'); pg.wait_for_timeout(200)
            check(pg.evaluate("(() => { const r = document.activeElement.getBoundingClientRect(), b = document.querySelector('#dlg .dlg__box').getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; })()"), f'{n}: el foco deja el botón a la vista')
        if i == 0:  # «Luego»: el regalo espera, y las gemas no se dan dos veces
            pg.click("#dlg .dlg__actions .btn:not([data-primary])"); pg.wait_for_timeout(500)
            check(estado(pg)[0] == 1050 and estado(pg)[2] is True, f'{n}: «Luego» guarda el regalo (1.000 gemas y la mascota pendiente)')
            pg.reload(); pg.wait_for_selector('html.is-ready'); pg.wait_for_timeout(500)
            check(estado(pg)[0] == 1050, f'{n}: al recargar no se repiten las gemas')
            pg.click('#hudCrown'); pg.wait_for_selector('#dlg.dlg--iam[open]')
            check(pg.evaluate("document.querySelectorAll('#dlg [data-perk]').length") == 6, f'{n}: «Eres Premium» usa los mismos colores')
            foto(pg, f'3-eres-premium-{w}x{h}'); pg.click('#dlg [data-primary]')
        else:
            pg.click('#dlg [data-primary]')
        pg.wait_for_selector('#dlg.dlg--gift[open]'); pg.wait_for_timeout(300)
        check(pg.evaluate("(() => { const b = document.querySelector('#dlg .dlg__box'); return b.offsetWidth - b.clientWidth; })()") <= 2, f'{n}: al elegir la mascota tampoco sale la barra')
        ids = pg.evaluate("[...document.querySelectorAll('.gift-pet')].map((x) => x.dataset.id)")
        pet = ids[i % len(ids)]
        pg.click(f'.gift-pet[data-id="{pet}"]'); pg.click('#dlg [data-primary]'); pg.wait_for_selector('#dlg.dlg--prize[open]')
        premio(pg, f'{n}, {pet}', normal); foto(pg, f'5-mascota-{w}x{h}-{pet}')
        check(pg.evaluate("document.activeElement.hasAttribute('data-primary')"), f'{n}: el foco está en el botón principal')
        pg.click('#dlg [data-primary]' if i % 3 else "#dlg .dlg__actions .btn:not([data-primary])"); pg.wait_for_timeout(500)
        g, gifted, pend, comp = estado(pg)
        check(g == 1050 and gifted == [pet] and pend is False, f'{n}: exactamente 1.000 gemas y una mascota ({g}, {gifted})')
        check((comp == pet) == bool(i % 3), f"{n}: «{'¡Que me acompañe!' if i % 3 else 'Luego'}» hace lo que dice")
        pg.evaluate("import('./js/ui/context.js').then(async (c) => { const E = await import('./js/engine.js'); c.mutate((s) => E.setPremium(s, false)); c.mutate((s) => E.setPremium(s, true)); })"); pg.wait_for_timeout(300)
        check(estado(pg)[0] == 1050 and not pg.evaluate("document.getElementById('dlg').open"), f'{n}: apagar y encender Premium no repite el regalo')
        check(not pg.errs, f'{n}: sin errores {pg.errs}')
        pg.context.close()


def mascotas(b):
    """Todas las mascotas, y los demás festejos sin cambios."""
    pg = abrir(b)
    for pet in ('pinguino', 'zorro-artico', 'oso-polar', 'oso-marino', 'tiburon-martillo'):
        pg.evaluate("""async (id) => { const C = await import('./js/catalog.js'), P = await import('./js/ui/celebrations.js'); P.play([{ type: 'companion', companion: C.COMPANION_BY_ID[id], gift: true }]); }""", pet)
        pg.wait_for_selector('#dlg.dlg--prize[open]'); premio(pg, pet); pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    pg.evaluate("""async () => { const G = await import('./js/game.js'), P = await import('./js/ui/celebrations.js'); P.play([{ type: 'rankup', from: G.rankForXp(290), to: G.rankForXp(310), gems: 15 }]); }""")
    pg.wait_for_selector('#dlg.dlg--rankup[open]'); pg.wait_for_timeout(1000)
    check(pg.evaluate("!document.querySelector('#dlg .prize') && !!document.querySelector('#dlg .rankup > .rankup__rays') && getComputedStyle(document.querySelector('#dlg .rankup__rays')).position === 'absolute'"), 'subir de rango conserva su composición')
    check(pg.evaluate("(() => { const b = document.querySelector('#dlg .dlg__box'); return b.offsetWidth - b.clientWidth; })()") == 0, 'y tampoco muestra la barra blanca')
    foto(pg, '5-rango-sin-cambios'); pg.context.close()


# ---------- 6. Llama ----------
PUNTA = """() => { const s = document.querySelector('#hudStreak'), g = s.querySelector('.fp-ro'); if (!g) return null;
  const m = new DOMMatrix(getComputedStyle(g).transform); const p = (x, y) => { const q = new DOMPoint(x - 120, y - 270).matrixTransform(m); return [q.x, q.y]; };
  const n = document.querySelector('#hudStreakN').getBoundingClientRect(); return { punta: p(92, 70), base: p(120, 270), n: [n.left, n.top], corre: s.getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && /^fp-/.test(a.animationName)).length }; }"""


def llama(b):
    pg = abrir(b, dias=(0, 1, 2))
    pg.evaluate("window.__llama = document.querySelector('#hudStreak .fp-box')")
    vs = []
    for i in range(10):
        vs.append(pg.evaluate(PUNTA)); foto(pg, f'6-llama-{i}', clip={'x': 1100, 'y': 10, 'width': 340, 'height': 90}); pg.wait_for_timeout(170)
    dx = max(v['punta'][0] for v in vs) - min(v['punta'][0] for v in vs)
    check(dx * 24 / 320 >= 2.5, f'encendida: la punta se ladea {dx * 24 / 320:.1f} px a su tamaño real')
    check(all(abs(v['base'][0]) < 0.01 and abs(v['base'][1]) < 0.01 for v in vs), 'la base queda fija')
    check(all(v['n'] == vs[0]['n'] for v in vs), 'el número no se mueve')
    for r in ('#/progreso', '#/perfil', '#/enfocar'):
        pg.evaluate('(r) => { location.hash = r; }', r); pg.wait_for_timeout(300)
    check(pg.evaluate("window.__llama === document.querySelector('#hudStreak .fp-box')") and pg.evaluate(PUNTA)['corre'] == 3, 'al navegar sigue la misma llama, en movimiento')
    pg.click('#mainBtn'); pg.wait_for_timeout(2300)
    check(pg.evaluate("window.__llama === document.querySelector('#hudStreak .fp-box')"), 'con el reloj andando no se vuelve a montar')
    pg.reload(); pg.wait_for_selector('html.is-ready'); pg.wait_for_timeout(700)
    check(pg.evaluate(PUNTA)['corre'] == 3 and not pg.evaluate("document.getElementById('dlg').open"), 'al volver a abrir se mueve, sin repetir la celebración')
    pg.evaluate("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
    check(pg.evaluate(PUNTA)['corre'] == 0, 'con la app oculta se detiene')
    pg.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    check(pg.evaluate(PUNTA)['corre'] == 3, 'y al volver sigue')
    pg.context.close()
    for dias, n in (((), 'racha en 0'), ((1, 2, 3), 'racha congelada (hoy todavía no cuenta)')):
        pg = abrir(b, dias=dias)
        check(pg.evaluate(PUNTA)['corre'] == 0, f'{n}: quieta'); pg.context.close()
    pg = abrir(b, dias=(1, 2, 3))
    pg.evaluate("""async () => { const ctx = await import('./js/ui/context.js'), E = await import('./js/engine.js'), H = await import('./js/ui/hud.js'); const end = Date.now();
      ctx.mutate((s) => E.applyRecord(s, { mode: 'study', completed: true, plannedSec: 1500, actualSec: 1500, startedAt: new Date(end - 15e5).toISOString(), endMs: end, endedAt: new Date(end).toISOString(), pauses: 0 }, { todayKey: ctx.today() })); H.renderHUD(); }"""); pg.wait_for_timeout(300)
    check(pg.evaluate("document.querySelector('#hudStreak .fp-box').classList.contains('is-on') && document.querySelector('#hudStreakN').textContent.includes('4')"), 'al estudiar hoy se enciende y sube a 4'); pg.context.close()
    pg = abrir(b, dias=(0,), reduced_motion='reduce'); check(pg.evaluate(PUNTA)['corre'] == 0, 'con reducir movimiento del sistema: quieta'); pg.context.close()
    pg = abrir(b, dias=(0,)); pg.evaluate("document.documentElement.classList.add('reduce-motion')"); check(pg.evaluate(PUNTA)['corre'] == 0, 'con «Menos animaciones»: quieta'); pg.context.close()
    pg = abrir(b, dias=(0,), prefs={'st2_perf': 'lite'}); check(pg.evaluate(PUNTA)['corre'] == 0, 'en el modo liviano: quieta'); pg.context.close()


# ---------- 7. Reflejo ----------
BRILLO = "() => document.querySelector('#hudCrown').getAnimations({ subtree: true }).filter((a) => a.animationName === 'crown-shine').map((a) => [a.playState, a.currentTime])"


def reflejo(b):
    for activo in (None, {'active': True, 'bonusClaimed': True}):
        pg = abrir(b, premium=activo); n = 'con Premium' if activo else 'sin Premium'
        c = pg.evaluate("(() => { const r = document.querySelector('#hudCrown').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
        clip = {'x': c[0] - 90, 'y': c[1] - 14, 'width': c[2] + 200, 'height': c[3] + 28}
        dentro = {'x': c[0] + 14, 'y': c[1] + 6, 'width': c[2] - 28, 'height': c[3] - 12}
        pg.mouse.move(400, 500); reposo = pg.screenshot(clip=dentro)
        pg.evaluate("""() => { window.__b = []; const c = document.querySelector('#hudCrown'); c.addEventListener('animationstart', (e) => window.__b.push(e.animationName)); }""")
        y = c[1] + c[3] / 2
        pg.mouse.move(c[0] + 18, y); pg.wait_for_timeout(60)
        for i, t in enumerate((60, 130, 190, 250, 320)):
            pg.evaluate("(t) => { const a = document.querySelector('#hudCrown').getAnimations({ subtree: true }).find((x) => x.animationName === 'crown-shine'); if (a) { a.pause(); a.currentTime = t; } }", t)
            foto(pg, f"7-reflejo-{'on' if activo else 'off'}-{t}", clip=clip)
        pg.evaluate("document.querySelector('#hudCrown').getAnimations({ subtree: true }).forEach((a) => a.play())")
        pg.mouse.move(c[0] + c[2] - 20, y, steps=8); pg.wait_for_timeout(700)
        check(pg.evaluate('window.__b') == ['crown-shine'], f'{n}: una sola pasada, también al ir de la corona al texto')
        check(pg.evaluate(BRILLO) == [] , f'{n}: termina aunque el mouse siga encima')
        d = pg.evaluate("(() => { const r = document.querySelector('#hudCrown').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
        check(d == c, f'{n}: no cambia de tamaño')
        pg.mouse.move(400, 500); pg.wait_for_timeout(300)
        check(pg.screenshot(clip=dentro) == reposo, f'{n}: en reposo queda idéntica')
        pg.mouse.move(c[0] + 18, y); pg.wait_for_timeout(100)
        check(len(pg.evaluate('window.__b')) == 2, f'{n}: al volver a entrar se repite')
        check(pg.evaluate("(() => { const s = getComputedStyle(document.querySelector('#hudCrown'), '::after'); return s.pointerEvents === 'none' && getComputedStyle(document.querySelector('#hudCrown')).overflow === 'hidden'; })()"), f'{n}: recortado por el borde y sin estorbar el clic')
        pg.mouse.click(c[0] + 18, y); pg.wait_for_timeout(500)
        check(pg.evaluate("document.getElementById('dlg').open"), f'{n}: el clic abre Premium'); pg.context.close()
    pg = abrir(b, reduced_motion='reduce'); pg.hover('#hudCrown'); check(pg.evaluate(BRILLO) == [], 'con reducir movimiento no sale'); pg.context.close()
    pg = abrir(b, 393, 852, has_touch=True, is_mobile=True); pg.tap('#hudCrown'); pg.wait_for_timeout(400)
    check(pg.evaluate("document.getElementById('dlg').open") and pg.evaluate(BRILLO) == [], 'con el dedo: un toque abre Premium, sin reflejo'); pg.context.close()


L = lambda x: {'prefs': {'st2_lang': x}}
TAMANOS = [(1440, 900, {}), (1366, 768, L('de')), (393, 852, {}), (360, 640, {}), (768, 1024, L('ar')), (899, 700, {}), (900, 700, L('en')), (1920, 1080, {}), (852, 393, {}), (960, 600, L('de')), (720, 450, L('de'))]
TRAMOS = {'fabrica': fabrica, 'ajustes': ajustes, 'premium-a': lambda b: premium(b, TAMANOS[:4]), 'premium-b': lambda b: premium(b, TAMANOS[4:8]), 'premium-c': lambda b: premium(b, TAMANOS[8:]), 'mascotas': mascotas, 'llama': llama, 'reflejo': reflejo}
solo = os.environ.get('TRAMO')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'), ignore_default_args=['--hide-scrollbars'])
    for nombre, tramo in TRAMOS.items():
        if solo and not nombre.startswith(solo):
            continue
        print(f'\n— {nombre}')
        tramo(b)
    b.close()
print('\nTodo bien.' if not fails else f'\n{len(fails)} fallo(s): ' + ' | '.join(fails))
sys.exit(1 if fails else 0)
