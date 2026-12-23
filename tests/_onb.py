"""
FrostPom v6.0.0 — ayudas para las pruebas: la bienvenida, la entrada y «Crea tu cuenta» en 2 pasos.

  onb_form(pg)  → de la bienvenida y la entrada (Google, Microsoft, Discord…) al formulario de crear cuenta.
                  No hace nada si el formulario ya está a la vista.
  onb_next(pg)  → en el paso 1, toca «Continuar» (o «Continue»). Si el nombre o la contraseña no sirven,
                  se queda en el paso 1 con el error, como antes.
  onb_submit(pg, label) → «Crear cuenta»: si todavía está el paso 1, primero «Continuar»; si pasó, crea.
"""
import _ajustes_tabs  # noqa: F401  (Fase 9) las dos páginas de Ajustes en el escritorio



def _fake_clock(pg):
    # Solo se adelanta el reloj si la página ya tiene el reloj falso de Playwright (clock.install);
    # si no, clock.run_for lo instalaría empezando en 1970 y rompería las fechas (p. ej. «mantener sesión»).
    try:
        return pg.evaluate("!/\\[native code\\]/.test(String(setTimeout))")
    except Exception:
        return False


def _tick(pg, ms=250):
    if _fake_clock(pg):
        try:
            pg.clock.run_for(ms)
        except Exception:
            pass
    pg.wait_for_timeout(min(ms, 200))


def onb_form(pg):
    for _ in range(16):
        if pg.is_visible('#accUser'):
            return True
        if pg.is_visible('#onbStep2'):  # ya estaba en el paso 2 (por ejemplo, para corregir el correo): vuelve al 1
            pg.click('#dlgBack')
        if pg.is_visible('#welcomeSkip'):
            pg.click('#welcomeSkip')
        elif pg.is_visible('#entryCreate'):
            pg.click('#entryCreate')
        _tick(pg)
    return pg.is_visible('#accUser')


def on_step1(pg):
    return pg.is_visible('#onbStep1')


def onb_next(pg):
    if on_step1(pg):
        pg.click('#dlg .dlg__actions [data-primary]')
        _tick(pg, 300)
    return not on_step1(pg)


def onb_submit(pg, *labels):
    labels = labels or ('Crear cuenta',)
    if on_step1(pg):
        if not onb_next(pg):
            return False
    pg.click(', '.join(f"#dlg .dlg__actions button:has-text('{l}')" for l in labels))
    return finish_created(pg)


def finish_created(pg, tries=24):
    """(v6.0.0) Después de crear la cuenta sale «¡Cuenta creada!» (AN-exito): se toca «Empezar»."""
    for i in range(tries):
        if pg.is_visible("#dlg #dlgTitle:has-text('se queda aquí')"):  # menores de 13: la cuenta vive solo en este dispositivo
            pg.click('#dlg .dlg__actions [data-primary]')
            _tick(pg, 300)
            continue
        if pg.is_visible('#dlg.dlg--exito'):
            if pg.is_visible('#dlg.dlg--exito .dlg__actions [data-primary]'):
                pg.click('#dlg.dlg--exito .dlg__actions [data-primary]')
                _tick(pg, 300)
                return True
        elif i >= 6 and (pg.is_visible('#dlg .form-error:not(:empty)') or not pg.is_visible('#dlg') or pg.is_visible('#veCode')):
            return False  # (el error viejo puede seguir unos instantes: se espera un poco antes de rendirse)
        _tick(pg, 300)
    return False


def skip_welcome(pg):
    """La bienvenida animada sale la primera vez en cada equipo: «Saltar» lleva a la entrada."""
    for _ in range(8):
        if pg.is_visible('#welcomeSkip'):
            pg.click('#welcomeSkip')
            _tick(pg, 300)
            return True
        if pg.is_visible('#entryCreate') or pg.is_visible('#accUser'):
            return False
        _tick(pg)
    return False


def entry_providers(pg):
    return pg.evaluate("[...document.querySelectorAll('#dlg .entry__btn[data-provider]')].map((b) => b.dataset.provider)")


def entry_oauth(pg, provider, birth=''):
    """Desde la entrada: «Continuar con …» y, si la pregunta, la edad (mes y año) antes de salir."""
    skip_welcome(pg)
    pg.click(f'#entry-{provider}')
    _tick(pg, 400)
    if birth and pg.is_visible('#oaFirstBirthM'):
        y, m = birth.split('-')
        pg.select_option('#oaFirstBirthM', m); pg.select_option('#oaFirstBirthY', y)
        pg.click("#dlg button:has-text('Continuar'), #dlg button:has-text('Continue')")
        _tick(pg, 300)


def to_step2(pg, user='pingu_paso2', password='Pingu2026'):
    """(v6.0.0) Llega al paso 2 (correo, nacimiento y la aceptación de términos), con un paso 1 de prueba."""
    onb_form(pg)
    pg.fill('#accUser', user); pg.fill('#accPass1', password); pg.fill('#accPass2', password)
    onb_next(pg)
    return pg.is_visible('#onbStep2')
