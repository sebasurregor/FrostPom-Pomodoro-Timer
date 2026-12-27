"""
Las pruebas no dependen de internet: en un equipo con red se cargaba el Turnstile de verdad, que en localhost falla
y deja sus propios mensajes en la consola. Al importar este módulo, el navegador no encuentra a Cloudflare.
Va por DNS y no con page.route: con una ruta activa, Playwright deja colgados los archivos de la ventana flotante
(e2e_encima.py). Las pruebas que simulan Turnstile (e2e_captcha.py) sí usan su propia ruta, que va antes del DNS.
"""
from playwright.sync_api import BrowserType

if not getattr(BrowserType.launch, '_red_aislada', False):
    _orig = BrowserType.launch

    def launch(self, *args, **kwargs):
        kwargs['args'] = [*(kwargs.get('args') or []), '--host-resolver-rules=MAP challenges.cloudflare.com ~NOTFOUND']
        return _orig(self, *args, **kwargs)

    launch._red_aislada = True
    BrowserType.launch = launch
