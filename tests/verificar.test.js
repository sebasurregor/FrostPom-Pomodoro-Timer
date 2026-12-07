/*
 * (v5.3.0) Confirmar el correo con un código al crear la cuenta ("Confirm email" encendido en
 * Supabase). Se simula la API de Supabase Auth con un fetch de mentira.
 * Ejecuta: node --test tests/ (o npm test)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as CLOUD from '../js/cloud.js';

/** fetch de mentira: handler(ruta, cuerpo) → [estado, respuesta]. Devuelve la lista de llamadas. */
function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    const path = String(url).replace(/^.*\/auth\/v1/, '');
    calls.push({ path, body });
    const [status, data] = handler(path, body);
    return { ok: status >= 200 && status < 300, status, json: async () => data };
  };
  return calls;
}
const session = { access_token: 'a.b.c', refresh_token: 'r1', expires_in: 3600, user: { id: 'u1', email: 'ana@x.com' } };

test('verificar (v5.3.0): crear la cuenta sin sesión = llegó un código ("confirm")', async () => {
  const calls = mockFetch(() => [200, { id: 'u1', email: 'ana@x.com', identities: [{ provider: 'email' }] }]);
  await assert.rejects(CLOUD.signUp(' Ana@X.com', 'Pingu2026'), (e) => e.kind === 'confirm');
  assert.equal(calls[0].path, '/signup');
  assert.equal(calls[0].body.email, 'ana@x.com', 'el correo va limpio y en minúsculas');
});

test('verificar (v5.3.0): un correo que ya tiene cuenta es "exists" (también con el usuario de mentira)', async () => {
  // Supabase con "Confirm email" encendido no da error: responde un usuario sin identidades
  mockFetch(() => [200, { id: 'falso', email: 'ana@x.com', identities: [] }]);
  await assert.rejects(CLOUD.signUp('ana@x.com', 'Pingu2026'), (e) => e.kind === 'exists');
  mockFetch(() => [422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' }]);
  await assert.rejects(CLOUD.signUp('ana@x.com', 'Pingu2026'), (e) => e.kind === 'exists');
  // Con "Confirm email" apagado, entra enseguida (como antes)
  mockFetch(() => [200, session]);
  const s = await CLOUD.signUp('ana@x.com', 'Pingu2026');
  assert.equal(s.uid, 'u1');
});

test('verificar (v5.3.0): el código se comprueba como "signup" y entrega la sesión', async () => {
  const calls = mockFetch((path, body) => (body.token === '123456' ? [200, session] : [403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' }]));
  const s = await CLOUD.verifySignupCode('Ana@X.com', '123 456');
  assert.equal(s.uid, 'u1');
  assert.deepEqual(calls[0], { path: '/verify', body: { type: 'signup', email: 'ana@x.com', token: '123456' } });
  await assert.rejects(CLOUD.verifySignupCode('ana@x.com', '999999'), (e) => e.kind === 'badcode');
  const n = calls.length;
  await assert.rejects(CLOUD.verifySignupCode('ana@x.com', '12'), (e) => e.kind === 'badcode');
  assert.equal(calls.length, n, 'un código incompleto ni siquiera se envía');
});

test('verificar (v5.3.0): reenviar el código y esperar los 60 s de Supabase', async () => {
  const calls = mockFetch(() => [200, {}]);
  await CLOUD.resendSignupCode('ana@x.com');
  assert.deepEqual(calls[0], { path: '/resend', body: { type: 'signup', email: 'ana@x.com' } });
  mockFetch(() => [429, { code: 429, error_code: 'over_email_send_rate_limit', msg: 'For security purposes, you can only request this after 42 seconds.' }]);
  await assert.rejects(CLOUD.resendSignupCode('ana@x.com'), (e) => e.kind === 'rate');
  // /resend también lleva el CAPTCHA cuando está encendido (Supabase lo exige ahí)
  const src = readFileSync(new URL('../js/cloud.js', import.meta.url), 'utf8');
  assert.match(src, /path === '\/resend'/);
});

test('verificar (v5.3.0): entrar con una cuenta sin confirmar es "unconfirmed" y se explica', async () => {
  mockFetch(() => [400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' }]);
  await assert.rejects(CLOUD.signIn('ana@x.com', 'Pingu2026'), (e) => e.kind === 'unconfirmed');
  assert.match(CLOUD.errorText({ kind: 'unconfirmed' }), /no está confirmado/);
});
