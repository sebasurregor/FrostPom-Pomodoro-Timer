"""
FrostPom v6.0.0 — el teclado de «Personalizar» no se queda escuchando al cerrarse.
Uso: python tests/e2e_personalizar.py http://localhost:8000/

Todas las ventanas comparten el mismo <dialog>. El teclado escuchaba ahí y nunca se quitaba: después de abrir
«Personalizar» una vez, en las demás ventanas no se podían escribir números ni borrar (contraseña, código del correo).
"""
import os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
fails = []


def check(ok, name):
    print(('OK    ' if ok else 'FALLA ') + name)
    if not ok:
        fails.append(name)


SEED = """() => {
  localStorage.clear();
  localStorage.setItem('st2_state', JSON.stringify({ v: 4, createdAt: new Date(Date.now() - 40 * 864e5).toISOString(),
    profile: { nick: 'pingu_teclas', avatar: '🐧', companion: 'pinguino', country: 'CO', onboarded: true },
    progress: { xp: 300, gems: 50, gifted: [] }, daily: {}, settings: { reduceMotion: true } }));
  sessionStorage.setItem('st2_acc_later', '1');
  localStorage.setItem('st2_motion_hint', '1');
  localStorage.setItem('st2_board', JSON.stringify({ asked: true, noticed: true }));
}"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'))
    pg = b.new_context(viewport={'width': 1272, 'height': 700}, locale='es-CO', service_workers='block').new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/*supabase*/**', lambda r: r.abort())
    pg.goto(URL + '#/enfocar'); pg.evaluate(SEED); pg.reload(); pg.wait_for_timeout(2500)
    abierta = lambda: pg.evaluate("document.getElementById('dlg').open")
    for _ in range(6):
        if not abierta():
            break
        pg.keyboard.press('Escape'); pg.wait_for_timeout(400)

    pg.click('#customizeBtn'); pg.wait_for_selector('.kp__digits')
    pg.keyboard.press('3'); pg.keyboard.press('5'); pg.keyboard.press('Backspace'); pg.keyboard.press('2')
    check(pg.inner_text('.kp__digits').replace('\n', '') == '32', 'en «Personalizar» se puede escribir y borrar con el teclado')
    pg.click('#dlgBack'); pg.wait_for_timeout(500)
    check(not abierta(), 'se cierra sin guardar')

    # Otra ventana con un campo, en el mismo <dialog>
    pg.evaluate("""async () => { const { openDialog } = await import('./js/ui/feedback.js'); const i = document.createElement('input'); i.id = 'prueba'; i.type = 'text';
      openDialog({ title: 'Otra ventana', body: [i], actions: [{ label: 'Listo', value: 'ok', primary: true }] }); }""")
    pg.click('#prueba'); pg.keyboard.type('clave123'); pg.keyboard.press('Backspace'); pg.keyboard.type('45')
    v = pg.input_value('#prueba')
    check(v == 'clave1245', f'después, en otra ventana se escriben números y se borra con normalidad («{v}»)')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check(not errs, 'sin errores' + (': ' + errs[0] if errs else ''))
    b.close()

print('\nTodo bien.' if not fails else f'\n{len(fails)} fallo(s).')
sys.exit(1 if fails else 0)
