// FrostPom v6.0.0 — el cofre (ad-rules.js): cuándo aparece y qué rareza sale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/ad-rules.js';

test('cofre: aparece con el número al azar y como máximo los del día', () => {
  const day = '2026-12-20';
  const r = R.rules();
  assert.equal(R.chestDue(null, day, 0), true, 'con 0 sale');
  assert.equal(R.chestDue(null, day, 0.99), false, 'con 0,99 no sale');
  let c = null;
  for (let i = 0; i < r.chestPerDay; i++) c = R.chestShown(c, day);
  assert.equal(R.today(c, day).chests, r.chestPerDay);
  assert.equal(R.chestDue(c, day, 0), false, 'ya salieron los del día');
  assert.equal(R.chestDue(c, '2026-12-21', 0), true, 'al otro día vuelve a poder salir');
});

test('cofre: la rareza sigue los pesos y las gemas salen de las del anuncio', () => {
  const per = R.rules().gemsPerAd;
  assert.equal(R.chestRarity(0).id, 'comun');
  assert.equal(R.chestRarity(0.69).id, 'comun');
  assert.equal(R.chestRarity(0.71).id, 'raro');
  assert.equal(R.chestRarity(0.96).id, 'epico');
  assert.equal(R.chestRarity(1).id, 'epico');
  assert.equal(R.chestRarity(0).gems, 2 * per);
  assert.equal(R.chestRarity(0.8).gems, 4 * per);
  assert.equal(R.chestRarity(0.99).gems, 6 * per);
  assert.ok(R.chestRarity(0.99).gems <= 100, 'el motor no deja más de 100 gemas por vez');
});

test('cofre: los contadores de antes siguen igual', () => {
  const t = R.today({ day: 'x', pomos: 2, sec: 60, gems: 1 }, 'x');
  assert.deepEqual(t, { day: 'x', pomos: 2, sec: 60, gems: 1, chests: 0 });
});
