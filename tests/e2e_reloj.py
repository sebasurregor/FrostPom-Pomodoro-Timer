"""
FrostPom v6.0.0 — el reloj solo se redibuja cuando algo cambia.
Uso: python tests/e2e_reloj.py http://localhost:8000/

El reloj se revisa 4 veces por segundo. Antes, cada vez volvía a escribir la hora y movía el arco con una transición de
un cuarto de segundo: el navegador pintaba el anillo sin parar durante todo el pomodoro (batería). Aquí se cuenta
cuántas veces se tocó de verdad, y se comprueba que la hora, el título, el arco y la bola siguen bien.
"""
import math, os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
fails = []
C = 2 * math.pi * 120


def check(ok, name):
    print(('OK    ' if ok else 'FALLA ') + name)
    if not ok:
        fails.append(name)


SEED = """() => {
  localStorage.clear();
  localStorage.setItem('st2_state', JSON.stringify({ v: 4, createdAt: new Date(Date.now() - 40 * 864e5).toISOString(),
    profile: { nick: 'pingu_reloj', avatar: '🐧', companion: 'pinguino', country: 'CO', onboarded: true },
    progress: { xp: 300, gems: 50, gifted: [] }, daily: {}, settings: { reduceMotion: false, autoBreak: true, autoContinue: true } }));
  sessionStorage.setItem('st2_acc_later', '1');
  localStorage.setItem('st2_motion_hint', '1');
  localStorage.setItem('st2_board', JSON.stringify({ asked: true, noticed: true }));
}"""
CONTAR = """() => { window.__n = { arco: 0, hora: 0 };
  new MutationObserver((m) => { window.__n.arco += m.length; }).observe(document.querySelector('#ringArc'), { attributes: true, attributeFilter: ['stroke-dashoffset'] });
  new MutationObserver((m) => { window.__n.hora += m.length; }).observe(document.querySelector('#clock'), { childList: true, characterData: true, subtree: true }); }"""
VER = """() => ({ n: window.__n, hora: document.querySelector('#clock').textContent, titulo: document.title,
  arco: Number(document.querySelector('#ringArc').getAttribute('stroke-dashoffset')),
  bola: ['cx', 'cy'].map((k) => Number(document.querySelector('#ringKnob').getAttribute(k))),
  moviendo: document.getAnimations().filter((a) => a.effect.target && a.effect.target.id === 'ringArc').length })"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'))
    pg = b.new_context(viewport={'width': 393, 'height': 852}, locale='es-CO', service_workers='block').new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/*supabase*/**', lambda r: r.abort())
    pg.clock.install()
    pg.goto(URL + '#/enfocar'); pg.evaluate(SEED); pg.reload(); pg.clock.run_for(1500)
    for _ in range(6):
        if not pg.evaluate("document.getElementById('dlg').open"):
            break
        pg.keyboard.press('Escape'); pg.clock.run_for(400)

    pg.click('#mainBtn'); pg.clock.run_for(300); pg.clock.pause_at(pg.evaluate('Date.now()') / 1000 + 1)
    pg.evaluate(CONTAR); pg.clock.run_for(20000); v = pg.evaluate(VER)
    check(18 <= v['n']['hora'] <= 22, f"en 20 s la hora se escribe una vez por segundo ({v['n']['hora']} veces)")
    check(v['n']['arco'] <= 22, f"y el arco se mueve como mucho una vez por segundo ({v['n']['arco']} veces)")
    check(v['moviendo'] == 0, 'sin transiciones encadenadas: el anillo queda quieto entre un paso y otro')
    check(v['hora'].startswith('24:') and v['titulo'].startswith(v['hora']), f"la hora y el título van iguales ({v['titulo']})")

    pg.clock.run_for(5 * 60 * 1000); v = pg.evaluate(VER)
    m, s = map(int, v['hora'].split(':')); hecho = 1 - (m * 60 + s) / 1500
    ang = hecho * 2 * math.pi
    check(abs(-v['arco'] - C * hecho) < 1.1, f"a los 5 minutos el arco está donde debe ({-v['arco']:.1f} de {C * hecho:.1f})")
    check(math.dist(v['bola'], (150 + 120 * math.sin(ang), 150 - 120 * math.cos(ang))) < 1.1, 'y la bola va con él')

    pg.click('#mainBtn'); pg.clock.run_for(300); a = pg.evaluate(VER); pg.clock.run_for(5000); z = pg.evaluate(VER)
    check(a['hora'] == z['hora'] and a['arco'] == z['arco'], 'en pausa no se mueve nada')
    pg.click('#mainBtn'); pg.clock.run_for(2000)
    check(pg.evaluate(VER)['hora'] != z['hora'], 'al continuar, sigue')
    pg.click('#mainBtn'); pg.clock.run_for(300)
    pg.evaluate("document.querySelector('#resetBtn').click()"); pg.clock.run_for(600)
    if pg.evaluate("document.getElementById('dlg').open"):
        pg.click('#dlg [data-primary]'); pg.clock.run_for(600)
    v = pg.evaluate(VER)
    check(v['hora'] == '25:00' and v['arco'] == 0 and v['titulo'] == 'FrostPom', f"al reiniciar vuelve a 25:00, con el anillo entero ({v['hora']}, {v['arco']})")
    check(not errs, 'sin errores' + (': ' + errs[0] if errs else ''))
    b.close()

print('\nTodo bien.' if not fails else f'\n{len(fails)} fallo(s).')
sys.exit(1 if fails else 0)
