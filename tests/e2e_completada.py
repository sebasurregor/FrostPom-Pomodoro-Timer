"""
FrostPom v6.0.0 — Aurora · Fase 8: «Sesión completada» (AE-Completada).

Comprueba que:
  - con «Lo siguiente empieza solo» APAGADO, al terminar un pomodoro sale «Sesión completada» con
    los minutos, la XP ganada, los minutos de hoy, la racha y la siguiente misión;
  - «Empezar descanso» hace lo mismo que el botón principal (empieza el descanso);
  - «Seguir estudiando» hace lo mismo que «Saltar descanso» (vuelve al estudio, sin empezarlo);
  - con el ajuste ENCENDIDO no sale nada nuevo y el descanso empieza solo (como siempre).

Uso (con la app servida: python -m http.server 8000):
    python tests/e2e_completada.py http://localhost:8000/
"""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _fake_supabase import FakeSupabase

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
SUPA = 'https://tcxdmziakgppabwyrydd.supabase.co'
results = []


def check(cond, msg):
    results.append((bool(cond), msg))
    print(('OK   ' if cond else 'FALLA') + ' ' + msg)


SEED = """(autoBreak) => {
  const s = {
    v: 4, createdAt: new Date(Date.now() - 40 * 864e5).toISOString(),
    profile: { nick: 'pingu_sesion', avatar: '🐧', companion: 'pinguino', country: 'CO', onboarded: true },
    progress: { xp: 300, gems: 50, gifted: [] }, daily: {}, settings: { reduceMotion: true, autoBreak, autoContinue: autoBreak },
  };
  localStorage.clear();
  localStorage.setItem('st2_state', JSON.stringify(s));
  sessionStorage.setItem('st2_acc_later', '1');
  localStorage.setItem('st2_motion_hint', '1');
  localStorage.setItem('st2_board', JSON.stringify({ asked: true, noticed: true }));
}"""


def open_app(browser, auto):
    ctx = browser.new_context(viewport={'width': 393, 'height': 852}, locale='es-CO', service_workers='block')
    fake = FakeSupabase()
    ctx.route(f'{SUPA}/**', fake.handle)
    ctx.route_web_socket(re.compile(r'^wss://[^/]*supabase\.co/realtime/'), fake.ws_connect)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'ERR_' not in m.text else None)
    pg.clock.install()
    pg.goto(URL + '#/enfocar')
    pg.evaluate(SEED, auto)
    pg.reload()
    pg.clock.run_for(1500)
    return ctx, pg, errs


def finish_pomodoro(pg):
    pg.click('#mainBtn')
    pg.clock.fast_forward('25:00')
    pg.clock.run_for(2500)
    # Primero salen las celebraciones de siempre (la racha que se enciende…): se cierran
    for _ in range(6):
        if pg.query_selector('#dlg.dlg--done[open]'):
            break
        if pg.query_selector('#dlg[open]'):
            pg.click('#dlg [data-primary]')
        pg.clock.run_for(800)


def ring(pg):
    return pg.get_attribute('#ring', 'data-mode'), pg.get_attribute('#ring', 'data-status')


with sync_playwright() as p:
    browser = p.chromium.launch(**({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))

    # A. El descanso espera: sale «Sesión completada» y «Empezar descanso» lo empieza
    ctx, pg, errs = open_app(browser, False)
    finish_pomodoro(pg)
    check(pg.query_selector('#dlg.dlg--done[open] .night-sky'), 'A: sale «Sesión completada», sobre la noche')
    txt = pg.inner_text('#dlg')
    check(pg.text_content('#dlgTitle') == '¡25 min!' and 'Sesión completada' in txt, f'A: dice los minutos de la sesión: {pg.text_content("#dlgTitle")!r}')
    check(re.search(r'\+\d+\s*XP', txt) and '25 min' in txt and 'día de racha' in txt, 'A: la XP ganada, los minutos de hoy y la racha')
    check('Misión:' in txt, 'A: y la siguiente misión del día')
    check(ring(pg) == ('break', 'idle'), f'A: mientras tanto, el descanso espera: {ring(pg)}')
    check(pg.text_content('#dlg [data-primary]').strip() == 'Empezar descanso · 5 min', 'A: el botón dice cuánto dura el descanso')
    pg.click('#dlg [data-primary]'); pg.clock.run_for(600)
    check(not pg.query_selector('#dlg[open]') and ring(pg) == ('break', 'running'), f'A: «Empezar descanso» lo empieza: {ring(pg)}')
    check(not errs, 'A: sin errores' + (': ' + ' | '.join(errs[:3]) if errs else ''))
    ctx.close()

    # B. «Seguir estudiando» = «Saltar descanso»
    ctx, pg, errs = open_app(browser, False)
    finish_pomodoro(pg)
    pg.click("#dlg button:has-text('Seguir estudiando')"); pg.clock.run_for(600)
    check(not pg.query_selector('#dlg[open]') and ring(pg) == ('study', 'idle'), f'B: «Seguir estudiando» salta el descanso (sin empezar solo): {ring(pg)}')
    ctx.close()

    # C. Con el descanso automático no sale nada nuevo
    ctx, pg, errs = open_app(browser, True)
    finish_pomodoro(pg)
    pg.clock.run_for(3000)
    check(not pg.query_selector('#dlg.dlg--done[open]') and ring(pg) == ('break', 'running'), f'C: con el ajuste encendido, el descanso empieza solo y no sale la vista: {ring(pg)}')
    ctx.close()
    browser.close()

fails = [m for ok, m in results if not ok]
print(f'\n{len(results) - len(fails)}/{len(results)} OK')
sys.exit(1 if fails else 0)
