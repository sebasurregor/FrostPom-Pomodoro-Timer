/*
 * FrostPom — íconos a color (archivos en assets/icons).
 * Fuego, copo, corona y cofre: los eligió el autor. (v4.5.2) También el fuego congelado (la racha
 * apagada) y "congelada" (el día del calendario en que cumpliste la meta del polo). Candado, check, info, reloj, música,
 * llave y quitar: Icons8 (licencia gratuita con atribución, ver Ajustes → Acerca de).
 * Gema (gema.png, sin la sombra del piso) y editar foto (foto.png): los eligió el autor en la v3.8.2.
 * (v5.1.0) Todos en WebP sin pérdida (los mismos píxeles que el PNG, 35 % menos). Y los íconos que
 * reemplazaron a los emojis (logros, misiones, clima, avisos, Premium y avatares): paquete de Icons8
 * que eligió el autor, también con la licencia gratuita con atribución.
 */
export function pic(name, size = 24, alt = '') {
  const el = document.createElement('img');
  el.src = `assets/icons/${name}.webp`; // (v5.1.0) WebP sin pérdida (antes PNG)
  el.width = size;
  el.height = size;
  el.alt = alt;
  if (!alt) el.setAttribute('aria-hidden', 'true');
  el.decoding = 'async';
  el.draggable = false;
  el.className = `pic pic--${name}`;
  return el;
}
