/**
 * FrostPom — (v6.0.0) Aurora: el código de 6 dígitos en 6 cajitas (AV-codigo).
 * El campo de verdad sigue siendo uno solo (para pegar, autocompletar y lectores de pantalla):
 * va encima, transparente, y las cajitas solo muestran lo que tiene.
 */
import { h } from './dom.js';

export function codeBoxes(input, { length = 6, onFull = null } = {}) {
  const boxes = Array.from({ length }, () => h('span', { class: 'code-box' }));
  const wrap = h('div', { class: 'code-boxes' }, h('div', { class: 'code-boxes__row', 'aria-hidden': 'true' }, ...boxes), input);
  input.classList.add('code-boxes__input');
  let fired = '';
  const paint = () => {
    const digits = input.value.replace(/\D+/g, '').slice(0, 10);
    if (digits !== input.value) input.value = digits;
    const focused = document.activeElement === input;
    boxes.forEach((b, i) => {
      b.textContent = digits[i] || '';
      b.classList.toggle('is-filled', !!digits[i]);
      b.classList.toggle('is-current', focused && i === Math.min(digits.length, length - 1));
    });
    if (onFull && digits.length === length && fired !== digits) { fired = digits; onFull(digits); }
  };
  for (const ev of ['input', 'focus', 'blur', 'keyup', 'select']) input.addEventListener(ev, paint);
  paint();
  return wrap;
}
