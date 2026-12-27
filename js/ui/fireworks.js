/**
 * FrostPom — los fuegos artificiales de Premium.
 *
 * Salen cada vez que se abre Premium (la oferta, «Eres Premium» y el regalo): unos cohetes suben por los
 * lados de la ventana y estallan en oro, hielo y menta. Es una función corta (unos 7 segundos), no un
 * adorno que se repite para siempre. El dibujo va en un lienzo por encima de la ventana que no recibe
 * toques. Con «Menos animaciones» se ven quietos, ya abiertos, y no se mueven.
 */
import * as FX from './effects.js';
import { isLite } from './perf.js';

const COLORS = [['#FFE6AE', '#FFE9A8'], ['#8FD3FF', '#E3F4FF'], ['#7FE3B8', '#DDF8EE'], ['#FF9CC2', '#FFE0EC'], ['#C9B3FF', '#F0E9FF']];
const calm = () => FX.motionOff() || matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);

/** Lanza la función sobre `dlg` (un <dialog> abierto). Se quita sola al terminar o al cerrar la ventana. */
export function fireworks(dlg) {
  document.querySelectorAll('.fw-canvas').forEach((c) => c.remove());
  const canvas = document.createElement('canvas');
  canvas.className = 'fw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d');
  if (!g) return;
  dlg.append(canvas);
  // Como ventana emergente queda encima del diálogo; si el navegador es viejo, dentro de él
  if (canvas.showPopover) { canvas.popover = 'manual'; canvas.showPopover(); }
  const W = innerWidth;
  const H = innerHeight;
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  let raf = 0;
  const stop = () => { cancelAnimationFrame(raf); canvas.remove(); };
  dlg.addEventListener('close', stop, { once: true });

  // A los lados de la ventana si hay espacio; en el celular, arriba (sobre la corona, no sobre el texto)
  const box = dlg.getBoundingClientRect();
  const side = Math.min(box.left, W - box.right) > 120;
  const room = box.top > 180; // la hoja no llega arriba: los fuegos van sobre ella, sin tapar los dibujos
  const spot = (i) => (side
    ? { x: i % 2 ? rnd(box.right + 60, W - 50) : rnd(50, box.left - 60), y: rnd(H * 0.14, H * 0.5) }
    : { x: rnd(W * 0.12, W * 0.88), y: room ? rnd(box.top - 160, box.top + 60) : rnd(Math.max(30, box.top - 10), box.top + 110) });
  const size = side ? 1 : 0.62;

  const sparks = (x, y, pair, n) => Array.from({ length: n }, (_, k) => {
    const inner = k % 3 === 0;
    const a = (k / n) * Math.PI * 2 + rnd(-0.06, 0.06);
    const v = (inner ? rnd(70, 110) : rnd(170, 215)) * size;
    return { x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: rnd(1.1, 1.6), c: pair[inner ? 1 : 0], w: (inner ? 2 : 2.8) * (side ? 1 : 0.85) };
  });

  if (calm()) {
    // El estado final, quieto: tres fuegos ya abiertos
    g.lineCap = 'round';
    for (let i = 0; i < (side ? 4 : 2); i++) {
      const p = side ? { x: i % 2 ? (box.right + W) / 2 : box.left / 2, y: H * (i < 2 ? 0.24 : 0.5) } : { x: W * (i ? 0.8 : 0.2), y: room ? box.top - 70 : Math.max(48, box.top + 40) };
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        const r = (k % 2 ? 62 : 44) * size;
        g.strokeStyle = COLORS[i % COLORS.length][k % 2];
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(p.x + Math.cos(a) * r * 0.55, p.y + Math.sin(a) * r * 0.55);
        g.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
        g.stroke();
      }
    }
    return;
  }

  const total = isLite() ? 5 : 11;
  const per = isLite() ? 22 : 40;
  const rockets = Array.from({ length: total }, (_, i) => {
    const to = spot(i);
    return { to, at: 0.15 + i * 0.55 + rnd(0, 0.15), up: 0.62, from: { x: to.x + rnd(-30, 30), y: room ? box.top + 100 : Math.min(H, to.y + H * 0.42) }, pair: COLORS[i % COLORS.length], done: false };
  });
  let parts = [];
  let t0 = 0;
  let last = 0;
  const frame = (now) => {
    if (!canvas.isConnected) return;
    if (!t0) { t0 = now; last = now; }
    const t = (now - t0) / 1000;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    g.clearRect(0, 0, W, H);
    g.lineCap = 'round';
    for (const r of rockets) {
      const k = (t - r.at) / r.up;
      if (k < 0 || r.done) continue;
      if (k >= 1) { r.done = true; parts.push(...sparks(r.to.x, r.to.y, r.pair, per)); continue; }
      const e = 1 - (1 - k) ** 2;
      const at = (q) => [r.from.x + (r.to.x - r.from.x) * q, r.from.y + (r.to.y - r.from.y) * q];
      const [x, y] = at(e);
      const [a, b] = at(Math.max(0, e - 0.12));
      g.globalAlpha = 0.9;
      g.strokeStyle = r.pair[1];
      g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke();
    }
    parts = parts.filter((p) => p.t < p.life);
    for (const p of parts) {
      p.t += dt;
      const drag = Math.exp(-2.1 * dt);
      p.vx *= drag; p.vy = p.vy * drag + 60 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const left = 1 - p.t / p.life;
      g.globalAlpha = Math.min(1, left * 1.6);
      g.strokeStyle = p.c;
      g.lineWidth = p.w * (0.4 + left * 0.6);
      g.beginPath(); g.moveTo(p.x - p.vx * 0.07, p.y - p.vy * 0.07); g.lineTo(p.x, p.y); g.stroke();
    }
    g.globalAlpha = 1;
    if (parts.length || rockets.some((r) => !r.done)) raf = requestAnimationFrame(frame);
    else stop();
  };
  raf = requestAnimationFrame(frame);
}
