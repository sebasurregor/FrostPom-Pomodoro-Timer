"""
FrostPom — capturas del rediseño Aurora Editorial (antes y después).

Toma las mismas pantallas en los tamaños y estados que pide la revisión del rediseño:
  · celular 393 × 852 y computador 1440 × 900;
  · tema claro y oscuro;
  · las 4 horas del paisaje (amanecer, día, atardecer y noche);
  · «Menos animaciones» encendido y apagado;
  · español, inglés, árabe (RTL) y japonés.
No compara nada: guarda las fotos en una carpeta para ponerlas lado a lado con los tableros.

Uso:
    python tests/capturas_aurora.py --salida capturas/antes
    python tests/capturas_aurora.py --salida capturas/despues --solo enfocar
"""
import argparse
import datetime
import io
import os
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import visual as V  # la semilla, el servidor simulado y la sesión de fotos de las pruebas visuales

TAMANOS = [('cel-393', 393, 852, True), ('web-1440', 1440, 900, False)]
TEMAS = [('claro', 'light'), ('oscuro', 'dark')]
# Hora de Colombia para cada momento del paisaje (ver phaseFor en js/ui/scenery.js)
HORAS = [('amanecer', 5, 45), ('dia', 10, 0), ('atardecer', 18, 0), ('noche', 21, 30)]


class Capturas(V.Fotos):
    """Igual que la sesión de fotos de visual.py, pero guarda en vez de comparar."""

    def __init__(self, browser, url, tamano, tema, idioma, args, movimiento):
        self.movimiento = movimiento
        super().__init__(browser, url, tamano, tema, idioma, args)
        # visual.py abre siempre con «Menos animaciones» del sistema; aquí se elige
        self.ctx.close()
        self.ctx = browser.new_context(
            viewport={'width': self.ancho, 'height': self.alto}, device_scale_factor=1,
            is_mobile=self.celular, has_touch=self.celular,
            locale={'en': 'en-US', 'ar': 'ar', 'ja': 'ja-JP', 'ru': 'ru-RU', 'de': 'de-DE', 'vi': 'vi-VN'}.get(idioma, 'es-CO'), timezone_id='America/Bogota',
            color_scheme=self.tema, reduced_motion='reduce' if movimiento == 'menos' else 'no-preference',
            service_workers='block')
        self.ctx.add_init_script(V.AZAR_FIJO)
        self.nombre = f'{self.nombre_tamano}-{self.tema_nombre}-{idioma}' + ('-menos-anim' if movimiento == 'menos' else '')

    def quiere(self, pantallas):
        return True

    def foto(self, pantalla, completa=False):
        if self.args.solo and self.args.solo not in pantalla:
            return
        pg = self.pg
        pg.evaluate(V.TAPAR_JS, V.TAPAR)
        sin_barra = completa and not self.es_ancho()
        if sin_barra:
            pg.evaluate("() => document.querySelector('.tabs').style.setProperty('visibility', 'hidden')")
        png = pg.screenshot(full_page=completa, animations='disabled', caret='hide', scale='css')
        if sin_barra:
            pg.evaluate("() => document.querySelector('.tabs').style.removeProperty('visibility')")
        ruta = os.path.join(self.args.salida, self.nombre, pantalla + '.png')
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        Image.open(io.BytesIO(png)).convert('RGB').save(ruta)
        self.hechas.append(pantalla)


def a_la_hora(f, hora, minuto):
    momento = V.AHORA.replace(hour=hora, minute=minuto)
    f.pg.clock.set_fixed_time(momento)
    f.pg.evaluate("""async () => {
      const m = await import('./js/ui/scenery.js');
      m.setPhase(m.phaseFor(new Date(), 'America/Bogota'));
    }""")
    f.quieto(400)


def enfocar_horas(f):
    f.abrir(V.semilla(f.tema), sesion={'st2_unlocked': '1'}, local={'st2_board': V.TABLERO_UNIDO}, servidor=V.en_el_ranking)
    for nombre, h, m in HORAS:
        a_la_hora(f, h, m)
        f.foto(f'enfocar-{nombre}')


def lote_completo(f):
    """Todas las pantallas de la prueba visual, de día (español, un tema)."""
    enfocar_horas(f)
    for rutina in (V.puertas, V.enfocar, V.bandeja, V.tumba, V.ventanas, V.vistas, V.ranking_estado, V.dialogos):
        try:
            rutina(f)
        except Exception as e:  # una pantalla que falle no tumba las demás
            f.errores.append(f'{rutina.__name__}: {e}')


def lote_corto(f):
    """Idiomas y «Menos animaciones»: Enfocar a las 4 horas, Progreso y la puerta de entrar."""
    enfocar_horas(f)
    for rutina in (V.vistas, V.puertas):
        try:
            rutina(f)
        except Exception as e:
            f.errores.append(f'{rutina.__name__}: {e}')


def main():
    ap = argparse.ArgumentParser(description='Capturas del rediseño Aurora Editorial')
    ap.add_argument('--salida', default='capturas/antes')
    ap.add_argument('--solo', help='solo las pantallas cuyo nombre contiene este texto')
    ap.add_argument('--horas', action='store_true', help='solo Enfocar a las 4 horas (rápido, para revisar el paisaje)')
    ap.add_argument('--rapido', action='store_true', help='sin los lotes de idiomas y «Menos animaciones»')
    ap.add_argument('--idiomas', default='en,ar,ja', help='idiomas del lote corto, separados por comas')
    ap.add_argument('--tamanos', default='cel-393,web-1440', help='tamaños, separados por comas')
    args = ap.parse_args()
    args.pantalla = None
    args.update = False
    srv, url = V.servir()
    tams = [t for t in TAMANOS if t[0] in args.tamanos.split(',')]
    combos = [(t, tema, 'es', 'normal', lote_completo) for t in tams for tema in TEMAS]
    if not args.rapido:
        combos += [(t, ('claro', 'light'), 'es', 'menos', lote_corto) for t in tams]
        combos += [(t, ('claro', 'light'), idioma, 'normal', lote_corto) for t in tams for idioma in args.idiomas.split(',')]
    if args.horas:
        combos = [(t, tema, i, m, enfocar_horas) for (t, tema, i, m, _) in combos]
    total = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for tamano, tema, idioma, mov, lote in combos:
            f = Capturas(browser, url, tamano, tema, idioma, args, mov)
            lote(f)
            total += len(f.hechas)
            print(f'[{f.nombre}] {len(f.hechas)} fotos' + (f' · errores: {f.errores}' if f.errores else ''), flush=True)
            f.cerrar()
        browser.close()
    srv.shutdown()
    print(f'Listo: {total} fotos en {args.salida}')


if __name__ == '__main__':
    main()
