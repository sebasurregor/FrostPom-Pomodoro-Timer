"""
FrostPom — el ranking en el teléfono (v6.0.0): que tu foto no tape tu nombre ni tu tiempo en el podio, que el tiempo
de tu fila no se corte y que el título y la (i) queden en la misma línea.

Uso (con la app servida: python -m http.server 8000):
    python tests/e2e_ranking_movil.py http://localhost:8000/
"""
import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _fake_supabase import FakeSupabase  # noqa: E402

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
SUPA = 'https://tcxdmziakgppabwyrydd.supabase.co'
fails = []

SEED = """async () => {
  const s = { v: 4, createdAt: new Date(Date.now() - 864e5 * 40).toISOString(), profile: { nick: 'pingu_estudia', avatar: '🐧', companion: null, country: 'CO', onboarded: true }, settings: { theme: 'light' } };
  const sec = await import('./js/security.js');
  s.account = { username: 'pingu_estudia', birth: '2004-05', ...(await sec.hashPassword('Pingu2026')) };
  localStorage.setItem('st2_board', JSON.stringify({ asked: true, noticed: true }));
  localStorage.setItem('st2_state', JSON.stringify(s)); sessionStorage.setItem('st2_unlocked', '1');
}"""

MEASURE = """() => {
  const box = (e) => e.getBoundingClientRect(), $ = (s) => document.querySelector(s), bad = [];
  const text = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const cross = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const title = text($('#h-ranking')), info = box($('#boardInfoBtn'));
  if (info.top >= title.bottom || cross(title, info)) bad.push('el título y la (i)');
  const spot = $('.podium__spot.is-you');
  if (spot) {
    const face = box(spot.querySelector('.podium__face')), s = box(spot);
    if (face.bottom > s.bottom || face.right > s.right || face.left < s.left) bad.push('tu foto cortada');
    if ([...spot.querySelectorAll('.podium__nick, .podium__min')].some((e) => cross(box(e), face))) bad.push('tu foto tapa el texto');
  }
  const row = $('#board .row.is-you');
  if (row) { const m = text(row.querySelector('.row__min')), r = box(row); if (m.right > r.right - 8 || m.left < r.left + 8) bad.push('tu tiempo cortado'); }
  return { bad, pos: spot ? 'podio' : row ? 'fila' : 'nada' };
}"""


class Mine(dict):
    """Minutos de la semana: los de siempre y, para tu cuenta, los que diga la prueba."""
    mine = 0

    def get(self, key, default=None):
        return super().get(key, self.mine)


with sync_playwright() as p:
    browser = p.chromium.launch(**({'executable_path': os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}))
    for lang, mine, where in (('es-CO', 200, 'podio'), ('es-CO', 125, 'podio'), ('en-US', 45, 'fila'), ('ar', 125, 'podio'), ('vi', 45, 'fila')):
        fake = FakeSupabase()
        fake.minutes = Mine(fake.minutes)
        fake.minutes.mine = mine
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale=lang, service_workers='block', reduced_motion='reduce')
        ctx.route(f'{SUPA}/**', fake.handle)
        pg = ctx.new_page()
        pg.goto(URL)
        pg.evaluate(SEED)
        pg.goto(URL + '#/ranking')
        pg.reload()
        pg.wait_for_selector('#podium .is-you, #board .row.is-you', state='attached', timeout=15000)
        for width in (320, 360, 390, 430):
            pg.set_viewport_size({'width': width, 'height': 844})
            pg.wait_for_timeout(150)
            r = pg.evaluate(MEASURE)
            ok = not r['bad'] and r['pos'] == where
            print(('  ok  ' if ok else ' FALLA ') + f'{lang}, {width} px, {mine} min ({where})' + ('' if ok else f": {', '.join(r['bad']) or r['pos']}"))
            if not ok:
                fails.append((lang, width, mine))
        ctx.close()
    browser.close()
print('Todo bien.' if not fails else f'{len(fails)} fallas')
sys.exit(1 if fails else 0)
