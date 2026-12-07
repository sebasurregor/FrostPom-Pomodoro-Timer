/*
 * FrostPom (v5.1.0) — la nieve dibujada fuera del hilo principal (Web Worker + OffscreenCanvas).
 *
 * Medido con la CPU de un celular medio (Chrome, 6 veces más lento), dibujar la nieve tenía ocupado
 * el hilo principal ~25 % del tiempo con la app quieta: menos tiempo para responder a los toques y
 * al teclado. Aquí la dibuja un "worker" (otro hilo) y el hilo principal queda libre.
 *
 * Es la misma nieve de snow.js (que es quien manda los datos: capas, clima y tamaños). Si el
 * navegador no tiene OffscreenCanvas, snow.js la dibuja como antes, en el hilo principal.
 *
 * Mensajes (de snow.js):
 *   { type: 'init', canvas, seed, layers, weather, current, tint, fps }
 *   { type: 'size', W, H, scale, n, keep }   n = cuántos copos por profundidad (lo calcula snow.js: plan)
 *   { type: 'weather', current, n, keep }    { type: 'tint', tint }    { type: 'fps', fps, n, keep }
 *   { type: 'run', on }
 * Respuesta: { type: 'drawn' } la primera vez que dibuja (para las pruebas).
 */
let canvas = null;
let ctx = null;
let layers = null;
let table = null;
let current = 'light';
let tint = 'white';
let fps = 24;
let seed = 2026;
let W = 0;
let H = 0;
let scale = 1;
let counts = [0, 0, 0];
let keep = 1; // si hay demasiados copos, se deja uno de cada `keep` (como en snow.js)
let list = [];
let on = false;
let wait = 0;
let last = 0;
let told = false;
const sprites = {};

/** Copo pre-dibujado (borde nítido o difuminado): igual que dot() en snow.js. */
function dot(color, soft) {
  const c = new OffscreenCanvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, color);
  grad.addColorStop(soft ? 0.22 : 0.55, color);
  grad.addColorStop(soft ? 0.5 : 0.78, soft ? 'rgba(255,255,255,0.45)' : color);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

function seeded(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Arma los copos (counts = cuántos hay en cada profundidad, ya calculados en snow.js). */
function build() {
  const rnd = seeded(seed);
  const pick = ([a, b]) => a + (b - a) * rnd();
  const w = table[current];
  list = [];
  layers[current === 'gate' ? 'gate' : 'scene'].forEach((L, layer) => {
    const n = counts[layer] || 0;
    for (let i = 0; i < n; i++) {
      list.push({
        layer, soft: L.soft,
        x: ((i + rnd() * 0.9) / Math.max(1, n)) * (W + 60) - 30,
        y: rnd() * (H + 40) - 20,
        r: pick(L.r) * w.size, op: pick(L.op), v: pick(L.v),
        sway: pick(L.sway), phase: rnd() * Math.PI * 2, swayT: pick([3.2, 6]),
      });
    }
  });
  if (keep > 1) list = list.filter((_, i) => i % keep === 0);
}

function draw(dt, t) {
  const w = table[current];
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const sp = sprites[tint];
  for (const f of list) {
    f.y += f.v * w.speed * dt;
    f.x += w.wind * (0.5 + f.layer * 0.35) * dt;
    if (f.y > H + 12) f.y = -12;
    if (f.x > W + 30) f.x -= W + 60;
    else if (f.x < -30) f.x += W + 60;
    const sx = Math.sin(t / f.swayT + f.phase) * f.sway;
    const d = f.r * 2;
    ctx.globalAlpha = f.op;
    ctx.drawImage(sp[f.soft ? 1 : 0], f.x + sx - f.r, f.y - f.r, d, d);
  }
  ctx.globalAlpha = 1;
}

const now = () => performance.now();
function frame() {
  wait = 0;
  if (!on) return;
  const t = now();
  const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / fps;
  last = t;
  draw(dt, t / 1000);
  if (!told) { told = true; postMessage({ type: 'drawn' }); }
  wait = setTimeout(frame, Math.max(4, 1000 / fps - (now() - t)));
}

function start() {
  if (on || !W || !H || !list.length) return;
  on = true;
  last = 0;
  frame();
}
function stop() {
  on = false;
  clearTimeout(wait);
  wait = 0;
  if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
}

let wanted = false; // lo que pide snow.js (¿se ve y hay que animar?)
function sync() {
  if (wanted && list.length) start();
  else stop();
}

self.onmessage = (e) => {
  const m = e.data || {};
  switch (m.type) {
    case 'init':
      canvas = m.canvas;
      ctx = canvas.getContext('2d');
      // (v5.3.0) Si el celular pierde el dibujo, se avisa para esconder el lienzo (nunca blanco);
      // al recuperarlo, se vuelve a dibujar desde el próximo cuadro.
      canvas.addEventListener('contextlost', () => { postMessage({ type: 'lost' }); });
      canvas.addEventListener('contextrestored', () => { postMessage({ type: 'restored' }); });
      layers = m.layers;
      table = m.weather;
      current = m.current;
      tint = m.tint;
      fps = m.fps;
      seed = m.seed;
      sprites.white = [dot('#ffffff', false), dot('#ffffff', true)];
      sprites.ash = [dot('#7D7666', false), dot('#8B8472', true)];
      break;
    case 'size':
      W = m.W; H = m.H; scale = m.scale; counts = m.n; keep = m.keep || 1;
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(H * scale);
      build();
      if (on) { on = false; clearTimeout(wait); }
      sync();
      break;
    case 'weather':
      current = m.current; counts = m.n; keep = m.keep || 1;
      if (W) build();
      sync();
      break;
    case 'fps':
      fps = m.fps; counts = m.n; keep = m.keep || 1;
      if (W) build();
      sync();
      break;
    case 'tint':
      tint = m.tint;
      break;
    case 'run':
      wanted = !!m.on;
      sync();
      break;
    default:
  }
};
