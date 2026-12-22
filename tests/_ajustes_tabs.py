"""
(Fase 9) En el escritorio, Ajustes tiene dos páginas: «Tu cuenta» y «Reloj y sonido» (AW-Ajustes-cuenta y
AW-Ajustes-reloj). Las pruebas escritas antes tocaban cualquier ajuste directamente, como si todos se vieran.

Al importar este módulo, page.click / fill / check… primero pasan a la página de Ajustes donde está lo que se va
a tocar (si está en la otra). En el celular no hace nada: allí las dos páginas se ven juntas.
"""
from playwright.sync_api import Page

TAB_JS = """async (el) => {
  const col = el.closest('#setColCuenta, #setColReloj');
  if (col && getComputedStyle(col).display === 'none') {
    const tab = document.getElementById(col.id === 'setColReloj' ? 'setTabReloj' : 'setTabCuenta');
    if (tab) tab.click();
  }
  // (Fase 9) En la web, algunas secciones solo existen como ventana (Logros, Temas, los sonidos…): se abre
  const sec = el.closest('[data-sheet]');
  if (sec && !sec.classList.contains('is-open') && getComputedStyle(sec).display === 'none' && matchMedia('(min-width: 900px)').matches) {
    const m = await import('./js/ui/sheets.js');
    m.openSheet(sec);
  }
}"""

ACTIONS = ('click', 'dblclick', 'fill', 'check', 'uncheck', 'press', 'select_option', 'set_input_files', 'tap', 'hover', 'set_checked')


def _show(pg, selector):
    try:
        loc = pg.locator(selector).first
        if loc.count():
            loc.evaluate(TAB_JS)
    except Exception:
        pass  # si no se puede, la acción normal dirá qué pasó


for _name in ACTIONS:
    _orig = getattr(Page, _name, None)
    if _orig is None or getattr(_orig, '_ajustes_tabs', False):
        continue

    def _wrapped(self, selector, *args, _orig=_orig, **kwargs):
        _show(self, selector)
        return _orig(self, selector, *args, **kwargs)

    _wrapped._ajustes_tabs = True
    setattr(Page, _name, _wrapped)
