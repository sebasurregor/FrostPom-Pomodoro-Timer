"""
FrostPom (v5.3.0) — confirmar el correo con un código al crear la cuenta, con un Supabase SIMULADO
(tests/_fake_supabase.py) que se porta como Supabase con "Confirm email" ENCENDIDO.

Recorre:
  A. Registrarse: llega el código, uno equivocado se rechaza, volver para corregir el correo
     conserva lo escrito, el botón de reenviar espera 60 s, y con el código correcto la cuenta
     queda en línea. Sin código, la cuenta NO se guarda en el equipo.
  B. Alguien había empezado una cuenta con TU correo (sin confirmarla): al confirmar tú, la
     contraseña que queda es la tuya.
  C. (X01) Un correo que ya tiene cuenta se ve igual que uno nuevo (Supabase no da error, responde un
     usuario de mentira): la misma ventana del código, que explica cómo entrar si ya tenías cuenta.
  D. Iniciar sesión con una cuenta que nunca se confirmó: se envía un código y, con él, se entra.
  E. Una cuenta que quedó pendiente (sin internet al registrarse) se conecta con el código.
  F. Con "Confirm email" APAGADO todo sigue como antes (entra sin código).

Uso (con la app servida: python -m http.server 8000):
    python tests/e2e_verificar.py http://localhost:8000/
"""
import os, sys, re, datetime, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _fake_supabase import FakeSupabase
from _onb import onb_form, onb_next, onb_submit, skip_welcome

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
OUT = sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix='frostpom-verificar-')
SUPA = 'https://tcxdmziakgppabwyrydd.supabase.co'
results = []


def check(cond, msg):
    results.append((bool(cond), msg))
    print(('OK   ' if cond else 'FALLA') + ' ' + msg)


def cfg(ranking='remote'):
    def handler(route):
        resp = route.fetch()
        route.fulfill(response=resp, body=resp.text().replace("mode: 'remote'", f"mode: '{ranking}'"))
    return handler


def device(browser, fake, ranking='remote'):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='es-CO', service_workers='block')
    ctx.route(f'{SUPA}/**', fake.handle)
    ctx.route_web_socket(re.compile(r'^wss://[^/]*supabase\.co/realtime/'), fake.ws_connect)
    ctx.route('**/js/config.js', cfg(ranking))
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.install(time=datetime.datetime(2026, 12, 7, 16, 0, tzinfo=datetime.timezone(datetime.timedelta(hours=-5))))
    return ctx, pg, errs


def tick(pg, ms=600):
    pg.clock.run_for(ms)


def state(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('st2_state'))")


def board(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('st2_board') || 'null')")


def title(pg):
    return pg.evaluate("document.getElementById('dlg').open ? document.getElementById('dlgTitle')?.textContent || '' : ''")


def dlg_text(pg):
    return pg.evaluate("document.getElementById('dlg').open ? document.getElementById('dlg').innerText : ''")


def register(pg, user, birth, email='', password='Pingu2026', fill=True):
    if fill:
        onb_form(pg); pg.fill('#accUser', user); pg.fill('#accPass1', password); pg.fill('#accPass2', password); onb_next(pg)
        y, m = birth.split('-')
        pg.select_option('#accBirthM', m); pg.select_option('#accBirthY', y)
    if pg.is_visible('#accEmail'): pg.fill('#accEmail', email)  # a menores de 13 no se les pide correo
    onb_submit(pg)
    pg.wait_for_timeout(1200); tick(pg)


def confirm_code(pg, code):
    pg.fill('#veCode', code)  # (v6.0.0) con las 6 cifras se confirma solo
    pg.wait_for_timeout(300)
    if pg.evaluate("document.getElementById('dlg').open && !!document.querySelector('#dlg #veCode')") and len(code) != 6:
        pg.click("#dlg button:has-text('Confirmar')")
    pg.wait_for_timeout(1200); tick(pg)


def skip_photo(pg):
    if 'Ponle' in title(pg):
        pg.click("#dlg button:has-text('Ahora no')"); pg.wait_for_timeout(800); tick(pg, 1200)


def mails_to(fake, email):
    return sum(1 for kind, m in fake.mails if m == email)


with sync_playwright() as p:
    browser = p.chromium.launch(**({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
    fake = FakeSupabase()
    fake.confirm_email = True

    # ================= A. Registrarse con el código =================
    ctx, pg, errs = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900); tick(pg)
    register(pg, 'pingu_verif', '2000-05', 'verif@ejemplo.com')
    check(title(pg) == 'Revisa tu correo', 'al crear la cuenta se abre "Revisa tu correo"')
    check('v••••@ejemplo.com' in dlg_text(pg), 'dice a qué correo llegó el código (a medias)')
    check(mails_to(fake, 'verif@ejemplo.com') == 1, 'Supabase envió un código a ese correo')
    check(not (state(pg) or {}).get('account'), 'sin el código, la cuenta todavía no se guarda en el equipo')
    check(pg.is_disabled('#veResend') and 'Reenviar en' in pg.inner_text('#veResend'), 'reenviar espera (cuenta los segundos)')
    pg.screenshot(path=os.path.join(OUT, 'a-codigo.png'))
    confirm_code(pg, '12')
    check('6 dígitos' in pg.inner_text('#dlg .form-error'), 'un código incompleto se explica sin llamar al servidor')
    confirm_code(pg, '111111')
    check('no es correcto' in pg.inner_text('#dlg .form-error'), 'un código equivocado se rechaza')
    # Volver a corregir el correo: lo escrito sigue ahí
    pg.click('#veBack'); pg.wait_for_timeout(500); tick(pg)
    check(('Casi listo' in title(pg) or 'Crea tu cuenta' in title(pg)) and pg.input_value('#accUser') == 'pingu_verif' and pg.input_value('#accEmail') == 'verif@ejemplo.com',
          'volver para corregir el correo deja el formulario con todo lo escrito')
    register(pg, '', '', 'verif2@ejemplo.com', fill=False)
    check(title(pg) == 'Revisa tu correo' and mails_to(fake, 'verif2@ejemplo.com') == 1, 'con otro correo, llega el código a ese otro')
    pg.click('#veBack'); pg.wait_for_timeout(500); tick(pg)
    # El primero otra vez, antes de 60 s: Supabase no envía otro, pero el código de antes sirve
    register(pg, '', '', 'verif@ejemplo.com', fill=False)
    check(title(pg) == 'Revisa tu correo' and mails_to(fake, 'verif@ejemplo.com') == 1,
          'volver al primer correo antes de 60 s: pide el código sin enviar otro (el de antes sirve)')
    tick(pg, 61000)
    check(not pg.is_disabled('#veResend') and pg.inner_text('#veResend') == 'Reenviar el código', 'a los 60 s ya se puede reenviar')
    fake.email_wait_s = 0
    pg.click('#veResend'); pg.wait_for_timeout(800); tick(pg)
    check(mails_to(fake, 'verif@ejemplo.com') == 2 and 'código nuevo' in pg.inner_text('#dlg .form-error'), 'reenviar envía otro código')
    confirm_code(pg, '123 456')
    skip_photo(pg)
    u = fake.uid_of('verif@ejemplo.com')
    st = state(pg)
    check(st and st['account'].get('online') is True and st['account'].get('email') == 'verif@ejemplo.com' and 'verifyEmail' not in st['account'],
          'con el código correcto la cuenta queda creada y en línea')
    check(u and fake.users[u].get('confirmed') is True, 'en Supabase el correo quedó confirmado')
    check((board(pg) or {}).get('uid') == u, 'la sesión de este equipo es la de la cuenta nueva')
    check(any(c[0] == 'verify_signup' and c[1]['email'] == 'verif@ejemplo.com' for c in fake.calls), 'el código se comprobó como "signup"')
    check(fake.users[u].get('password') == 'Pingu2026', 'la contraseña en línea es la que eligió')
    pg.screenshot(path=os.path.join(OUT, 'a-listo.png'))
    check(not errs, 'sin errores al registrarse con código' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()
    fake.email_wait_s = 60

    # ================= B. Alguien empezó una cuenta con TU correo y no la confirmó =================
    ub = fake.new_uid()
    fake.users[ub] = {'anon': False, 'email': 'robado@ejemplo.com', 'password': 'Ladron2026', 'confirmed': False, 'sent_at': 0}
    ctx, pg, errs = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900); tick(pg)
    register(pg, 'pingu_dueno', '1999-03', 'robado@ejemplo.com')
    check(title(pg) == 'Revisa tu correo' and mails_to(fake, 'robado@ejemplo.com') == 1, 'el código llega al dueño del correo')
    confirm_code(pg, '123456')
    skip_photo(pg)
    check(fake.users[ub].get('password') == 'Pingu2026' and fake.users[ub].get('confirmed') is True,
          'al confirmar, la contraseña que queda es la de quien demostró que el correo es suyo')
    check(state(pg)['account'].get('online') is True, 'y su cuenta queda en línea')
    check(not errs, 'sin errores (correo que otro había empezado)' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()

    # ================= C. El correo ya tiene una cuenta confirmada =================
    ctx, pg, errs = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900); tick(pg)
    register(pg, 'pingu_copia', '1998-07', 'luna@example.com')
    vista = lambda: pg.evaluate("""() => { const d = document.getElementById('dlg').cloneNode(true); for (const x of d.querySelectorAll('#veResend, b')) x.remove(); return [document.getElementById('dlgTitle').textContent, d.textContent.replace(/\\s+/g, ' ')]; }""")
    ya = vista()
    check(title(pg) == 'Revisa tu correo' and 'ya tiene una cuenta' not in ya[1], 'un correo que ya tiene cuenta: no lo dice (X01); se ve la ventana del código, como con uno nuevo')
    check(mails_to(fake, 'luna@example.com') == 0 and not (state(pg) or {}).get('account'), 'a ese correo no se envía nada y aquí no se guarda ninguna cuenta')
    check('¿Ya tenías cuenta con este correo?' in ya[1], 'la ventana explica qué hacer si ya tenías cuenta')
    fake.obfuscate_existing = False
    pg.click('#veBack'); pg.wait_for_timeout(500); tick(pg)
    register(pg, '', '', 'luna@example.com', fill=False)
    check(vista() == ya, 'igual si Supabase responde "User already registered"')
    fake.obfuscate_existing = True
    pg.click('#veBack'); pg.wait_for_timeout(500); tick(pg)
    register(pg, '', '', 'nuevo-x01@example.com', fill=False)
    check(vista() == ya and mails_to(fake, 'nuevo-x01@example.com') == 1, 'y con un correo nuevo la ventana es exactamente la misma (palabra por palabra)')
    pg.click('#veBack'); pg.wait_for_timeout(500); tick(pg)
    register(pg, '', '', 'luna@example.com', fill=False)
    pg.click('#veSignIn'); pg.wait_for_timeout(600); tick(pg)
    check(pg.is_visible('#signMail') and pg.input_value('#signMail') == 'luna@example.com', '«Inicia sesión» lleva a entrar, con el correo ya escrito')
    check(not errs, 'sin errores con un correo que ya existe' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()

    # ================= D. Iniciar sesión con una cuenta que nunca se confirmó =================
    ud = fake.new_uid()
    fake.users[ud] = {'anon': False, 'email': 'sinconf@ejemplo.com', 'password': 'Pingu2026', 'confirmed': False, 'sent_at': 0}
    ctx, pg, errs = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900); tick(pg)
    skip_welcome(pg); pg.click('#toSignIn'); pg.wait_for_timeout(400); tick(pg)
    pg.fill('#signMail', 'sinconf@ejemplo.com'); pg.fill('#signPass', 'Pingu2026')
    pg.click("#dlg button:has-text('Entrar')"); pg.wait_for_timeout(1500); tick(pg)
    check(title(pg) == 'Revisa tu correo' and 'todavía no está confirmado' in dlg_text(pg), 'entrar sin haber confirmado: pide el código')
    check(any(c[0] == 'resend' and c[1]['email'] == 'sinconf@ejemplo.com' for c in fake.calls) and mails_to(fake, 'sinconf@ejemplo.com') == 1,
          'y se envió un código nuevo a ese correo')
    confirm_code(pg, '123456')
    check(fake.users[ud].get('confirmed') is True and (board(pg) or {}).get('uid') == ud, 'con el código entra a su cuenta')
    if 'progreso' in dlg_text(pg):  # la cuenta no tiene progreso guardado: empieza aquí
        pg.click("#dlg button:has-text('Empezar de cero aquí')"); pg.wait_for_timeout(800); tick(pg)
    if pg.query_selector('#signName'):
        pg.fill('#signName', 'pingu_sinconf'); pg.click("#dlg button:has-text('Listo')"); pg.wait_for_timeout(1200); tick(pg, 1200)
    st = state(pg)
    check(st and st.get('account') and st['account'].get('online') is True and st['account'].get('email') == 'sinconf@ejemplo.com', 'la cuenta queda abierta en este equipo')
    check(not errs, 'sin errores al entrar sin haber confirmado' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()

    # ================= E. Una cuenta pendiente (sin internet al registrarse) se conecta con el código =================
    ctx, pg, errs = device(browser, fake, ranking='local')
    fake.abort.add('signup')
    pg.goto(URL); pg.wait_for_timeout(900); tick(pg)
    register(pg, 'pingu_pend', '2001-08', 'pend@ejemplo.com')
    skip_photo(pg)
    check(state(pg)['account'].get('cloudPending') is True and not fake.uid_of('pend@ejemplo.com'), 'sin internet: la cuenta queda pendiente')
    fake.abort.discard('signup')
    pg.goto(URL + '#/ajustes'); tick(pg, 600)
    pg.click('#accCloudBtn'); pg.wait_for_timeout(300); tick(pg)
    pg.fill('#conPass', 'Pingu2026'); pg.click("#dlg button:has-text('Conectar')"); pg.wait_for_timeout(1500); tick(pg)
    check(title(pg) == 'Revisa tu correo' and 'conectar tu cuenta' in dlg_text(pg), 'Conectar: pide el código que llegó al correo')
    confirm_code(pg, '123456')
    up = fake.uid_of('pend@ejemplo.com')
    tick(pg, 6000)
    check(up and fake.users[up].get('confirmed') is True and state(pg)['account'].get('online') is True, 'con el código, la cuenta queda conectada')
    check(not errs, 'sin errores al conectar con código' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()

    # ================= F. Con "Confirm email" apagado, como antes =================
    fake.confirm_email = False
    ctx, pg, errs = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900); tick(pg)
    register(pg, 'pingu_directo', '2000-01', 'directo@ejemplo.com')
    check(title(pg) != 'Revisa tu correo', 'con "Confirm email" apagado no se pide código')
    skip_photo(pg)
    check(state(pg)['account'].get('online') is True and mails_to(fake, 'directo@ejemplo.com') == 0, 'y la cuenta queda en línea enseguida')
    check(not errs, 'sin errores con "Confirm email" apagado' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()

    browser.close()

bad = [m for ok, m in results if not ok]
print(f"\n{len(results) - len(bad)} de {len(results)} bien." + (f" Fallaron: {bad}" if bad else ''))
print('Capturas en', OUT)
sys.exit(1 if bad else 0)
