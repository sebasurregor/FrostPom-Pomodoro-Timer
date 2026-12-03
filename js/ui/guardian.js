/*
 * FrostPom — (v5.0.0) El permiso del adulto para las cuentas en línea de 13 a 17 años.
 *
 * En Colombia (Ley 1581 de 2012 y Decreto 1377 de 2013), los datos de una persona menor de 18 años se
 * tratan con la autorización de su madre, padre o acudiente. Las cuentas de menores de 13 nunca salen
 * del dispositivo, así que esta casilla solo aparece entre los 13 y los 17 años, y solo al crear o
 * conectar una cuenta en línea (con correo y contraseña, o con Google, Microsoft o Discord).
 * Decisión del autor (2 dic 2026). La política de privacidad (punto 8) y los términos (punto 3) lo explican.
 */
import { h } from './dom.js';
import * as BOARD from '../board.js';

/** ¿Tiene entre 13 y 17 años? (birth = 'AAAA-MM'; '' = no se sabe todavía) */
export const isTeen = (birth, now = new Date()) => !!birth && BOARD.oldEnough(birth, now) && BOARD.ageYears(birth, now) < 18;

export const GUARDIAN_LABEL = 'Mi madre, padre o acudiente sabe que uso FrostPom y está de acuerdo.';
export const GUARDIAN_MISSING = 'Para tener cuenta en línea antes de los 18 años, cuéntale a tu madre, padre o acudiente y marca la casilla de su permiso.';

/**
 * La casilla (escondida hasta que el mes y el año digan 13 a 17 años).
 * update(birth): la muestra o la esconde · ok(birth): ¿puede seguir? · focus(): lleva el foco a la casilla.
 */
export function guardianField(id) {
  const box = h('input', { type: 'checkbox', id, 'aria-describedby': `${id}Why` });
  const row = h('div', { class: 'guardian', hidden: true },
    h('label', { class: 'check-row', for: id }, box, h('span', { text: GUARDIAN_LABEL })),
    h('p', { class: 'acc-hint', id: `${id}Why`, text: 'Lo pedimos porque tienes menos de 18 años.' }));
  return {
    node: row,
    box,
    update(birth) { row.hidden = !isTeen(birth); },
    ok(birth) { return !isTeen(birth) || box.checked; },
    focus() { box.focus(); },
  };
}
