"""
FrostPom — CAPTCHA de Cloudflare Turnstile (v4.0.3), con Supabase y Turnstile SIMULADOS.

Comprueba que:
  - con la clave del sitio vacía no se carga nada de Cloudflare (como antes);
  - con la clave puesta, crear la cuenta, entrar, pedir el código y la cuenta anónima del ranking
    llevan un token nuevo cada vez, aunque Supabase exija el CAPTCHA;
  - comprobar el código del correo no pide CAPTCHA;
  - las cuentas de menores de 13 no cargan Cloudflare ni hablan con Supabase;
  - si Cloudflare duda, la casilla aparece DENTRO de la ventana abierta y se puede tocar;
  - si Cloudflare falla, la app lo explica (en español y en inglés) en vez de quedarse pegada;
  - la política de seguridad (CSP + Trusted Types) deja cargar el script de Turnstile.

Uso (con la app servida: python -m http.server 8000):
    python tests/e2e_captcha.py http://localhost:8000/
"""
import re, os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _fake_supabase import FakeSupabase
from _onb import onb_form, onb_next, onb_submit

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
SUPA = 'https://tcxdmziakgppabwyrydd.supabase.co'
results = []


def check(cond, msg):
    results.append((bool(cond), msg))
    print(('OK   ' if cond else 'FALLA') + ' ' + msg)


# Turnstile de mentira: entrega un token distinto cada vez (o falla, o pide tocar la casilla)
FAKE_TS = r"""
(() => {
  // Como el de verdad: si falla y no se pidió retry 'never', reintenta solo a los pocos segundos;
  // si para entonces la casilla ya se quitó, lanza "Nothing to reset found for provided container".
  window.__ts = { renders: 0, removed: 0, last: null, gone: [] };
  window.turnstile = {
    render(el, o) {
      const id = 'w' + (++window.__ts.renders);
      window.__ts.last = { inDialog: !!el.closest('#dlg'), appearance: o.appearance, language: o.language, sitekey: o.sitekey, retry: o.retry };
      if (localStorage.getItem('__tsFail')) {
        setTimeout(() => {
          if (o['error-callback']) o['error-callback']('110200');
          if (o.retry !== 'never') setTimeout(() => {
            if (window.__ts.gone.includes(id)) throw new Error('[Cloudflare Turnstile] Nothing to reset found for provided container.');
          }, 200);
        }, 30);
        return id;
      }
      if (localStorage.getItem('__tsInteractive')) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'fake-ts'; b.textContent = 'Soy humano';
        b.addEventListener('click', () => o.callback('tok-' + id + '-' + Date.now()));
        el.appendChild(b); return id;
      }
      // (v4.5.2) __tsDelay: Cloudflare lento (en Android tarda varios segundos)
      setTimeout(() => o.callback('tok-' + id + '-' + Math.random().toString(36).slice(2)), Number(localStorage.getItem('__tsDelay')) || 30);
      return id;
    },
    remove(id) { window.__ts.removed++; window.__ts.gone.push(id); }, reset() {}, execute() {},
  };
})();
"""


def device(browser, fake, site_key='0x4AAAAAAAprueba', locale='es-CO'):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale=locale, service_workers='block')
    ctx.route(f'{SUPA}/**', fake.handle)
    ctx.route_web_socket(re.compile(r'^wss://[^/]*supabase\.co/realtime/'), fake.ws_connect)  # (v4.5.1) los avisos de Realtime, simulados
    loads = []

    def ts(route):
        loads.append(route.request.url)
        route.fulfill(status=200, content_type='application/javascript', body=FAKE_TS)
    ctx.route('https://challenges.cloudflare.com/**', ts)

    def cfg(route):
        resp = route.fetch()
        body, n = re.subn(r"siteKey: '[^']*'", f"siteKey: '{site_key}'", resp.text(), count=1)
        assert n == 1, 'config.js cambió: revisa esta prueba'
        route.fulfill(response=resp, body=body)
    ctx.route('**/js/config.js', cfg)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and ('Content Security Policy' in m.text or 'TrustedScriptURL' in m.text or 'Trusted Type' in m.text) else None)
    return ctx, pg, errs, loads


def title(pg):
    return pg.evaluate("document.getElementById('dlg').open ? document.getElementById('dlgTitle')?.textContent || '' : ''")


def register(pg, user, birth, email='', create='Crear cuenta'):
    onb_form(pg); pg.fill('#accUser', user); pg.fill('#accPass1', 'Pingu2026'); pg.fill('#accPass2', 'Pingu2026'); onb_next(pg)
    y, m = birth.split('-')
    pg.select_option('#accBirthM', m); pg.select_option('#accBirthY', y)
    if pg.is_visible('#accEmail'): pg.fill('#accEmail', email)  # a menores de 13 no se les pide correo
    onb_submit(pg, create)
    pg.wait_for_timeout(1500)


def skip_photo(pg):
    if 'Ponle' in title(pg) or 'Put a face' in title(pg):
        pg.click("#dlg button:has-text('Ahora no'), #dlg button:has-text('Not now')"); pg.wait_for_timeout(800)


def close_dialogs(pg):
    for _ in range(5):
        if not pg.evaluate("document.getElementById('dlg').open"):
            return
        (pg.click('#dlg .dlg__actions button:last-child') if pg.query_selector('#dlg .dlg__actions button') else pg.keyboard.press('Escape')); pg.wait_for_timeout(400)


with sync_playwright() as p:
    browser = p.chromium.launch(**({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))

    # ---------- A. Clave vacía: como antes, nada de Cloudflare ----------
    fake = FakeSupabase()
    ctx, pg, errs, loads = device(browser, fake, site_key='')
    pg.goto(URL); pg.wait_for_timeout(900)
    register(pg, 'sin_captcha', '2000-05', 'sin@example.com')
    skip_photo(pg)
    check(fake.uid_of('sin@example.com'), 'con la clave vacía la cuenta se crea igual que antes')
    check(not loads and all(t is None for _, t in fake.captcha_tokens), 'con la clave vacía no se carga nada de Cloudflare ni se envía token')
    ctx.close()

    # ---------- B. Clave puesta y Supabase exigiendo el CAPTCHA ----------
    fake = FakeSupabase()
    fake.require_captcha = True
    ctx, pg, errs, loads = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900)
    check(not loads, 'al abrir la app todavía no se carga Cloudflare (solo cuando hace falta)')
    register(pg, 'con_captcha', '2000-05', 'captcha@example.com')
    skip_photo(pg)
    uid = fake.uid_of('captcha@example.com')
    check(uid, 'crear la cuenta en línea funciona con el CAPTCHA encendido en Supabase')
    check(len(loads) == 1 and 'turnstile/v0/api.js' in loads[0], 'el script de Turnstile se cargó una sola vez')
    last = pg.evaluate('window.__ts.last')
    check(last and last['appearance'] == 'interaction-only' and last['sitekey'] == '0x4AAAAAAAprueba' and last['language'] == 'es', 'Turnstile casi invisible, con la clave del sitio y en español')
    check(pg.evaluate('window.__ts.renders === window.__ts.removed') and not pg.query_selector('.captcha-box'), 'después de usarse, la casilla se quita')
    close_dialogs(pg)

    # Cerrar sesión y volver a entrar (contraseña): otro token
    pg.goto(URL + '#/ajustes'); pg.wait_for_timeout(600)
    pg.click('#accLogoutBtn'); pg.wait_for_timeout(300)
    pg.click("#dlg .dlg__actions button:has-text('Cerrar sesión')"); pg.wait_for_timeout(2000)
    check(title(pg) == 'Inicia sesión', 'cerrar sesión lleva a "Inicia sesión"')
    pg.fill('#signPass', 'Pingu2026'); pg.click("#dlg button:has-text('Entrar')"); pg.wait_for_timeout(1800)
    st = pg.evaluate("JSON.parse(localStorage.getItem('st2_state'))")
    check(st and st['account'] and st['account'].get('online'), 'entrar con correo y contraseña funciona con el CAPTCHA')
    toks = [t for _, t in fake.captcha_tokens if t]
    check(len(toks) >= 2 and len(set(toks)) == len(toks), f'cada llamada lleva un token nuevo ({len(toks)} tokens, todos distintos)')
    close_dialogs(pg)

    # Cuenta anónima del ranking (cuentas de antes que no se han conectado): también lleva token
    n = len(fake.captcha_tokens)
    ok_anon = pg.evaluate("import('./js/cloud.js').then(m => m.anonSignIn()).then(s => !!s.access).catch(e => 'error ' + e.kind)")
    check(ok_anon is True and fake.captcha_tokens[n][1], 'la cuenta anónima del ranking también pasa el CAPTCHA')
    # Renovar la sesión no pide CAPTCHA
    renders = pg.evaluate('window.__ts.renders')
    ok_refresh = pg.evaluate("""import('./js/cloud.js').then(async m => { const s = await m.anonSignIn(); const r = await m.refreshSession(s.refresh); return !!r.access; }).catch(e => 'error ' + e.kind)""")
    check(ok_refresh is True and pg.evaluate('window.__ts.renders') == renders + 1, 'renovar la sesión no pide CAPTCHA (solo la cuenta nueva lo pidió)')

    # ¿Olvidaste la contraseña?: /recover lleva token, /verify no lo necesita
    pg.goto(URL + '#/ajustes'); pg.wait_for_timeout(600)
    pg.click('#accLogoutBtn'); pg.wait_for_timeout(300)
    pg.click("#dlg .dlg__actions button:has-text('Cerrar sesión')"); pg.wait_for_timeout(2000)
    pg.click('#signForgot'); pg.wait_for_timeout(300)
    n = len(fake.captcha_tokens)
    pg.click("#dlg button:has-text('Enviarme el código')"); pg.wait_for_timeout(1200)
    rec = [t for path, t in fake.captcha_tokens[n:] if path == '/auth/v1/recover']
    check(rec and rec[0], 'pedir el código de recuperación lleva token')
    pg.fill('#fgCode', '123456'); pg.wait_for_selector('#fgPass1'); pg.fill('#fgPass1', 'Recuperada9'); pg.fill('#fgPass2', 'Recuperada9')
    pg.click("#dlg button:has-text('Guardar contraseña')"); pg.wait_for_timeout(1500)
    pg.click("#dlg button:has-text('Entrar')"); pg.wait_for_timeout(1500)
    check(fake.users[uid]['password'] == 'Recuperada9', 'con el código del correo se cambia la contraseña (comprobar el código no pide CAPTCHA)')
    close_dialogs(pg)
    check(not errs, 'la política de seguridad deja cargar Turnstile (sin errores de CSP ni Trusted Types)' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()

    # ---------- C. Menor de 13: nada de Cloudflare ni de Supabase ----------
    fake = FakeSupabase()
    fake.require_captcha = True
    ctx, pg, errs, loads = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900)
    calls = len(fake.calls)
    register(pg, 'peque_captcha', '2016-02')
    skip_photo(pg)
    check(pg.evaluate("JSON.parse(localStorage.getItem('st2_state')).account.username") == 'peque_captcha', 'menor de 13: crea su cuenta')
    check(not loads and not fake.captcha_tokens and len(fake.calls) == calls, 'menor de 13: no se carga Cloudflare ni se habla con Supabase')
    ctx.close()

    # ---------- C2. Menor de 13 que escribió un correo ANTES de elegir la fecha: no sale del equipo ----------
    fake = FakeSupabase()
    fake.require_captcha = True
    ctx, pg, errs, loads = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900)
    calls = len(fake.calls)
    onb_form(pg); pg.fill('#accUser', 'peque_mail'); pg.fill('#accPass1', 'Pingu2026'); pg.fill('#accPass2', 'Pingu2026'); onb_next(pg)
    pg.fill('#accEmail', 'peque@example.com')
    pg.select_option('#accBirthM', '02'); pg.select_option('#accBirthY', '2016')
    onb_submit(pg); pg.wait_for_timeout(1500)
    skip_photo(pg); close_dialogs(pg)
    acc = pg.evaluate("JSON.parse(localStorage.getItem('st2_state')).account")
    check(acc['username'] == 'peque_mail' and not acc.get('email'), 'menor de 13 con correo escrito: la cuenta se crea sin correo')
    check(not loads and not fake.captcha_tokens and len(fake.calls) == calls and not fake.uid_of('peque@example.com'), 'menor de 13 con correo escrito: nada va a Supabase ni a Cloudflare')
    check(pg.evaluate("document.getElementById('accMailRow').hidden"), 'menor de 13: Ajustes no ofrece agregar un correo')
    # Un correo que quedó de una versión anterior: se puede quitar, no cambiar
    pg.evaluate("(async () => { const c = await import('./js/ui/context.js'); c.mutate((s) => { s.account.email = 'viejo@example.com'; s.account.emailLinked = true; }); (await import('./js/ui/settings.js')).renderSettings(); })()")
    pg.wait_for_timeout(400)
    check(pg.evaluate("!document.getElementById('accMailRow').hidden && document.getElementById('accMailBtn').hidden && !document.getElementById('accMailRemove').hidden"), 'menor de 13 con correo de antes: solo puede quitarlo')
    check(not errs, 'menor de 13: sin errores' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()

    # ---------- D. Cloudflare duda: la casilla aparece dentro de la ventana ----------
    fake = FakeSupabase()
    fake.require_captcha = True
    ctx, pg, errs, loads = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.evaluate("localStorage.setItem('__tsInteractive', '1')")
    onb_form(pg); pg.fill('#accUser', 'toca_casilla'); pg.fill('#accPass1', 'Pingu2026'); pg.fill('#accPass2', 'Pingu2026'); onb_next(pg)
    pg.select_option('#accBirthM', '05'); pg.select_option('#accBirthY', '1999'); pg.fill('#accEmail', 'casilla@example.com')
    onb_submit(pg); pg.wait_for_timeout(800)
    inside = pg.evaluate("!!document.querySelector('#dlg .captcha-box .fake-ts') && document.querySelector('#dlg .captcha-box').nextElementSibling?.classList.contains('dlg__actions')")
    check(inside, 'si Cloudflare duda, la casilla aparece dentro de la ventana, encima de los botones')
    pg.screenshot(path='/tmp/claude-0/gs/vis/captcha-casilla.png')
    pg.click('#dlg .fake-ts'); pg.wait_for_timeout(1500)
    check(fake.uid_of('casilla@example.com'), 'al tocar la casilla, la cuenta se crea')
    pg.evaluate("localStorage.removeItem('__tsInteractive')")
    ctx.close()

    # ---------- E. Cloudflare falla: la app lo explica ----------
    for locale, create, msg in [('es-CO', 'Crear cuenta', 'No pudimos comprobar que eres una persona'), ('en-US', 'Create account', 'check that you’re a person')]:
        fake = FakeSupabase()
        fake.require_captcha = True
        ctx, pg, errs, loads = device(browser, fake, locale=locale)
        pg.goto(URL); pg.wait_for_timeout(900)
        pg.evaluate("localStorage.setItem('__tsFail', '1')")
        warns = []
        pg.on('console', lambda m: warns.append(m.text) if m.type == 'warning' else None)
        register(pg, 'falla_ts', '2000-05', 'falla@example.com', create=create)
        err = pg.inner_text('#dlg .form-error') if pg.query_selector('#dlg .form-error') else ''
        check(msg in err and not fake.uid_of('falla@example.com'), f'({locale}) si Cloudflare falla, la app lo explica: "{err.strip()[:70]}"')
        if locale == 'es-CO':
            pg.wait_for_timeout(600)
            check(not errs, 'si Cloudflare falla, no queda ningún error rojo en la consola (sin "Nothing to reset")' + (': ' + ' | '.join(errs) if errs else ''))
            check(any('110200' in w for w in warns), 'la consola dice el código de Cloudflare (aquí 110200) para saber qué pasó')
            check(pg.evaluate('window.__ts.last.retry') == 'never', 'la app le pide a Turnstile no reintentar solo (ella maneja el error)')
        ctx.close()
    # ---------- F. (v4.5.2) El token se pide MIENTRAS escribes ----------
    import time
    fake = FakeSupabase()
    fake.require_captcha = True
    ctx, pg, errs, loads = device(browser, fake)
    pg.goto(URL); pg.wait_for_timeout(900)
    # Menor de 13 que escribe un correo: no se prepara nada (nada de Cloudflare)
    onb_form(pg); pg.fill('#accUser', 'peque_correo'); pg.fill('#accPass1', 'Pingu2026'); pg.fill('#accPass2', 'Pingu2026'); onb_next(pg)
    pg.fill('#accEmail', 'peque@example.com')
    pg.select_option('#accBirthM', '03'); pg.select_option('#accBirthY', '2017'); pg.wait_for_timeout(600)
    check(not pg.is_visible('#accEmail') and pg.input_value('#accEmail') == '', 'menor de 13: el correo se esconde y se borra lo escrito')
    check(not loads, 'menor de 13: escribir un correo NO carga Cloudflare (solo se prepara para cuentas en línea)')
    # Con 13 o más: al escribir el correo ya se pide el token (Cloudflare lento: 1,5 s)
    pg.evaluate("localStorage.setItem('__tsDelay', '1500')")
    pg.select_option('#accBirthY', '2000'); pg.fill('#accEmail', 'rapido@example.com')
    pg.wait_for_timeout(2000)
    check(loads and pg.evaluate("import('./js/captcha.js').then(m => m.ready())") == 1, 'con 13 o más, al escribir el correo el token queda listo antes de tocar «Crear cuenta»')
    t0 = time.time(); n = len(fake.guarded_at)
    onb_submit(pg); pg.wait_for_timeout(1500)
    skip_photo(pg)
    check(fake.uid_of('rapido@example.com') and len(fake.guarded_at) > n and fake.guarded_at[n] - t0 < 0.9,
          f'crear la cuenta ya no espera a Cloudflare (llegó al servidor en {round((fake.guarded_at[n] - t0) * 1000) if len(fake.guarded_at) > n else "?"} ms, Cloudflare tarda 1500)')
    close_dialogs(pg)
    # Cerrar sesión: en "Inicia sesión", la contraseña mal escrita y tocar enseguida → "Conectando…" en verde
    pg.goto(URL + '#/ajustes'); pg.wait_for_timeout(600)
    pg.click('#accLogoutBtn'); pg.wait_for_timeout(300)
    pg.click("#dlg .dlg__actions button:has-text('Cerrar sesión')"); pg.wait_for_timeout(2000)
    pg.fill('#signPass', 'Equivocada1'); pg.click("#dlg button:has-text('Entrar')"); pg.wait_for_timeout(400)
    st1 = pg.evaluate("(() => { const e = document.querySelector('#dlg .form-error'); return { text: e.textContent, cls: e.className, color: getComputedStyle(e).color, role: e.getAttribute('role') }; })()")
    check('Conectando' in st1['text'] and 'is-progress' in st1['cls'] and st1['color'] == 'rgb(17, 112, 63)' and st1['role'] == 'status',
          f'«Conectando…» se ve en verde, con ruedita y sin interrumpir al lector de pantalla ({st1["color"]})')
    pg.screenshot(path='/tmp/claude-0/gs/vis/conectando-verde.png')
    pg.wait_for_timeout(2000)
    st2 = pg.evaluate("(() => { const e = document.querySelector('#dlg .form-error'); return { text: e.textContent, cls: e.className, color: getComputedStyle(e).color, role: e.getAttribute('role') }; })()")
    check('no coinciden' in st2['text'] and 'is-progress' not in st2['cls'] and st2['color'] == 'rgb(180, 35, 63)' and st2['role'] == 'alert',
          f'el error sigue en rojo (y como alerta): "{st2["text"][:40]}"')
    # Ahora bien escrita: mientras escribe se pide el token; al tocar "Entrar" ya está
    pg.fill('#signPass', 'Pingu2026'); pg.wait_for_timeout(2200)
    check(pg.evaluate("import('./js/captcha.js').then(m => m.ready())") == 1, 'en «Inicia sesión», el token queda listo mientras escribes la contraseña')
    t0 = time.time(); n = len(fake.guarded_at)
    pg.click("#dlg button:has-text('Entrar')"); pg.wait_for_timeout(1800)
    st = pg.evaluate("JSON.parse(localStorage.getItem('st2_state'))")
    check(st and st['account'] and st['account'].get('online') and len(fake.guarded_at) > n and fake.guarded_at[n] - t0 < 0.9,
          f'entrar ya no espera a Cloudflare (llegó al servidor en {round((fake.guarded_at[n] - t0) * 1000) if len(fake.guarded_at) > n else "?"} ms)')
    toks = [t for _, t in fake.captcha_tokens if t]
    check(len(set(toks)) == len(toks), 'los tokens preparados de antemano también se usan una sola vez')
    check(pg.evaluate('window.__ts.renders === window.__ts.removed') and not pg.query_selector('.captcha-box'), 'no queda ninguna casilla de Cloudflare suelta')
    check(not errs, 'sin errores en la consola' + (': ' + ' | '.join(errs) if errs else ''))
    ctx.close()
    browser.close()

bad = [m for ok, m in results if not ok]
print('\nTodo bien.' if not bad else f'\n{len(bad)} fallas.')
sys.exit(0 if not bad else 1)
