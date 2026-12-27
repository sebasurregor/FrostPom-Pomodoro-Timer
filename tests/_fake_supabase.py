"""
Supabase SIMULADO para las pruebas en navegador (e2e_ranking.py, e2e_cuentas.py y
e2e_multidispositivo.py): Auth (cuentas anónimas, correo + contraseña, códigos de recuperación) y
las funciones del servidor (ranking, progreso de las cuentas en línea y, desde la v4.5, el reloj en
vivo), en memoria. Las reglas reales se prueban aparte en PostgreSQL: server/supabase/test/run_local.sh
"""
import _red_aislada  # noqa: F401 (corta el Cloudflare de verdad)
import json, re, time, datetime, base64, hashlib
from urllib.parse import urlparse, parse_qs, urlencode

BLOCK_RE = re.compile(r'^[A-Za-z0-9-]{8,64}$')
DEVICE_RE = re.compile(r'^[A-Za-z0-9-]{4,32}$')


def iso(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, tz=datetime.timezone.utc).isoformat(timespec='milliseconds')


def parse_iso(v):
    try:
        return int(datetime.datetime.fromisoformat(str(v).replace('Z', '+00:00')).timestamp() * 1000)
    except Exception:
        return None


# (v4.7.0) Sin suscripción (como get_entitlements / premium-sync)
NO_PREMIUM = {'premium': False, 'status': 'none', 'store': None, 'product': None, 'period_type': None,
              'expires_at': None, 'will_renew': False, 'billing_issue': False, 'sandbox': False}


class FakeSupabase:
    """Lo mínimo de Supabase Auth (anónimas, correo + contraseña, códigos) y de las funciones
    del ranking y de las cuentas en línea, en memoria."""

    def __init__(self):
        self.n = 0
        self.users = {}      # uid -> {anon, email}
        # (v4.9.0) Entrar con Google, Microsoft, Discord: el correo que "devuelve" cada proveedor,
        # los códigos de un solo uso (código -> {challenge, provider}) y qué responde el proveedor
        self.oauth_email = {'google': 'ana.google@gmail.com', 'azure': 'ana@outlook.com', 'discord': 'ana.discord@gmail.com', 'facebook': 'ana.fb@gmail.com'}
        self.oauth_codes = {}
        self.oauth_deny = False
        self.tokens = {}     # access -> uid
        self.refresh = {}    # refresh -> uid
        self.profiles = {}   # uid -> {username, country, avatar, show, xp}
        self.minutes = {}    # uid -> minutos de la semana
        self.sessions = {}   # sid -> {uid, planned, status}
        self.codes = {}
        self.calls = []      # (fn, args, uid)
        self.abort = set()   # funciones (o 'signup', 'token') que fallan "sin internet"
        self.saves = {}      # uid -> {data, version}
        self.require_captcha = False   # como "Enable CAPTCHA protection" en Supabase
        self.captcha_tokens = []       # (ruta, token) recibidos
        self.guarded_at = []           # (v4.5.2) a qué hora llegó cada una (time.time())
        self.used_tokens = set()       # cada token de Turnstile sirve una sola vez
        self.reports = []              # (v4.1) (quien reporta, uid reportado, motivo)
        self.timers = {}               # (v4.5) uid -> {state, version, at (ms), device, window_start, window_count}
        self.claims = {}               # (v4.5) (uid, bloque) -> aparato
        self.skew_ms = 0               # (v4.5) la prueba adelanta el reloj del servidor junto con los aparatos
        self.missing = set()           # funciones que "todavía no existen" (schema.sql viejo)
        self.ws_conns = []             # (v4.5.1) conexiones de Realtime: {ws, uid, topic}
        self.notified = []             # (v4.5.1) avisos enviados: (uid, payload)
        self.realtime_off = False      # (v4.5.1) como un proyecto sin la política de Realtime
        self.revoke_on_password = True # (v4.5.1) como Supabase: cambiar la contraseña cierra las OTRAS sesiones
        self.entitlements = {}         # (v4.7.0) uid -> Premium según el servidor (lo que devuelve get_entitlements)
        self.rc = {}                   # (v4.7.0) uid -> lo que "RevenueCat" sabe (premium-sync lo copia al servidor)
        self.sync_status = None        # (v4.7.0) forzar una respuesta de premium-sync (404 = no desplegada, 429…)
        # (v5.3.0) Como "Confirm email" en Supabase: crear una cuenta con correo no da sesión, envía un
        # código (siempre 123456 aquí) y entrar con contraseña falla hasta escribirlo
        self.confirm_email = False
        self.obfuscate_existing = True # con "Confirm email" encendido, un correo ya confirmado responde un usuario de mentira
        self.email_wait_s = 60         # Supabase no envía otro correo a la misma dirección antes de 60 s
        self.mails = []                # (tipo, correo) de cada código "enviado"
        seeds = [('Zorro.lector', 'MX', '🦊', 180, None), ('Luna_K', 'ES', '🦉', 95, 'luna@example.com'),
                 ('pingu.sabio', 'CL', '🐧', 60, None), ('Ana_23', 'AR', '🦭', 30, None)]
        for i, (name, country, av, mins, email) in enumerate(seeds):
            uid = f'seed{i}'
            self.users[uid] = {'anon': email is None, 'email': email, 'password': 'Luna2026x' if email else None}
            self.profiles[uid] = {'username': name, 'country': country, 'avatar': av, 'show': True, 'xp': 900}
            self.minutes[uid] = mins

    def new_uid(self):
        self.n += 1
        return f'00000000-0000-4000-8000-{self.n:012d}'  # como los de Supabase (UUID)

    @staticmethod
    def b64(obj):
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip('=')

    def session(self, uid):
        self.n += 1
        u0 = self.users[uid]
        # (v4.5.1) Como en Supabase, el token de acceso es un JWT: la app lee de qué correo es
        claims = {'sub': uid, 'email': (u0.get('email') or '').lower(), 'is_anonymous': bool(u0['anon']), 'role': 'authenticated', 'session_id': str(self.n)}
        acc, ref = f"{self.b64({'alg': 'none'})}.{self.b64(claims)}.sig-{self.n}", f'ref-{uid}-{self.n}'
        self.tokens[acc] = uid
        self.refresh[ref] = uid
        u = self.users[uid]
        return {'access_token': acc, 'refresh_token': ref, 'expires_in': 3600, 'token_type': 'bearer',
                'user': {'id': uid, 'is_anonymous': u['anon'], 'email': u.get('email') or '',
                         'app_metadata': {'provider': u.get('provider') or ('email' if u.get('email') else 'anonymous')}}}

    def add_account(self, email, password, save=None):
        uid = self.new_uid()
        self.users[uid] = {'anon': False, 'email': email, 'password': password}
        if save is not None:
            self.saves[uid] = {'data': save, 'version': 1}
        return uid

    def uid_of(self, email):
        return next((k for k, v in self.users.items() if v.get('email') == email), None)

    def fn_calls(self, fn):
        return [c for c in self.calls if c[0] == fn]

    def now_ms(self):
        return int(time.time() * 1000) + self.skew_ms

    def timer_row(self, uid, accepted=None):
        t = self.timers.get(uid)
        row = {'state': t['state'], 'version': t['version'], 'action_at': iso(t['at']), 'device': t['device']} if t else \
              {'state': None, 'version': 0, 'action_at': None, 'device': None}
        row['server_now'] = iso(self.now_ms())
        row['progress_version'] = (self.saves.get(uid) or {}).get('version', 0)
        if accepted is not None:
            row['accepted'] = accepted
        return row

    @staticmethod
    def timer_valid(p):
        if not isinstance(p, dict) or len(json.dumps(p)) > 2048:
            return False
        if p.get('mode') not in ('study', 'break', 'long') or p.get('status') not in ('idle', 'running', 'paused'):
            return False
        d = p.get('durationSec')
        if isinstance(d, bool) or not isinstance(d, (int, float)) or not 60 <= d <= 10800:
            return False
        b = p.get('block')
        return b is None or (isinstance(b, str) and BLOCK_RE.match(b) is not None)

    def handle(self, route):
        req = route.request
        path = urlparse(req.url).path
        try:
            body = json.loads(req.post_data or '{}')
        except Exception:
            body = {}
        bearer = (req.headers.get('authorization') or '').replace('Bearer ', '')
        uid = self.tokens.get(bearer)

        def ok(data, status=200):
            route.fulfill(status=status, content_type='application/json', body=json.dumps(data))

        # CAPTCHA: crear cuentas, entrar con contraseña y pedir códigos (no renovar ni /verify)
        guarded = path in ('/auth/v1/signup', '/auth/v1/recover', '/auth/v1/resend') or (path == '/auth/v1/token' and 'grant_type=password' in req.url)
        if guarded and req.method == 'POST':
            tok = (body.get('gotrue_meta_security') or {}).get('captcha_token')
            self.captcha_tokens.append((path, tok))
            self.guarded_at.append(time.time())  # (v4.5.2) cuándo llegó (para medir si se esperó a Cloudflare)
            if self.require_captcha and (not tok or not str(tok).startswith('tok-') or tok in self.used_tokens):
                return ok({'code': 400, 'error_code': 'captcha_failed', 'msg': 'captcha protection: request disallowed (captcha verification process failed)'}, 400)
            if tok:
                self.used_tokens.add(tok)

        # (v4.9.0) OAuth con PKCE: /authorize "pasa por Google" y vuelve a redirect_to con ?code=…
        if path == '/auth/v1/authorize':
            q = parse_qs(urlparse(req.url).query)
            prov = (q.get('provider') or [''])[0]
            back = (q.get('redirect_to') or [''])[0]
            self.calls.append(('oauth_authorize', {'provider': prov, 'redirect_to': back, 'method': (q.get('code_challenge_method') or [''])[0], 'scopes': (q.get('scopes') or [''])[0]}, None))
            if self.oauth_deny:
                loc = back + ('&' if '?' in back else '?') + urlencode({'error': 'access_denied', 'error_description': 'The user denied'})
            else:
                code = f'code-{len(self.oauth_codes) + 1}-abcdefgh'
                self.oauth_codes[code] = {'challenge': (q.get('code_challenge') or [''])[0], 'provider': prov}
                loc = back + ('&' if '?' in back else '?') + urlencode({'code': code})
            return route.fulfill(status=302, headers={'Location': loc}, body='')
        if path == '/auth/v1/token' and 'grant_type=pkce' in req.url:
            info = self.oauth_codes.pop(body.get('auth_code'), None)
            ver = str(body.get('code_verifier') or '')
            want = base64.urlsafe_b64encode(hashlib.sha256(ver.encode()).digest()).decode().rstrip('=')
            if not info or want != info['challenge']:
                return ok({'error_code': 'flow_state_not_found', 'msg': 'invalid flow state, no valid flow state found'}, 404)
            email = self.oauth_email.get(info['provider'])
            u = self.uid_of(email) if email else None
            if not u:
                u = self.new_uid(); self.users[u] = {'anon': False, 'email': email, 'provider': info['provider']}
            self.calls.append(('oauth_login', {'provider': info['provider'], 'email': email}, u))
            return ok(self.session(u))

        if path == '/auth/v1/signup':
            if 'signup' in self.abort:
                return route.abort()
            if body.get('email') and self.confirm_email:
                # (v5.3.0) Como GoTrue con "Confirm email" encendido (signup.go)
                email = body['email']
                u = self.uid_of(email)
                if u and self.users[u].get('confirmed', True):
                    self.calls.append(('signup_repeated', {'email': email}, u))
                    if self.obfuscate_existing:
                        return ok({'id': 'fake-' + str(self.n), 'email': email, 'identities': [], 'confirmation_sent_at': iso(self.now_ms())})
                    return ok({'code': 422, 'error_code': 'user_already_exists', 'msg': 'User already registered'}, 422)
                if u:  # sin confirmar: no se cambia nada ("no sabemos si es su dueño"), solo se reenvía el código
                    if time.time() - self.users[u].get('sent_at', 0) < self.email_wait_s:
                        return ok({'code': 429, 'error_code': 'over_email_send_rate_limit', 'msg': 'For security purposes, you can only request this after 42 seconds.'}, 429)
                else:
                    u = self.new_uid(); self.users[u] = {'anon': False, 'email': email, 'password': body.get('password'), 'confirmed': False}
                self.users[u]['sent_at'] = time.time()
                self.mails.append(('signup', email))
                self.calls.append(('email_signup', {'email': email, 'confirm': True}, u))
                return ok({'id': u, 'email': email, 'identities': [{'provider': 'email'}], 'confirmation_sent_at': iso(self.now_ms())})
            if body.get('email'):
                email = body['email']
                if any(u.get('email') == email for u in self.users.values()):
                    return ok({'code': 422, 'error_code': 'user_already_exists', 'msg': 'User already registered'}, 422)
                nu = self.new_uid(); self.users[nu] = {'anon': False, 'email': email, 'password': body.get('password')}
                self.calls.append(('email_signup', {'email': email}, nu))
                return ok(self.session(nu))
            nu = self.new_uid(); self.users[nu] = {'anon': True, 'email': None}
            self.calls.append(('anon_signup', {}, nu))
            return ok(self.session(nu))
        if path == '/auth/v1/token' and 'grant_type=password' in req.url:
            if 'token' in self.abort:
                return route.abort()
            u = self.uid_of(body.get('email'))
            if not u or self.users[u].get('password') != body.get('password'):
                return ok({'code': 400, 'error_code': 'invalid_credentials', 'msg': 'Invalid login credentials'}, 400)
            if self.users[u].get('confirmed') is False:  # (v5.3.0) como GoTrue (token.go)
                return ok({'code': 400, 'error_code': 'email_not_confirmed', 'msg': 'Email not confirmed'}, 400)
            self.calls.append(('password_login', {'email': body.get('email')}, u))
            return ok(self.session(u))
        if path == '/auth/v1/user' and req.method == 'PUT':
            if not uid:
                return ok({'msg': 'JWT expired'}, 401)
            if self.users[uid].get('password') == body.get('password'):
                return ok({'error_code': 'same_password', 'msg': 'New password should be different'}, 422)
            self.users[uid]['password'] = body.get('password')
            self.calls.append(('update_password', {}, uid))
            if self.revoke_on_password:
                # (v4.5.1) Como Supabase (GoTrue): se cierran las OTRAS sesiones de la cuenta
                n = bearer.rsplit('-', 1)[-1]
                for t in [t for t, u in self.refresh.items() if u == uid and t.rsplit('-', 1)[-1] != n]:
                    self.refresh.pop(t, None)
            return ok({'id': uid})
        if path == '/auth/v1/token':
            u = self.refresh.pop(body.get('refresh_token'), None)
            if not u or u not in self.users:
                return ok({'error_code': 'refresh_token_not_found', 'msg': 'Invalid Refresh Token'}, 400)
            return ok(self.session(u))
        if path == '/auth/v1/recover':
            return ok({})
        if path == '/auth/v1/resend':
            # (v5.3.0) Volver a enviar el código de una cuenta sin confirmar
            u = self.uid_of(body.get('email'))
            self.calls.append(('resend', {'email': body.get('email'), 'type': body.get('type')}, u))
            if u and self.users[u].get('confirmed') is False:
                if time.time() - self.users[u].get('sent_at', 0) < self.email_wait_s:
                    return ok({'code': 429, 'error_code': 'over_email_send_rate_limit', 'msg': 'For security purposes, you can only request this after 42 seconds.'}, 429)
                self.users[u]['sent_at'] = time.time()
                self.mails.append(('signup', body.get('email')))
            return ok({})
        if path == '/auth/v1/verify':
            if body.get('token') != '123456':
                return ok({'error_code': 'otp_expired', 'msg': 'Token has expired or is invalid'}, 403)
            if body.get('type') == 'signup':
                # (v5.3.0) Confirmar el correo de una cuenta nueva: queda confirmada y entrega la sesión
                u = self.uid_of(body.get('email'))
                if not u:
                    return ok({'error_code': 'otp_expired', 'msg': 'Token has expired or is invalid'}, 403)
                self.users[u]['confirmed'] = True
                self.calls.append(('verify_signup', {'email': body.get('email')}, u))
                return ok(self.session(u))
            u = next((k for k, v in self.users.items() if v.get('email') == body.get('email')), None)
            if not u:
                u = self.new_uid(); self.users[u] = {'anon': False, 'email': body.get('email')}
            self.users[u]['confirmed'] = True  # (v5.3.0) como Supabase: recuperar con el código también confirma el correo
            return ok(self.session(u))
        if path == '/auth/v1/logout':
            # Como Supabase: sin ?scope=local cierra la sesión en TODOS los equipos de esa cuenta
            scope = parse_qs(urlparse(req.url).query).get('scope', ['global'])[0]
            self.calls.append(('logout', {'scope': scope}, uid))
            if uid:
                n = bearer.rsplit('-', 1)[-1]
                for t in [t for t, u in self.refresh.items() if u == uid and (scope == 'global' or t.rsplit('-', 1)[-1] == n)]:
                    self.refresh.pop(t, None)
                for t in [t for t, u in self.tokens.items() if u == uid and (scope == 'global' or t == bearer)]:
                    self.tokens.pop(t, None)
            return route.fulfill(status=204, body='')
        # (v4.7.0) La Edge Function premium-sync: revisa la sesión y le "pregunta a RevenueCat"
        if path == '/functions/v1/premium-sync':
            self.calls.append(('premium-sync', {}, uid))
            if self.sync_status:
                return ok({'error': 'forced'}, self.sync_status)
            if not uid:
                return ok({'error': 'auth'}, 401)
            if self.users[uid]['anon']:
                return ok({'error': 'account_required'}, 403)
            st = dict(self.rc.get(uid) or NO_PREMIUM)
            self.entitlements[uid] = st
            self.notify(uid, {'k': 'e'})
            return ok({**st, 'saved': True, 'management_url': 'https://play.google.com/store/account/subscriptions?sku=frostpom_premium&package=com.startupprometeus.frostpom'})
        if not path.startswith('/rest/v1/rpc/'):
            return ok({'msg': 'not found'}, 404)

        fn = path.rsplit('/', 1)[1]
        if fn in self.abort:
            return route.abort()
        self.calls.append((fn, body, uid))
        if fn in self.missing:
            return ok({'code': 'PGRST202', 'message': 'Could not find the function'}, 404)
        if fn == 'username_available':
            name = str(body.get('p_username', '')).lower()
            return ok(not any(p['username'].lower() == name and k != uid for k, p in self.profiles.items()))
        if fn == 'get_leaderboard':
            rows = [(k, p, self.minutes.get(k, 0)) for k, p in self.profiles.items() if p['show'] and not p.get('hidden') and self.minutes.get(k, 0) > 0]
            rows.sort(key=lambda r: (-r[2], r[1]['username'].lower()))
            out, pos, prev = [], 0, None
            for i, (k, p, m) in enumerate(rows):
                if m != prev:
                    pos = i + 1
                prev = m
                out.append({'pos': pos, 'username': p['username'], 'country': p['country'], 'avatar': p['avatar'], 'minutes': m, 'xp': p['xp'], 'is_me': k == uid})
            return ok(out[: int(body.get('p_limit') or 50)])
        if not uid:
            return ok({'code': 'PGRST301', 'message': 'JWT expired'}, 401)
        if fn == 'set_profile':
            name = body['p_username']
            if any(p['username'].lower() == name.lower() and k != uid for k, p in self.profiles.items()):
                return ok({'code': '23505', 'message': 'name_taken'}, 409)
            prev = self.profiles.get(uid, {})
            same = prev.get('username', '').lower() == name.lower()
            self.profiles[uid] = {'username': name, 'country': body.get('p_country'), 'avatar': body.get('p_avatar') or '🐧', 'show': body.get('p_show', True), 'xp': prev.get('xp', 0)}
            # (v4.8.2) Opción a del autor: con el MISMO nombre sigue escondido; con uno nuevo vuelve y se borran sus reportes
            if same and prev.get('hidden'):
                self.profiles[uid]['hidden'] = True
            if prev and not same:
                self.reports = [r for r in self.reports if r[1] != uid]
            return ok([{'username': name, 'show_on_board': self.profiles[uid]['show']}])
        if fn == 'my_board_status':  # (v4.8.2) 'blocked' lo simula la prueba con profiles[uid]['blocked']
            prof = self.profiles.get(uid)
            if not prof:
                return ok([{'username': None, 'status': 'none'}])
            st = 'blocked' if prof.get('blocked') else 'hidden' if prof.get('hidden') else 'optout' if not prof['show'] else 'ok'
            return ok([{'username': prof['username'], 'status': st}])
        if fn == 'report_name':  # (v4.1) mismas reglas que server/supabase/schema.sql
            if body.get('p_reason') not in ('ofensivo', 'suplantacion', 'datos', 'otro'):
                return ok({'code': '22023', 'message': 'Motivo no válido'}, 400)
            if sum(1 for r in self.reports if r[0] == uid) >= 20:
                return ok({'code': '54000', 'message': 'too_many_reports'}, 400)
            name = str(body.get('p_username', '')).strip().lower()
            target = next((k for k, p in self.profiles.items() if p['username'].lower() == name and p['show'] and not p.get('hidden')), None)
            if target and target != uid and not any(r[0] == uid and r[1] == target for r in self.reports):
                self.reports.append((uid, target, body['p_reason']))
                if len({r[0] for r in self.reports if r[1] == target}) >= 3:
                    self.profiles[target]['hidden'] = True
            return route.fulfill(status=204, body='')
        if fn == 'set_board_visibility':
            self.profiles[uid]['show'] = bool(body.get('p_show'))
            return route.fulfill(status=204, body='')
        if fn == 'start_session':
            self.n += 1
            sid = f'5e550000-0000-4000-8000-{self.n:012d}'  # como los de Supabase (UUID)
            self.sessions[sid] = {'uid': uid, 'planned': body['p_planned_sec'], 'status': 'active'}
            return ok(sid)
        if fn == 'finish_session':
            s = self.sessions.get(body.get('p_session_id'))
            if not s or s['uid'] != uid or s['status'] != 'active':
                return ok({'code': 'P0002', 'message': 'Sesión no encontrada o ya terminada'}, 404)
            s['status'] = 'done'
            credit = min(int(body.get('p_actual_sec') or 0), s['planned'])
            self.minutes[uid] = self.minutes.get(uid, 0) + credit // 60
            if body.get('p_xp') is not None:
                self.profiles[uid]['xp'] = int(body['p_xp'])
            return ok([{'credited_sec': credit, 'capped': False}])
        if fn == 'create_transfer_code':
            code = f'code-{uid}'
            self.codes[code] = uid
            return ok(code)
        if fn == 'redeem_transfer_code':
            src = self.codes.pop(body.get('p_code'), None)
            if not src:
                return ok({'code': 'P0002', 'message': 'code_invalid'}, 404)
            if src in self.profiles and uid not in self.profiles:
                self.profiles[uid] = self.profiles.pop(src)
                self.minutes[uid] = self.minutes.pop(src, 0)
            if self.users.get(src, {}).get('anon'):
                self.users.pop(src, None)
            return ok(True)
        if fn == 'export_my_data':
            return ok({'profile': self.profiles.get(uid), 'daily_totals': [], 'sessions': [s for s in self.sessions.values() if s['uid'] == uid]})
        if fn == 'delete_my_account':
            self.profiles.pop(uid, None); self.minutes.pop(uid, None)
            if self.users.get(uid, {}).get('anon'):
                self.users.pop(uid, None)
            return route.fulfill(status=204, body='')
        if fn in ('load_progress', 'save_progress') and self.users.get(uid, {}).get('anon'):
            return ok({'code': '42501', 'message': 'account_required'}, 403)
        if fn == 'load_progress':
            sv = self.saves.get(uid)
            return ok([] if not sv else [{'data': sv['data'], 'version': sv['version'], 'updated_at': '2026-11-08T12:00:00Z'}])
        if fn == 'save_progress':
            data = dict(body.get('p_data') or {})
            data.pop('account', None)
            if isinstance(data.get('profile'), dict):
                data['profile'] = {**data['profile']}; data['profile'].pop('photo', None)
            sv = self.saves.get(uid)
            if sv and int(body.get('p_base_version') or 0) != sv['version']:
                return ok({'code': '40001', 'message': 'save_conflict', 'details': str(sv['version'])}, 409)
            v = (sv['version'] + 1) if sv else 1
            self.saves[uid] = {'data': data, 'version': v}
            self.notify(uid, {'k': 'p', 'v': v})
            return ok(v)
        if fn == 'account_status':  # (v4.5.1)
            if self.users.get(uid, {}).get('anon'):
                return ok({'code': '42501', 'message': 'account_required'}, 403)
            prof = self.profiles.get(uid)
            return ok([{'has_progress': uid in self.saves, 'board_name': prof['username'] if prof else None, 'board_minutes': self.minutes.get(uid, 0)}])
        if fn == 'delete_my_cloud_account':
            self.saves.pop(uid, None); self.profiles.pop(uid, None); self.minutes.pop(uid, None); self.users.pop(uid, None)
            self.timers.pop(uid, None)
            for k in [k for k in self.claims if k[0] == uid]:
                self.claims.pop(k)
            return route.fulfill(status=204, body='')
        # (v4.5) El reloj en vivo: mismas reglas que server/supabase/schema.sql
        if fn in ('get_timer', 'set_timer', 'claim_block') and self.users.get(uid, {}).get('anon'):
            return ok({'code': '42501', 'message': 'account_required'}, 403)
        if fn == 'get_timer':
            return ok([self.timer_row(uid)])
        if fn == 'set_timer':
            st, dev = body.get('p_state'), str(body.get('p_device') or '')
            if not self.timer_valid(st) or not DEVICE_RE.match(dev):
                return ok({'code': '22023', 'message': 'timer_invalid'}, 400)
            now = self.now_ms()
            at = parse_iso(body.get('p_action_at')) or now
            at = min(max(at, now - 86400000), now)
            t = self.timers.get(uid)
            if not t:
                self.timers[uid] = {'state': st, 'version': 1, 'at': at, 'device': dev, 'window_start': now, 'window_count': 1}
                row = self.timer_row(uid, True)
                route.fulfill(status=200, content_type='application/json', body=json.dumps([row]))
                self.notify(uid, {'k': 't', 'v': 1, 'd': dev})
                return
            if t['window_start'] > now - 60000:
                if t['window_count'] >= 30:
                    return ok({'code': '54000', 'message': 'timer_rate'}, 400)
                t['window_count'] += 1
            else:
                t['window_start'], t['window_count'] = now, 1
            accepted = at > t['at'] or (at == t['at'] and dev == t['device'])
            if accepted:
                t.update(state=st, version=t['version'] + 1, at=at, device=dev)
            route.fulfill(status=200, content_type='application/json', body=json.dumps([self.timer_row(uid, accepted)]))
            if accepted:
                self.notify(uid, {'k': 't', 'v': t['version'], 'd': dev})
            return
        if fn == 'get_entitlements':
            if not uid:
                return ok({'code': 'PGRST301', 'message': 'JWT expired'}, 401)
            if self.users[uid]['anon']:
                return ok({'code': '42501', 'message': 'account_required'}, 403)
            e = self.entitlements.get(uid)
            return ok([e] if e else [])
        if fn == 'claim_block':
            block, dev = body.get('p_block'), (str(body.get('p_device') or '')[:32] or None)
            if not isinstance(block, str) or not BLOCK_RE.match(block):
                return ok({'code': '22023', 'message': 'block_invalid'}, 400)
            key = (uid, block)
            if key not in self.claims:
                self.claims[key] = dev
                return ok(True)
            return ok(dev is not None and self.claims[key] == dev)
        return ok({'code': 'PGRST202', 'message': 'Could not find the function'}, 404)

    # ------------------------------------------------------------------
    # (v4.5.1) Supabase Realtime (lo mínimo del protocolo de Phoenix): canal privado por cuenta
    # ------------------------------------------------------------------
    def ws_connect(self, ws):
        conn = {'ws': ws, 'uid': None, 'topic': None}
        self.ws_conns.append(conn)
        ws.on_message(lambda m: self.ws_message(conn, m))
        # (Sin ws.on_close: en Playwright 1.63 ese aviso falla con KeyError 'reason'. Las conexiones
        # cerradas se quedan en la lista; enviarles no hace nada.)

    def ws_reply(self, conn, topic, ref, ok=True, response=None):
        conn['ws'].send(json.dumps({'topic': topic, 'event': 'phx_reply', 'ref': ref,
                                    'payload': {'status': 'ok' if ok else 'error', 'response': response or {}}}))

    def ws_message(self, conn, raw):
        try:
            m = json.loads(raw)
        except Exception:
            return
        ev, topic, ref, payload = m.get('event'), m.get('topic'), m.get('ref'), m.get('payload') or {}
        if ev == 'heartbeat':
            return self.ws_reply(conn, 'phoenix', ref)
        if ev == 'phx_join':
            uid = self.tokens.get(payload.get('access_token'))
            private = ((payload.get('config') or {}).get('private')) is True
            # Como la política de realtime.messages: solo cuentas con sesión, solo SU canal y privado
            if self.realtime_off or not uid or not private or topic != f'realtime:frostpom:{uid}':
                self.calls.append(('rt_refused', {'topic': topic}, uid))
                return self.ws_reply(conn, topic, ref, False, {'reason': 'Unauthorized: You do not have permissions to read from this Channel topic'})
            conn.update(uid=uid, topic=topic)
            self.calls.append(('rt_join', {'topic': topic}, uid))
            return self.ws_reply(conn, topic, ref)
        if ev == 'access_token':
            uid = self.tokens.get(payload.get('access_token'))
            self.calls.append(('rt_token', {}, uid))
            return

    def notify(self, uid, payload):
        for c in list(self.ws_conns):
            if c['uid'] == uid and c['topic']:
                try:
                    c['ws'].send(json.dumps({'topic': c['topic'], 'event': 'broadcast', 'ref': None,
                                             'payload': {'type': 'broadcast', 'event': 'cambio', 'payload': payload}}))
                except Exception:
                    pass
        self.notified.append((uid, payload))

    def ws_disconnect_all(self):
        for c in list(self.ws_conns):
            try:
                c['ws'].close()
            except Exception:
                pass
