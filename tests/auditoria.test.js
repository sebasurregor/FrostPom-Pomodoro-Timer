/*
 * Auditoría (diciembre de 2026): lo que se corrigió no vuelve a pasar.
 *  - Un fallo pasajero del servidor no cierra la sesión ni bota los minutos del ranking.
 *  - Un progreso dañado se aparta antes de empezar de cero.
 *  - El service worker abre con la copia guardada y no mezcla versiones.
 *  - Las Edge Functions no esperan para siempre.
 * Ejecuta: node --test tests/ (o npm test). El modo sin red, en el navegador: tests/e2e_sin_red.py
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as CLOUD from '../js/cloud.js';
import * as BOARD from '../js/board.js';
import * as S from '../js/storage.js';
import * as EDGE from '../server/supabase/functions/_shared/premium.js';

const KEY = 'st2_board';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** Un aparato con sesión y dos pomodoros por avisar. answer(ruta) → [estado, cuerpo] o 'offline'. */
function device(answer, extra = {}) {
  const b = S.memoryBackend();
  BOARD.useStorage(b);
  BOARD.forget();
  b.setItem(KEY, JSON.stringify({ uid: 'u1', refresh: 'r1', anon: true, joined: true, name: 'pingu', pending: [{ id: 'sesion-0001', actualSec: 1500, xp: 9 }, { id: 'sesion-0002', actualSec: 1500, xp: 9 }], ...extra }));
  globalThis.fetch = async (url) => {
    const r = answer(String(url));
    if (r === 'offline') throw new TypeError('Failed to fetch');
    return { ok: r[0] < 300, status: r[0], json: async () => { if (r[1] === undefined) throw new SyntaxError('no es JSON'); return r[1]; } };
  };
  return () => JSON.parse(b.getItem(KEY));
}
const SESSION = { access_token: 'a.b.c', refresh_token: 'r2', expires_in: 3600, user: { id: 'u1', is_anonymous: true } };
const isToken = (url) => url.includes('/auth/v1/token');

test('sesión: un fallo pasajero al renovarla no la cierra (ni la anónima ni la de correo)', async () => {
  for (const [name, reply] of [['500', [500, { msg: 'Internal error' }]], ['503 sin JSON', [503]], ['página de un wifi', [200]], ['429', [429, {}]], ['sin internet', 'offline']]) {
    for (const anon of [true, false]) {
      const saved = device(() => reply, { anon });
      const r = await BOARD.flush();
      assert.equal(r.ok, false, name);
      const st = saved();
      assert.equal(st.refresh, 'r1', `${name}: la sesión sigue`);
      assert.equal(st.uid, 'u1');
      assert.equal(st.joined, true, `${name}: sigue en el ranking`);
      assert.equal(st.relink === true, false, `${name}: no pide volver a entrar`);
      assert.equal(st.pending.length, 2, `${name}: los minutos siguen pendientes`);
    }
  }
});

test('sesión: un "no" de verdad sí la cierra', async () => {
  const no = [400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }];
  let saved = device(() => no, { anon: false });
  await BOARD.flush();
  assert.equal(saved().relink, true, 'con correo: hay que volver a entrar');
  assert.equal(saved().pending.length, 2, 'y los minutos esperan');
  saved = device(() => no, { anon: true });
  await BOARD.flush();
  assert.equal(saved().refresh, '', 'anónima: se empieza de nuevo');
});

test('ranking: un 5xx no bota el final de un pomodoro; un error definitivo sí', async () => {
  let saved = device((u) => (isToken(u) ? [200, SESSION] : [503, { message: 'upstream' }]));
  await BOARD.flush();
  assert.equal(saved().pending.length, 2);
  // 'P0002' (la sesión ya terminó) llega de PostgREST como 500, pero es definitivo
  saved = device((u) => (isToken(u) ? [200, SESSION] : [500, { code: 'P0002', message: 'Sesión no encontrada o ya terminada' }]));
  await BOARD.flush();
  assert.equal(saved().pending.length, 0);
  // Uno que siempre hace fallar al servidor se suelta a los 10 intentos y no frena a los demás
  saved = device((u) => (isToken(u) ? [200, SESSION] : [500, { code: 'XX000', message: 'raro' }]));
  for (let i = 0; i < 9; i++) await BOARD.flush();
  assert.equal(saved().pending.length, 2);
  assert.equal(saved().pending[0].tries, 9);
  await BOARD.flush();
  assert.deepEqual(saved().pending.map((p) => p.id), ['sesion-0002']);
});

test('ranking: el lugar por pasar a tu cuenta no se olvida por un fallo pasajero', async () => {
  let saved = device(() => [502, {}], { anon: false, from: 'viejo' });
  await BOARD.retryTransfer();
  assert.equal(saved().from, 'viejo');
  saved = device(() => [400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }], { anon: false, from: 'viejo' });
  await BOARD.retryTransfer();
  assert.equal(saved().from, '');
  BOARD.useStorage(null);
});

test('isFinal: qué es definitivo y qué es pasajero', () => {
  for (const s of [400, 401, 403, 404, 422]) assert.equal(CLOUD.isFinal({ status: s }), true, String(s));
  for (const s of [0, 408, 429, 500, 502, 503, 504]) assert.equal(CLOUD.isFinal({ status: s }), false, String(s));
  assert.equal(CLOUD.isFinal(new Error('x')), false);
});

test('progreso dañado: se aparta tal cual y la app sigue; «borrar todo» también lo borra', () => {
  const b = S.memoryBackend();
  const broken = '{"v":4,"progress":{"xp":12345';
  b.setItem(S.KEY, broken);
  const store = S.createStore(b, S.memoryBackend());
  const { state } = store.load();
  assert.equal(state.progress.xp, 0);
  store.save(state);
  assert.equal(b.getItem(S.DAMAGED_KEY), broken, 'la copia dañada sigue ahí después de guardar');
  b.setItem(S.KEY, '{otra');
  store.load();
  assert.equal(b.getItem(S.DAMAGED_KEY), broken, 'no se pisa la primera');
  store.wipe();
  assert.equal(b.getItem(S.DAMAGED_KEY), null);
  // Uno sano no deja copia
  store.save(S.defaultState());
  store.load();
  assert.equal(b.getItem(S.DAMAGED_KEY), null);
});

test('service worker: la app abre con lo guardado y la versión nueva se baja revisando cada archivo', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /isApp \? saved\('\.\/index\.html'\)/, 'el HTML de la app sale de la copia, sin esperar a la red');
  assert.match(sw, /new Request\(url, \{ cache: 'no-cache' \}\)/, 'al instalar no se confía en la copia de 10 min del navegador');
  assert.doesNotMatch(sw, /caches\.match\(/, 'solo se lee la copia de esta versión');
});

test('Edge Functions: cada llamada lleva un tiempo máximo y un corte responde 502', async () => {
  const seen = [];
  const env = (k) => ({ RC_SECRET_KEY: 'clave-de-prueba', RC_WEBHOOK_AUTH: 'una-clave-larga', SUPABASE_URL: 'https://x', SUPABASE_SERVICE_ROLE_KEY: 'srv', SUPABASE_ANON_KEY: 'anon' }[k]);
  const fetch = async (url, o) => { seen.push(o.signal); throw new DOMException('tarde', 'TimeoutError'); };
  const id = '00000000-0000-4000-8000-000000000001';
  const hook = new Request('https://x/f', { method: 'POST', headers: { Authorization: 'Bearer una-clave-larga' }, body: JSON.stringify({ event: { id: 'e', type: 'RENEWAL', app_user_id: id } }) });
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal((await EDGE.handleWebhook(hook, { env, fetch })).status, 502);
    assert.equal((await EDGE.handleSync(new Request('https://x/f', { method: 'POST', headers: { Authorization: 'Bearer t' } }), { env, fetch })).status, 502);
  } finally { console.error = quiet; }
  assert.equal(seen.length, 2);
  assert.ok(seen.every((s) => s instanceof AbortSignal));
  const src = read('server/supabase/functions/_shared/premium.js');
  assert.equal((src.match(/await fetch\(/g) || []).length, (src.match(/signal: AbortSignal\.timeout\(NET_TIMEOUT_MS\)/g) || []).length);
});

test('Android: la copia de seguridad nunca va a la nube, tampoco en Android 7 y 8', () => {
  const includes = (xml) => [...xml.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<include\b[^>]*>/g)].map((m) => m[0]);
  // Android 7 y 8 no entienden requireFlags: ahí solo se «copia» una carpeta que no existe
  const old = includes(read('android-recursos/res/xml/backup_rules.xml'));
  assert.equal(old.length, 1);
  assert.match(old[0], /domain="file" path="sin-copia-en-la-nube\/"/);
  // Android 9, 10 y 11: solo al pasar al celular nuevo
  const v28 = includes(read('android-recursos/res/xml-v28/backup_rules.xml'));
  assert.equal(v28.length, 4);
  for (const i of v28) assert.match(i, /requireFlags="deviceToDeviceTransfer"/);
});

test('ranking: suma primero por persona, con un índice que ya trae los minutos', () => {
  const sql = read('server/supabase/schema.sql');
  assert.match(sql, /study_sessions_done_board on private\.study_sessions \(finished_at\) include \(user_id, credited_sec\) where status = 'done'/);
  const fn = sql.match(/create or replace function public\.get_leaderboard[\s\S]*?end \$\$;/)[0];
  assert.match(fn, /with sums as \(/);
  assert.match(fn, /where p\.show_on_board and not p\.hidden/, 'quien se oculta no sale');
});

test('paisaje: nada se anima dentro del dibujo (repintarlo entero gastaba un 15-20 % del procesador)', () => {
  const js = read('js/ui/scenery.js');
  const still = js.slice(js.indexOf('function buildSvg()'), js.indexOf('function buildMoving()')) + js.match(/function igloo\(\) \{[\s\S]*?\n\}/)[0];
  for (const c of ['sc-puff', 'sc-oil-drip', 'sc-gust', 'sc-flame', 'sc-roast', 'sc-spark', 'sc-firesmoke', 'sc-igloo-glow', 'sc-berg', 'sc-glint']) {
    assert.doesNotMatch(still, new RegExp('class: .' + c), `${c} va en el escenario, no en el dibujo`);
  }
  assert.match(js, /moving, haze, bergs/, 'el esmog sigue por encima de lo que se mueve');
  // Solo se animan transform y opacity: lo que mueve la tarjeta gráfica sin repintar
  const css = read('css/scenery.css');
  for (const name of ['sc-flick', 'sc-core', 'sc-drift', 'sc-bob', 'sc-glint', 'spark', 'firesmoke', 'bear-roast', 'fox-roast', 'igloo-glow', 'puff', 'gust', 'oil-drip']) {
    const body = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?\\})\\s*\\}`))[1];
    const props = new Set([...body.matchAll(/([a-z-]+):/g)].map((m) => m[1]));
    for (const p of props) assert.ok(['transform', 'opacity'].includes(p), `${name}: ${p}`);
  }
});

// ---------------------------------------------------------------------------------------------
// S05: en Android, la sesión va cifrada con el Keystore y no en localStorage
// ---------------------------------------------------------------------------------------------
/** Un cajón de mentira como el de native.js. fail = las operaciones que el teléfono no puede hacer. */
const fakeBox = (value = '', fail = {}) => {
  const box = { value, fail, get: async () => { if (box.fail.get) throw new Error('secure'); return box.value; }, set: async (v) => { if (box.fail.set) throw new Error('secure'); box.value = v; } };
  return box;
};

test('S05: la sesión de una versión anterior pasa al cajón cifrado y sale de localStorage', async () => {
  const saved = device((u) => (isToken(u) ? [200, SESSION] : [200, [{ credited_sec: 1500 }]]), { anon: false, from: 'viejo' });
  const box = fakeBox();
  assert.equal(await BOARD.openVault(box), true);
  assert.deepEqual(JSON.parse(box.value), { refresh: 'r1', from: 'viejo' });
  assert.equal(saved().refresh, '');
  assert.equal(saved().from, '');
  assert.equal(saved().name, 'pingu', 'lo demás sigue igual');
  assert.equal(BOARD.hasAccountSession(), true, 'y la app sigue con la sesión abierta');
  // Al renovarla, el token nuevo también va solo al cajón
  await BOARD.flush();
  await BOARD.vaultReady();
  assert.equal(JSON.parse(box.value).refresh, 'r2');
  assert.doesNotMatch(JSON.stringify(saved()), /"r1"|"r2"|viejo/, 'localStorage no contiene ningún token');
  // Salir borra también el cajón
  BOARD.forget();
  await BOARD.vaultReady();
  assert.equal(box.value, '');
});

test('S05: al abrir otra vez, la sesión sale del cajón', async () => {
  const saved = device(() => 'offline', { anon: false, refresh: '', vault: true });
  assert.equal(await BOARD.openVault(fakeBox('{"refresh":"r9","from":""}')), true);
  assert.equal(BOARD.load().refresh, 'r9');
  assert.equal(saved().relink === true, false);
});

test('S05: si el teléfono falla, nadie pierde la sesión', async () => {
  // Complemento viejo o Keystore dañado: todo sigue en localStorage, como antes
  let saved = device(() => 'offline', { anon: false });
  assert.equal(await BOARD.openVault(null), false);
  assert.equal(await BOARD.openVault(fakeBox('', { get: true })), false);
  assert.equal(await BOARD.openVault(fakeBox('', { set: true })), false);
  assert.equal(saved().refresh, 'r1');
  assert.equal(BOARD.hasAccountSession(), true);
  // Deja de funcionar a mitad de camino: el token nuevo vuelve a localStorage
  saved = device((u) => (isToken(u) ? [200, SESSION] : [200, [{ credited_sec: 1 }]]), { anon: false });
  const box = fakeBox();
  await BOARD.openVault(box);
  box.fail.set = true;
  await BOARD.flush();
  await BOARD.vaultReady();
  assert.equal(saved().refresh, 'r2');
  assert.equal(BOARD.load().refresh, 'r2');
  // El cajón se usaba y esta vez no se puede leer: no se crea otra cuenta ni se pide entrar para siempre
  let calls = 0;
  saved = device(() => { calls += 1; return 'offline'; }, { refresh: '', vault: true });
  await BOARD.openVault(fakeBox('', { get: true }));
  assert.equal(await BOARD.authToken({ create: true }), '');
  assert.equal(calls, 0);
  assert.equal(saved().vault, true);
});

test('S05: sin la clave (la app volvió de una copia en otro teléfono) se pide entrar otra vez', async () => {
  const saved = device(() => 'offline', { anon: false, refresh: '', vault: true });
  await BOARD.openVault(fakeBox(''));
  assert.equal(saved().relink, true);
  assert.equal(saved().pending.length, 2, 'los minutos esperan');
  BOARD.useStorage(null);
});
