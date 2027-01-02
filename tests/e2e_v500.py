"""
FrostPom v5.0.0 — lo legal antes de publicar en producción:

  A. Registro de 13 a 17 años (formulario): la casilla del permiso de la madre, el padre o el
     acudiente aparece solo entre 13 y 17 años, y sin ella no se crea la cuenta en línea.
  B. Con Google, Microsoft o Discord: la misma casilla en la bienvenida y en «¿Cuándo naciste?».
  C. Premium: la lista de beneficios ya no promete animaciones que no existen, y dice
     «Sin anuncios de pantalla completa» (los de gemas siguen, solo si la persona los pide).
  D. Ajustes → Acerca de: enlace a los términos, créditos de las fuentes y quién ofrece la app.
  E. En inglés.

Uso (con la app servida: python -m http.server 8000):
    python tests/e2e_v500.py http://localhost:8000/
"""
import re, os, sys
from datetime import datetime
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _fake_supabase import FakeSupabase
from _onb import onb_form, onb_next, onb_submit, skip_welcome
from _sheets import patch as sheets_patch

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
SUPA = 'https://tcxdmziakgppabwyrydd.supabase.co'
results = []
TEEN = '2010-05'      # 16 años el 22 de noviembre de 2026 (el reloj de la prueba)
ADULT = '2000-05'
CHILD = '2015-01'
FALTA = 'cuéntale a tu madre, padre o acudiente'


def check(cond, msg):
    results.append((bool(cond), msg))
    print(('OK   ' if cond else 'FALLA') + ' ' + msg)


def device(browser, fake, locale='es-CO'):
    ctx = browser.new_context(viewport={'width': 412, 'height': 900}, locale=locale, service_workers='block')
    ctx.route(f'{SUPA}/**', fake.handle)
    ctx.route_web_socket(re.compile(r'^wss://[^/]*supabase\.co/realtime/'), fake.ws_connect)
    pg = sheets_patch(ctx.new_page())
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.clock.install(time=datetime(2026, 11, 22, 9, 0))
    return ctx, pg, errs


def dlg_open(pg):
    return pg.evaluate("document.getElementById('dlg').open")


def title(pg):
    return pg.evaluate("document.getElementById('dlg').open ? document.getElementById('dlgTitle')?.textContent || '' : ''")


def state(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('st2_state'))")


def settle(pg, ms=1200):
    pg.wait_for_timeout(500); pg.clock.run_for(ms); pg.wait_for_timeout(300)


def boot(pg, wait=1500):
    pg.goto(URL + '#/enfocar')
    pg.reload()
    pg.wait_for_timeout(wait); pg.clock.run_for(5000); pg.wait_for_timeout(400)


def set_birth(pg, birth, prefix='accBirth'):
    y, m = birth.split('-') if birth else ('', '')
    pg.select_option(f'#{prefix}M', m); pg.select_option(f'#{prefix}Y', y)


def visible(pg, sel):
    return pg.evaluate("(s) => { const e = document.querySelector(s); return !!e && !e.closest('[hidden]') && e.getClientRects().length > 0; }", sel)


def err_text(pg):
    return pg.inner_text('#dlg .form-error') if dlg_open(pg) else ''


def close_dialogs(pg, n=8):
    for _ in range(n):
        if not dlg_open(pg):
            return
        if 'Ponle' in title(pg) or 'Put a face' in title(pg):
            pg.click("#dlg button:has-text('Ahora no'), #dlg button:has-text('Not now')")
        elif title(pg) in ('FrostPom Premium',):
            (pg.click('#dlg .dlg__actions button:first-child') if pg.query_selector('#dlg .dlg__actions button') else pg.keyboard.press('Escape'))
        else:
            (pg.click('#dlg .dlg__actions button:last-child') if pg.query_selector('#dlg .dlg__actions button') else pg.keyboard.press('Escape'))
        pg.wait_for_timeout(300); pg.clock.run_for(400)


def fill_form(pg, user, email, birth):
    if not visible(pg, '#onbStep2'):
        onb_form(pg)
        pg.fill('#accUser', user)
        pg.fill('#accPass1', 'k2345678.aT'); pg.fill('#accPass2', 'k2345678.aT')
        onb_next(pg)
    set_birth(pg, birth)
    if pg.is_visible('#accEmail'): pg.fill('#accEmail', email)  # a menores de 13 no se les pide correo


with sync_playwright() as p:
    browser = p.chromium.launch(**({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))

    # ---------- A. Registro con el formulario ----------
    fake = FakeSupabase()
    ctx, pg, errs = device(browser, fake)
    boot(pg)
    onb_form(pg)
    check(title(pg).startswith('Crea tu cuenta'), 'A: la bienvenida')
    # (v6.0.0) La fecha está en el paso 2: primero nombre y contraseña
    pg.fill('#accUser', 'teen_estudia'); pg.fill('#accPass1', 'k2345678.aT'); pg.fill('#accPass2', 'k2345678.aT'); onb_next(pg)
    check(not visible(pg, '#accGuardian'), 'A: sin fecha, la casilla del adulto no aparece')
    set_birth(pg, ADULT)
    check(not visible(pg, '#accGuardian'), 'A: con 18 años o más no aparece')
    set_birth(pg, CHILD)
    check(not visible(pg, '#accGuardian'), 'A: con menos de 13 tampoco (su cuenta no sale del teléfono)')
    set_birth(pg, TEEN)
    check(visible(pg, '#accGuardian') and 'acudiente' in pg.inner_text('.guardian'), 'A: con 16 años aparece «Mi madre, padre o acudiente sabe que uso FrostPom y está de acuerdo»')
    consent = pg.inner_text('#dlg .consent')
    check('términos de uso' in consent and 'autorizas el uso de tus datos' in consent and pg.query_selector("#dlg .consent a[href='terminos.html']"),
          'A: al crear la cuenta se aceptan los términos de uso y se autoriza el uso de los datos (con enlaces)')
    fill_form(pg, 'teen_estudia', 'teen@example.com', TEEN)
    onb_submit(pg); settle(pg, 1000)
    st = state(pg)
    check(FALTA in err_text(pg) and not (st and st.get('account')) and not fake.uid_of('teen@example.com'),
          f'A: sin marcar la casilla no se crea nada (ni en el teléfono ni en línea): «{err_text(pg)}»')
    check(pg.evaluate("document.activeElement && document.activeElement.id") == 'accGuardian', 'A: el foco va a la casilla (se puede marcar con el teclado)')
    pg.keyboard.press('Space')
    onb_submit(pg); settle(pg, 1800)
    close_dialogs(pg)
    st = state(pg)
    check(st['account'] and st['account'].get('online') is True and st['account'].get('birth') == TEEN and fake.uid_of('teen@example.com'),
          'A: con la casilla marcada, la cuenta en línea de 16 años se crea')
    check(not errs, 'A: sin errores' + (': ' + ' | '.join(errs[:3]) if errs else ''))

    # ---------- C. Premium: beneficios honestos ----------
    pg.goto(URL + '#/enfocar'); settle(pg, 600)
    pg.click('#hudCrown'); settle(pg, 600)
    txt = pg.inner_text('#dlg') if dlg_open(pg) else ''
    check('Sin anuncios de pantalla completa' in txt and 'animaciones' not in txt.lower(),
          'C: Premium dice «Sin anuncios de pantalla completa» y ya no promete animaciones que no existen')
    close_dialogs(pg)

    # ---------- D. Ajustes → Acerca de ----------
    pg.goto(URL + '#/ajustes'); settle(pg, 600)
    about = pg.inner_text('#h-acerca >> xpath=..')
    check(pg.query_selector("a[href='terminos.html'][data-page='terminos.html']") is not None, 'D: «Acerca de» enlaza los términos de uso')
    check('SIL Open Font License' in about and 'marcas de sus dueños' in about and 'Startup Prometeus · Medellín, Colombia' in about,
          'D: créditos de las fuentes, las marcas de los botones y quién ofrece la app')
    ctx.close()

    # ---------- B. Con Google: la casilla en la bienvenida y en «¿Cuándo naciste?» ----------
    fake = FakeSupabase()
    ctx, pg, errs = device(browser, fake)
    boot(pg)
    # (v6.0.0) Google está en la entrada (el formulario de crear cuenta ya no tiene esos botones)
    skip_welcome(pg)
    pg.click('#entry-google'); settle(pg, 500)
    check(title(pg) == '¿Cuándo naciste?' and not visible(pg, '#oaFirstGuardian'), 'B: sin fecha, primero la pregunta (todavía sin casilla)')
    set_birth(pg, '2009-06', 'oaFirstBirth')
    check(visible(pg, '#oaFirstGuardian'), 'B: con 17 años aparece la casilla')
    pg.click("#dlg button:has-text('Continuar')"); settle(pg, 500)
    check(FALTA in err_text(pg) and not fake.fn_calls('oauth_authorize'), 'B: sin marcarla no sigue a Google')
    pg.check('#oaFirstGuardian')
    pg.click("#dlg button:has-text('Continuar')")
    pg.wait_for_load_state('load'); pg.wait_for_timeout(1500); pg.clock.run_for(4000); pg.wait_for_timeout(600)
    auth = fake.fn_calls('oauth_authorize')
    check(auth and auth[-1][1]['provider'] == 'google', 'B: con la casilla marcada, sigue a Google')
    check(not errs, 'B: sin errores' + (': ' + ' | '.join(errs[:3]) if errs else ''))
    ctx.close()

    # ---------- E. En inglés ----------
    fake = FakeSupabase()
    ctx, pg, errs = device(browser, fake, locale='en-US')
    boot(pg)
    onb_form(pg)
    pg.fill('#accUser', 'teen_en'); pg.fill('#accPass1', 'k2345678.aT'); pg.fill('#accPass2', 'k2345678.aT'); onb_next(pg)
    set_birth(pg, TEEN)
    check('My parent or guardian knows I use FrostPom and agrees.' in pg.inner_text('.guardian'), 'E: la casilla en inglés')
    check('terms of use' in pg.inner_text('#dlg .consent'), 'E: «By creating your account you accept the terms of use…»')
    fill_form(pg, 'teen_en', 'teen.en@example.com', TEEN)
    onb_submit(pg, 'Create account'); settle(pg, 1000)
    check('parent or guardian' in err_text(pg), f'E: el aviso en inglés: «{err_text(pg)}»')
    check(not errs, 'E: sin errores' + (': ' + ' | '.join(errs[:3]) if errs else ''))
    ctx.close()
    browser.close()

fails = [m for ok, m in results if not ok]
print()
print(f'{len(results) - len(fails)}/{len(results)} comprobaciones correctas')
print('Todo bien.' if not fails else f'{len(fails)} fallas.')
sys.exit(1 if fails else 0)
