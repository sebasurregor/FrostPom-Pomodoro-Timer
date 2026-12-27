-- =====================================================================
-- FrostPom: servidor del ranking global y de las cuentas en línea (Supabase / PostgreSQL 15+)
-- v3.9: ranking global · v4.0: guardar el progreso de las cuentas con correo (sin la foto)
-- v4.1: reportar nombres del ranking (lo piden Google Play y App Store)
-- v4.5: el reloj en vivo en todos tus aparatos (get_timer, set_timer, claim_block)
-- v4.5.1: avisos al instante con Realtime, account_status, herramientas para cuentas cruzadas
--         (account_check, move_name mejorado) y el filtro de nombres más fuerte (review_names)
-- v4.7.0: Premium pagado en Android (Google Play con RevenueCat): entitlements y get_entitlements
--
-- Por qué existe: si el ranking se calculara en el teléfono, cualquiera podría
-- editar sus minutos. Aquí el SERVIDOR mide el tiempo y decide cuánto cuenta.
--
-- Principios:
--  1. Las tablas viven en el esquema "private", que la API pública no expone.
--     El cliente solo puede llamar funciones (RPC) con reglas estrictas.
--  2. Row Level Security activado en todas las tablas y sin políticas: nadie
--     las lee ni escribe directamente, ni siquiera un usuario con sesión.
--  3. El servidor guarda la hora de inicio con su propio reloj. Al terminar,
--     solo se acredita el MENOR entre: lo que dice la app, lo planeado y
--     el tiempo real que pasó en el servidor. Cambiar la hora del teléfono no sirve.
--  4. Máximo 4 h al día en el ranking, igual para todos (premia constancia, no desvelo).
--  5. El nombre público es el nombre de usuario de FrostPom. El servidor lo revisa con las
--     MISMAS reglas que la app (js/identity.js): formato y lista de groserías. No se repite.
--  6. Todos aparecen por defecto y cualquiera puede salir (show_on_board = false).
--     El dueño de la app puede ocultar un nombre inapropiado (hidden = true).
--  7. La edad NO se guarda aquí: la app pregunta el mes y año de nacimiento, lo guarda solo en
--     el dispositivo, y a los menores de 13 años ni siquiera los conecta con este servidor.
--  8. Cada persona puede descargar y borrar sus datos.
--  9. (v4.0) Las cuentas con correo guardan su progreso para entrar desde otro equipo. El
--     servidor quita la foto y los datos de la cuenta local antes de guardarlo. Las cuentas
--     anónimas (las del ranking) no pueden guardar progreso.
-- 10. (v4.1) Quien tiene sesión puede reportar un nombre del ranking (una vez por nombre, máximo
--     20 al día). Con 3 personas distintas, el nombre se oculta solo hasta que el dueño lo revise.
-- 11. (v4.5) Las cuentas con correo comparten el pomodoro en curso entre sus aparatos. Gana la
--     última acción (con la hora del servidor) y cada pomodoro se guarda una sola vez
--     (claim_block), aunque llegue a cero en dos pantallas a la vez.
--
-- Cómo usarlo: Supabase > SQL Editor > pega este archivo > Run. Se puede volver a correr.
-- Paso a paso completo: docs/RANKING-GLOBAL.md
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- Limpieza de la versión anterior de este archivo (v3.4, con apodos generados).
-- Nunca se usó con usuarios reales, así que no hay datos que conservar.
-- ---------------------------------------------------------------------
drop function if exists public.set_profile(int, int, int, boolean);
drop function if exists public.finish_session(uuid, int);
drop function if exists private.animals();
drop function if exists private.adjectives();
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'private' and table_name = 'profiles' and column_name = 'nickname') then
    drop table if exists private.daily_totals;
    drop table if exists private.study_sessions;
    drop table if exists private.profiles;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Reglas que deben coincidir con la app
-- ---------------------------------------------------------------------
-- Máximo que cuenta en el ranking por día (4 horas). En la app: config.leaderboard.dailyCapMin.
create or replace function private.board_daily_cap_sec() returns int
language sql immutable set search_path = '' as $$ select 4 * 60 * 60 $$;

-- (v4.9.1) Tope de gemas al guardar el progreso (save_progress). Las gemas se ganan en el teléfono, así
-- que el servidor no sabe cuántas ganó cada quien; pero sí sabe cuánto es lo MÁS que alguien puede ganar.
-- Cada cuenta tiene un "presupuesto" de gemas que se llena solo con el tiempo:
--   - 150 por día: lo más que da un día muy bueno (misiones 22 + anuncios 50 + subir de rango).
--   - Hasta 3000 guardadas: para lo que llega de golpe (regalo de Premium 1000, logros 500 en total,
--     premio de la temporada, rangos) y para quien estuvo días sin internet.
--   - 5000 la primera vez que una cuenta guarda (el progreso que traía de antes en ese aparato).
--   - Más las gemas COMPRADAS que RevenueCat verificó con Google (private.entitlements.purchased_gems).
-- Cada vez que las gemas suben, se gasta presupuesto. Si alguien sube sus gemas más de lo que alcanza
-- (editándolas a mano), el servidor guarda solo lo permitido. Gastar gemas nunca se recorta.
create or replace function private.gem_rate_per_day() returns int
language sql immutable set search_path = '' as $$ select 150 $$;
create or replace function private.gem_budget_max() returns int
language sql immutable set search_path = '' as $$ select 3000 $$;
create or replace function private.gem_first_save() returns int
language sql immutable set search_path = '' as $$ select 5000 $$;

-- Animales del avatar (js/identity.js: AVATARS). La foto de perfil nunca se sube.
create or replace function private.avatars() returns text[]
language sql immutable set search_path = '' as $$
  select array['🐧','🐻‍❄️','🦭','🐳','🐋','🦈','🐬','🐙','🦑','🦀','🐟','🦦','🦊','🦉','🐺','🐇','🦌','🦞','🦆','🦐']
$$;

-- Groserías, ofensas y suplantación (js/identity.js: BLOCKED_PATTERNS, generado de BLOCKED).
-- Cada letra lleva "+" para atrapar "puuuta" sin bloquear palabras parecidas ("esperanza").
-- (v4.5.1) Generado con: node tools/nombres-sql.mjs
create or replace function private.blocked_patterns() returns text[]
language sql immutable set search_path = '' as $$
  select array[
    'p+u+t+a+','p+u+t+o+','p+u+t+i+t+','m+i+e+r+d+a+','p+e+n+d+e+j+','m+a+r+i+c+a+','m+a+r+i+c+o+n+','m+a+r+i+k+o+n+',
    'm+a+l+p+a+r+i+d+','m+a+l+n+a+c+i+d+','g+o+n+o+r+r+e+a+','h+i+j+u+e+p+u+t+a+','h+i+j+o+d+e+p+u+t+a+','h+d+p+','c+a+r+a+j+o+','v+e+r+g+a+',
    'b+e+r+g+a+','c+h+i+n+g+a+d+','c+h+i+n+g+a+r+','c+u+l+e+r+o+','c+u+l+i+a+o+','c+u+l+i+a+d+o+','j+o+d+e+r+','j+o+d+i+d+',
    'g+i+l+i+p+o+l+l+','i+d+i+o+t+a+','i+m+b+e+c+i+l+','e+s+t+u+p+i+d+','r+e+t+r+a+s+a+d+','m+o+g+o+l+i+c+','s+u+b+n+o+r+m+a+l+','z+o+r+r+a+',
    'p+e+r+r+a+','c+a+b+r+o+n+','p+a+j+e+r+o+','p+a+j+e+r+a+','m+a+m+a+g+u+e+v+o+','m+a+m+a+h+u+e+v+o+','m+a+m+a+b+i+c+h+o+','c+a+r+e+c+h+i+m+b+a+',
    'p+i+r+o+b+','f+o+l+l+a+r+','c+u+l+e+a+r+','m+a+m+a+d+a+','c+h+u+p+a+m+e+l+a+','f+u+c+k+','f+u+k+','f+c+k+',
    'p+h+u+c+k+','s+h+i+t+','b+i+t+c+h+','b+i+a+t+c+h+','b+a+s+t+a+r+d+','a+s+s+h+o+l+e+','a+r+s+e+h+o+l+e+','d+i+c+k+',
    'c+o+c+k+','p+u+s+s+y+','p+o+s+s+y+','c+u+n+t+','w+h+o+r+e+','s+l+u+t+','r+e+t+a+r+d+','s+t+u+p+i+d+',
    't+w+a+t+','w+a+n+k+e+r+','j+i+z+z+','d+i+l+d+o+','d+o+u+c+h+e+b+a+g+','s+e+x+o+','s+e+x+y+','p+o+r+n+o+',
    'p+o+r+n+','x+x+x+','v+i+o+l+a+d+','v+i+o+l+a+r+','b+i+o+l+a+d+','n+u+d+e+','d+e+s+n+u+d+','p+e+n+e+',
    'p+e+n+i+s+','v+a+g+i+n+a+','v+u+l+v+a+','c+l+i+t+o+r+','t+e+t+a+s+','t+e+t+o+n+a+','b+o+o+b+s+','s+e+m+e+n+',
    'e+s+p+e+r+m+a+','o+r+g+a+s+m+','o+r+g+i+a+','o+r+g+y+','m+a+s+t+u+r+b+','c+u+m+s+h+o+t+','b+l+o+w+j+o+b+','h+a+n+d+j+o+b+',
    'm+i+l+f+','h+e+n+t+a+i+','o+n+l+y+f+a+n+s+','h+o+r+n+y+','c+a+c+h+o+n+d+','p+r+o+s+t+i+t+u+t+','s+t+r+i+p+p+e+r+','s+e+x+t+i+n+g+',
    'r+a+p+i+s+t+','i+n+c+e+s+t+','z+o+o+f+i+l+','b+e+s+t+i+a+l+i+d+','p+e+d+o+f+i+l+','p+e+d+o+p+h+i+l+','p+a+e+d+o+p+h+i+l+','p+e+d+o+b+e+a+r+',
    'l+o+l+i+c+o+n+','s+h+o+t+a+c+o+n+','c+o+c+a+i+n+','m+a+r+i+h+u+a+n+','m+a+r+i+g+u+a+n+','m+a+r+i+j+u+a+n+','f+e+n+t+a+n+i+l+','f+e+n+t+a+n+y+l+',
    'm+e+t+a+n+f+e+t+','c+r+y+s+t+a+l+m+e+t+h+','m+d+m+a+','k+e+t+a+m+i+n+','n+a+r+c+o+','d+r+o+g+a+d+','w+e+e+d+','n+i+g+g+',
    'n+e+g+r+a+t+a+','s+u+d+a+c+a+','c+h+i+n+k+','f+a+g+g+o+t+','t+r+a+n+n+y+','d+y+k+e+','w+e+t+b+a+c+k+','b+e+a+n+e+r+',
    'g+o+o+k+','r+a+g+h+e+a+d+','t+o+w+e+l+h+e+a+d+','s+i+d+o+s+o+','t+r+a+v+e+l+o+','b+o+l+l+e+r+a+','t+o+r+t+i+l+l+e+r+','j+o+t+o+',
    'n+a+z+i+','h+i+t+l+e+r+','h+i+m+m+l+e+r+','g+o+e+b+b+e+l+s+','m+e+n+g+e+l+e+','m+u+s+s+o+l+i+n+i+','s+t+a+l+i+n+','p+o+l+p+o+t+',
    'k+k+k+','s+i+e+g+h+e+i+l+','h+e+i+l+h+i+t+l+e+r+','w+h+i+t+e+p+o+w+e+r+','w+h+i+t+e+p+r+i+d+e+','g+e+n+o+c+i+d+','t+e+r+r+o+r+i+s+','j+i+h+a+d+',
    'y+i+h+a+d+','a+l+q+a+e+d+a+','b+i+n+l+a+d+e+n+','s+u+i+c+i+d+','a+u+t+o+l+e+s+i+o+n+','s+e+l+f+h+a+r+m+','c+u+t+m+y+s+e+l+f+','k+i+l+l+y+o+u+r+s+e+l+f+',
    'k+i+l+l+u+r+s+e+l+f+','m+a+t+a+r+m+e+','a+h+o+r+c+a+r+','m+a+s+a+c+r+e+','m+a+s+s+a+c+r+e+','a+s+e+s+i+n+','s+i+c+a+r+i+o+','d+e+c+a+p+i+t+',
    'd+e+g+o+l+l+','m+u+r+d+e+r+','s+c+h+o+o+l+s+h+o+o+t+','t+i+r+o+t+e+o+','e+p+s+t+e+i+n+','e+p+s+t+e+e+n+','e+p+s+t+i+e+n+','p+a+b+l+o+e+s+c+o+b+a+r+',
    'e+l+c+h+a+p+o+','c+h+a+p+o+g+u+z+m+a+n+','g+a+r+a+v+i+t+o+','d+a+h+m+e+r+','t+e+d+b+u+n+d+y+','c+h+a+r+l+e+s+m+a+n+s+o+n+','c+h+i+k+a+t+i+l+o+','j+o+h+n+g+a+c+y+',
    'w+a+y+n+e+g+a+c+y+','u+n+a+b+o+m+b+e+r+','b+r+e+i+v+i+k+','a+d+m+i+n+','m+o+d+e+r+a+d+o+r+','m+o+d+e+r+a+t+o+r+','s+o+p+o+r+t+e+','s+u+p+p+o+r+t+',
    's+t+u+d+y+t+i+m+e+r+','f+r+o+s+t+p+o+m+','o+f+i+c+i+a+l+','o+f+f+i+c+i+a+l+'
  ]
$$;

-- (v4.5.1) Las mismas palabras en su forma "sonora" (js/identity.js: BLOCKED_SOUNDS).
create or replace function private.blocked_sounds() returns text[]
language sql immutable set search_path = '' as $$
  select array[
    'puta','puto','putit','mierda','pendej','marica','maricon','marikon',
    'malparid','malnacid','gonorea','hijueputa','hijodeputa','carajo','uerga','berga',
    'chingad','chingar','culero','culiao','culiado','joder','jodid','gilipol',
    'idiota','imbecil','estupid','retrasad','mogolic','subnormal','cabron','pajero',
    'pajera','mamagueuo','mamahueuo','mamabicho','carechimba','pirob','folar','culear',
    'mamada','chupamela','shit','bitch','biatch','bastard','ashole','arsehole',
    'pusi','cunt','whore','slut','retard','stupid','twat','wanker',
    'dildo','douchebag','sexo','sexi','porno','porn','uiolad','uiolar',
    'biolad','nude','desnud','pene','penis','uagina','ulua','clitor',
    'tetas','tetona','semen','esperma','orgasm','orgia','masturb','cumshot',
    'blowjob','handjob','milf','hentai','onlifans','cachond','prostitut','striper',
    'sexting','rapist','incest','sufil','bestialid','pedofil','paedofil','pedobear',
    'lolicon','shotacon','cocain','marihuan','mariguan','marijuan','fentanil','metanfet',
    'cristalmeth','mdma','ketamin','narco','drogad','negrata','sudaca','chink',
    'wetbak','beaner','raghead','towelhead','sidoso','trauelo','tortiler','joto',
    'hitler','himler','goebels','mengele','musolini','stalin','polpot','siegheil',
    'heilhitler','whitepower','whitepride','genocid','teroris','jihad','alkaeda','binladen',
    'suicid','autolesion','selfharm','cutmiself','kiliourself','kilurself','matarme','ahorcar',
    'masacre','asesin','sicario','decapit','degol','murder','schulshut','tiroteo',
    'epstein','epsten','epstien','pabloescobar','elchapo','chapogusman','garauito','dahmer',
    'tedbundi','charlesmanson','chikatilo','johngaci','wainegaci','unabomber','breiuik','admin',
    'moderador','moderator','soporte','suport','studitimer','frostpom','oficial'
  ]
$$;

-- Forma "plana" del nombre, igual que plainName() en js/identity.js: sin tildes, letras parecidas de
-- otros alfabetos → las nuestras, 0→o, 4→a…, solo letras, y sin las palabras inocentes que contienen
-- un pedazo de grosería.
create or replace function private.plain_name(v text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(
           regexp_replace(
             lower(translate(coalesce(v, ''),
               'ÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇáàâäãåéèêëíìîïóòôöõúùûüñçаеорсухкмтнвіјѕԁёїАВЕКМНОРСТУХІЈЅαβεικνορτυχγηωΑΒΕΖΗΙΚΜΝΟΡΤΥΧıłøđħŧßæœ0134578@$9',
               'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuuncaeopcyxkmthbijsdeiabekmhopctyxijsabeikvoptuxynwabezhikmnoptyxilodhtsaooieastbasg')),
             '[^a-z]', '', 'g'),
           'computa|computo|disputa|disputo|reputa|imputa|imputo|diputa|amputa|amputo|scunthorp|penelop|georgia|georgy|maricarmen|maricruz|maricel|maricielo|marichal|vergara|dickens|dickinson|dickson|peacock|hancock|hitchcock|cockatoo|cockatiel|cockpit|cocktail|cockroach|woodcock|babcock|shuttlecock|cocker|ashita|ushita|ishita|oshita|eshita|shiitake|shitake|badminton|therapist|terapist|semental|tweed|weedle|nazir|nazim|fukuoka|fukushima|fukuda|fukui|fukuyama|pusilan|tortilleri|tortileri|overga|tenazi', '', 'g')
$$;

-- (v4.5.1) Las formas planas que se revisan: con el 1 como i y, si hay un 1, también como l ("s1ut").
create or replace function private.name_forms(v text) returns text[]
language sql immutable set search_path = '' as $$
  select array_remove(array[
    private.plain_name(v),
    case when position('1' in coalesce(v, '')) > 0 then private.plain_name(replace(v, '1', 'l')) end
  ], null)
$$;

-- (v4.5.1) La forma "sonora" (soundName en js/identity.js): ph→f, ck→k, q→k, oo→u, y→i, v→u, z→s y
-- sin letras repetidas. Atrapa "poossy", "phuck" o "puuuuta".
create or replace function private.sound_name(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(
           translate(
             replace(replace(replace(replace(coalesce(p, ''), 'ph', 'f'), 'ck', 'k'), 'q', 'k'), 'oo', 'u'),
             'yvz', 'ius'),
           '(.)\1+', '\1', 'g')
$$;

-- (v4.8.1) Palabras prohibidas que agrega el dueño de la app desde el SQL Editor (además de la
-- lista fija de arriba). Se guardan en su forma plana (sin tildes, solo letras):
--   select private.block_word('palabra');      select private.unblock_word('palabra');
--   select * from private.extra_blocked_names;
create table if not exists private.extra_blocked_names (
  word      text primary key check (word ~ '^[a-z]{3,40}$'),
  added_at  timestamptz not null default now()
);
revoke all on private.extra_blocked_names from public;
alter table private.extra_blocked_names enable row level security; -- como todas las demás (faltaba esta)

-- (v4.5.1) ¿El filtro rechaza este nombre? (isBlockedName en la app)
-- (v4.8.1) También revisa private.extra_blocked_names (por eso ya no es "immutable").
create or replace function private.name_blocked(v text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from unnest(private.name_forms(v)) f(n), unnest(private.blocked_patterns()) b(p) where f.n ~ b.p)
      or exists (select 1 from unnest(private.name_forms(v)) f(n), unnest(private.blocked_sounds()) b(w)
                  where strpos(private.sound_name(f.n), b.w) > 0)
      or exists (select 1 from unnest(private.name_forms(v)) f(n), private.extra_blocked_names x
                  where strpos(f.n, x.word) > 0)
$$;

-- Revisa el nombre de usuario (mismas reglas que checkUsername en la app). Devuelve el nombre limpio.
create or replace function private.check_username(p text) returns text
language plpgsql stable set search_path = '' as $$
declare
  v text := btrim(coalesce(p, ''));
begin
  if char_length(v) < 3 or char_length(v) > 20
     or v !~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_.]+$'
     or v ~ '^[0-9_.]+$' then
    raise exception 'name_invalid' using errcode = '22023';
  end if;
  if private.name_blocked(v) then
    raise exception 'name_blocked' using errcode = '22023';
  end if;
  return v;
end $$;

-- La semana del ranking empieza el lunes a las 00:00 UTC (la misma para todo el mundo).
create or replace function private.week_start() returns timestamptz
language sql stable set search_path = '' as $$
  select date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
$$;
-- La temporada son 3 meses del calendario (ene–mar, abr–jun, jul–sep, oct–dic), en UTC.
-- En la app: config.season.months = 3.
create or replace function private.season_start() returns timestamptz
language sql stable set search_path = '' as $$
  select date_trunc('quarter', now() at time zone 'UTC') at time zone 'UTC'
$$;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table if not exists private.profiles (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  username      text not null,
  country       text check (country ~ '^[A-Z]{2}$'),
  avatar        text not null default '🐧',
  time_zone     text not null default 'UTC',
  show_on_board boolean not null default true,   -- todos aparecen; cualquiera puede salir
  hidden        boolean not null default false,  -- moderación: lo pone el dueño de la app
  xp            int not null default 0 check (xp >= 0),
  xp_season     date,                            -- la XP es de la temporada (se reinicia)
  created_at    timestamptz not null default now(),
  last_active   timestamptz not null default now()
);
create unique index if not exists profiles_username_ci on private.profiles (lower(username));
-- (v4.5.1) Escondido por el filtro de nombres nuevo (no por reportes): se vuelve a mostrar solo
-- cuando la persona elige un nombre permitido.
alter table private.profiles add column if not exists auto_hidden boolean not null default false;
-- (v4.9.1) Cuándo cambió la zona horaria por última vez. El tope de 4 h es por día de la persona,
-- según su zona: si se pudiera cambiar a cada rato (de UTC+14 a UTC−12), el mismo día real contaría
-- como 2 o 3 días. Por eso solo se puede cambiar una vez cada 7 días (set_profile).
alter table private.profiles add column if not exists tz_changed_at timestamptz;

create table if not exists private.study_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references private.profiles (user_id) on delete cascade on update cascade,
  planned_sec  int not null check (planned_sec between 60 and 10800),
  started_at   timestamptz not null default now(),   -- reloj del SERVIDOR
  finished_at  timestamptz,
  credited_sec int not null default 0 check (credited_sec >= 0),
  status       text not null default 'active' check (status in ('active', 'done', 'abandoned'))
);
create index if not exists study_sessions_user_started on private.study_sessions (user_id, started_at desc);
create unique index if not exists study_sessions_one_active on private.study_sessions (user_id) where status = 'active';
-- El ranking suma credited_sec por persona: con esas dos columnas dentro del índice no hay que ir a la tabla
create index if not exists study_sessions_done_board on private.study_sessions (finished_at) include (user_id, credited_sec) where status = 'done';
drop index if exists private.study_sessions_done_finished; -- lo reemplaza el de arriba

-- Para el tope diario (por día de la persona, según su zona horaria)
create table if not exists private.daily_totals (
  user_id      uuid not null references private.profiles (user_id) on delete cascade on update cascade,
  day          date not null,
  credited_sec int not null default 0 check (credited_sec >= 0),
  sessions     int not null default 0,
  primary key (user_id, day)
);

-- Códigos de un solo uso para pasar tu lugar en el ranking a tu cuenta con correo
create table if not exists private.transfer_codes (
  code_hash  text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);

-- (v4.0) El progreso de cada cuenta con correo: un solo documento JSON, con versión para
-- no pisar lo que otro equipo guardó.
create table if not exists private.saves (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  version    int not null default 1,
  bytes      int not null default 0,
  updated_at timestamptz not null default now()
);
-- (v4.9.1) El presupuesto de gemas de la cuenta (ver private.gem_rate_per_day). Las cuentas que ya
-- existían empiezan con el presupuesto lleno.
alter table private.saves add column if not exists gem_budget numeric not null default 3000;
alter table private.saves add column if not exists gem_budget_at timestamptz not null default now();
alter table private.saves add column if not exists gems_purchased_seen int not null default 0;
-- Límite de uso al guardar el progreso: 60 por minuto y por cuenta (la app guarda como mucho cada 5 s
-- en cada aparato). Así una cuenta no puede mandar guardados de 1 MB sin parar.
alter table private.saves add column if not exists window_start timestamptz not null default now();
alter table private.saves add column if not exists window_count int not null default 0;

-- (v4.1) Reportes de nombres del ranking. Una fila por persona que reporta y nombre reportado.
create table if not exists private.reports (
  reporter_id uuid not null references auth.users (id) on delete cascade,
  target_id   uuid not null references private.profiles (user_id) on delete cascade on update cascade,
  reason      text not null check (reason in ('ofensivo', 'suplantacion', 'datos', 'otro')),
  created_at  timestamptz not null default now(),
  primary key (reporter_id, target_id)
);
create index if not exists reports_target on private.reports (target_id);
create index if not exists reports_reporter_created on private.reports (reporter_id, created_at desc);

-- (v4.5) El reloj en vivo: el pomodoro en curso de cada cuenta con correo, compartido entre sus
-- aparatos. Sin datos personales: el estado del reloj, la hora de la última acción y un número al
-- azar NUEVO en cada acción (sirve para reconocer un reintento; no identifica al aparato).
create table if not exists private.timers (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  state        jsonb not null,
  version      int not null default 1,
  action_at    timestamptz not null,          -- hora (del servidor) de la última acción
  device       text not null,                 -- número al azar de esa acción (no del aparato)
  updated_at   timestamptz not null default now(),
  window_start timestamptz not null default now(),   -- límite de uso: acciones por minuto
  window_count int not null default 0
);

-- (v4.5) Cada pomodoro que llegó a cero (o se terminó y guardó) se anota una sola vez: el primer
-- aparato que lo pide lo guarda; los demás saben que ya está guardado.
create table if not exists private.timer_claims (
  user_id    uuid not null references auth.users (id) on delete cascade,
  block      text not null,
  device     text,                            -- número al azar de esa pregunta (para los reintentos)
  claimed_at timestamptz not null default now(),
  primary key (user_id, block)
);

alter table private.profiles       enable row level security;
alter table private.study_sessions enable row level security;
alter table private.daily_totals   enable row level security;
alter table private.transfer_codes enable row level security;
alter table private.saves          enable row level security;
alter table private.reports        enable row level security;
alter table private.timers         enable row level security;
alter table private.timer_claims   enable row level security;
-- Sin políticas a propósito: el acceso es SOLO a través de las funciones de abajo.

revoke all on all tables in schema private from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema private from anon, authenticated';
    execute 'revoke all on all tables in schema private from anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Ayudante: exige una sesión iniciada (los usuarios anónimos de Supabase también cuentan)
-- ---------------------------------------------------------------------
create or replace function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Necesitas iniciar sesión' using errcode = '28000';
  end if;
  return uid;
end $$;

-- ---------------------------------------------------------------------
-- Nombre y perfil
-- ---------------------------------------------------------------------
-- ¿Está libre este nombre? (se puede preguntar sin sesión, al crear la cuenta)
create or replace function public.username_available(p_username text)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  begin
    v := private.check_username(p_username);
  exception when invalid_parameter_value then
    return false;
  end;
  return not exists (select 1 from private.profiles p
                      where lower(p.username) = lower(v) and p.user_id is distinct from auth.uid());
end $$;

-- Crea o actualiza tu perfil. Errores: 'name_invalid' / 'name_blocked' (22023), 'name_taken' (23505).
create or replace function public.set_profile(
  p_username text, p_country text default null, p_avatar text default null,
  p_time_zone text default null, p_show boolean default true)
returns table (username text, show_on_board boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_user();
  v   text := private.check_username(p_username);
  c   text := case when p_country ~ '^[A-Z]{2}$' then p_country else null end;
  a   text := case when p_avatar = any (private.avatars()) then p_avatar else '🐧' end;
  tz  text := 'UTC';
begin
  -- La lista de zonas de PostgreSQL se lee del disco (es lo más lento de esta función): si la zona es la
  -- que ya tenías, que es lo de siempre al abrir la app, no hace falta volver a revisarla.
  if p_time_zone is not null and (
       exists (select 1 from private.profiles pr where pr.user_id = uid and pr.time_zone = p_time_zone)
       or exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone)) then
    tz := p_time_zone;
  end if;
  if exists (select 1 from private.profiles pr where lower(pr.username) = lower(v) and pr.user_id <> uid) then
    raise exception 'name_taken' using errcode = '23505';
  end if;
  -- (v4.8.2) Decisión del autor (17 nov 2026, opción a): si el nombre estaba escondido (por el filtro,
  -- por 3 reportes o por moderación) y la persona elige uno NUEVO, vuelve a aparecer. Los reportes
  -- eran del nombre anterior, así que al cambiarlo se borran. Con el mismo nombre, nada cambia.
  if exists (select 1 from private.profiles pr where pr.user_id = uid and lower(pr.username) <> lower(v)) then
    delete from private.reports r where r.target_id = uid;
  end if;
  begin
    insert into private.profiles as pr (user_id, username, country, avatar, time_zone, show_on_board)
    values (uid, v, c, a, tz, coalesce(p_show, true))
    on conflict (user_id) do update
      set username = excluded.username, country = excluded.country, avatar = excluded.avatar,
          -- (v4.9.1) La zona horaria se cambia como mucho una vez cada 7 días (si no, se queda la de
          -- antes sin dar error): así nadie salta de zona para tener más de 4 h al día en el ranking.
          time_zone = case when pr.time_zone = excluded.time_zone
                             or (pr.tz_changed_at is not null and pr.tz_changed_at > now() - interval '7 days')
                           then pr.time_zone else excluded.time_zone end,
          tz_changed_at = case when pr.time_zone = excluded.time_zone
                                 or (pr.tz_changed_at is not null and pr.tz_changed_at > now() - interval '7 days')
                               then pr.tz_changed_at else now() end,
          show_on_board = excluded.show_on_board, last_active = now(),
          -- (v4.5.1) Si lo había escondido el filtro de nombres, con el nombre nuevo vuelve a aparecer
          -- (v4.8.2) …y también si lo habían escondido los reportes o la moderación (opción a)
          hidden = case when pr.auto_hidden or lower(pr.username) <> lower(excluded.username) then false else pr.hidden end,
          auto_hidden = false;
  exception when unique_violation then
    raise exception 'name_taken' using errcode = '23505';
  end;
  return query select pr.username, pr.show_on_board from private.profiles pr where pr.user_id = uid;
end $$;

-- (v4.8.2) ¿Cómo está TU nombre en el ranking? La app lo pregunta al abrirse para pedirte otro
-- nombre si el tuyo está escondido. Solo dice el motivo general, nunca quién te reportó.
--   'ok'      aparece                     'optout'  elegiste no aparecer
--   'blocked' tiene una palabra prohibida  'hidden'  lo escondieron los reportes o la moderación
--   'none'    todavía no estás en el ranking
create or replace function public.my_board_status()
returns table (username text, status text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_user();
  p   private.profiles%rowtype;
begin
  select * into p from private.profiles pr where pr.user_id = uid;
  if not found then
    return query select null::text, 'none'::text;
    return;
  end if;
  return query select p.username,
    case when p.auto_hidden or private.name_blocked(p.username) then 'blocked'
         when p.hidden then 'hidden'
         when not p.show_on_board then 'optout'
         else 'ok' end;
end $$;

-- Aparecer o no en el ranking (Ajustes → "Aparecer en el ranking")
create or replace function public.set_board_visibility(p_show boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  update private.profiles set show_on_board = coalesce(p_show, false), last_active = now() where user_id = uid;
  if not found then
    raise exception 'Primero crea tu perfil' using errcode = 'P0002';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Sesiones: el servidor mide el tiempo
-- ---------------------------------------------------------------------
create or replace function public.start_session(p_planned_sec int)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  sid uuid;
  recent int;
begin
  if not exists (select 1 from private.profiles where user_id = uid) then
    raise exception 'Primero crea tu perfil' using errcode = 'P0002';
  end if;
  if p_planned_sec is null or p_planned_sec not between 60 and 10800 then
    raise exception 'Duración no válida' using errcode = '22023';
  end if;
  -- Límite de abuso: máximo 60 sesiones iniciadas en 24 horas.
  select count(*) into recent from private.study_sessions
   where user_id = uid and started_at > now() - interval '24 hours';
  if recent >= 60 then
    raise exception 'Demasiadas sesiones seguidas; descansa un rato' using errcode = '54000';
  end if;
  update private.study_sessions set status = 'abandoned', finished_at = now()
   where user_id = uid and status = 'active';
  insert into private.study_sessions (user_id, planned_sec) values (uid, p_planned_sec) returning id into sid;
  update private.profiles set last_active = now() where user_id = uid;
  return sid;
end $$;

-- Termina la sesión. p_xp = la XP de la temporada según la app; se acota a lo que el
-- servidor considera posible con los minutos que él mismo midió (solo decide el emblema).
create or replace function public.finish_session(p_session_id uuid, p_actual_sec int, p_xp int default null)
returns table (credited_sec int, capped boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid     uuid := private.require_user();
  s       private.study_sessions%rowtype;
  tz      text;
  elapsed int;
  claimed int;
  used    int;
  credit  int;
  d       date;
  s_min   int;
  s_days  int;
begin
  select * into s from private.study_sessions
   where id = p_session_id and user_id = uid and status = 'active'
   for update;
  if not found then
    raise exception 'Sesión no encontrada o ya terminada' using errcode = 'P0002';
  end if;

  elapsed := floor(extract(epoch from (now() - s.started_at)))::int;
  -- Lo que cuenta es el MENOR entre lo que dice la app, lo planeado y el tiempo real (+5 s de margen de red).
  claimed := least(greatest(coalesce(p_actual_sec, 0), 0), s.planned_sec, elapsed + 5);

  if claimed < 60 then
    update private.study_sessions set status = 'abandoned', finished_at = now() where id = s.id;
    return query select 0, false;
    return;
  end if;

  select p.time_zone into tz from private.profiles p where p.user_id = uid;
  d := (now() at time zone tz)::date;

  insert into private.daily_totals (user_id, day) values (uid, d) on conflict do nothing;
  select dt.credited_sec into used from private.daily_totals dt where dt.user_id = uid and dt.day = d for update;

  credit := least(claimed, greatest(private.board_daily_cap_sec() - used, 0));

  update private.study_sessions
     set status = 'done', finished_at = now(), credited_sec = credit
   where id = s.id;
  update private.daily_totals dt
     set credited_sec = dt.credited_sec + credit, sessions = dt.sessions + 1
   where dt.user_id = uid and dt.day = d;

  if p_xp is not null then
    select coalesce(sum(x.credited_sec), 0) / 60, count(distinct (x.finished_at at time zone 'UTC')::date)
      into s_min, s_days
      from private.study_sessions x
     where x.user_id = uid and x.status = 'done' and x.finished_at >= private.season_start();
    update private.profiles
       set xp = least(greatest(p_xp, 0), s_min * 3 + s_days * 60 + 300),
           xp_season = (private.season_start() at time zone 'UTC')::date
     where user_id = uid;
  end if;
  update private.profiles set last_active = now() where user_id = uid;

  return query select credit, credit < claimed;
end $$;

-- ---------------------------------------------------------------------
-- Ranking: sin identificadores internos, solo quienes aparecen y tienen minutos.
-- Se puede ver sin sesión (is_me siempre es false en ese caso).
-- ---------------------------------------------------------------------
create or replace function public.get_leaderboard(p_period text default 'week', p_limit int default 50)
returns table (pos bigint, username text, country text, avatar text, minutes int, xp int, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid   uuid := auth.uid();
  lim   int := least(greatest(coalesce(p_limit, 50), 1), 100);
  since timestamptz;
  cur   date := (private.season_start() at time zone 'UTC')::date;
begin
  if p_period is null or p_period not in ('week', 'season') then
    raise exception 'Periodo no válido' using errcode = '22023';
  end if;
  since := case when p_period = 'week' then private.week_start() else private.season_start() end;
  return query
  with sums as (
    -- Primero se suma por persona y después se buscan sus datos: quien no estudió en el periodo no entra
    select s.user_id, (sum(s.credited_sec) / 60)::int as mins
      from private.study_sessions s
     where s.status = 'done' and s.finished_at >= since
     group by s.user_id
  ), totals as (
    select p.user_id, p.username, p.country, p.avatar,
           case when p.xp_season = cur then p.xp else 0 end as xp, m.mins
      from sums m
      join private.profiles p on p.user_id = m.user_id
     where p.show_on_board and not p.hidden
  ), ranked as (
    select rank() over (order by t.mins desc) as rnk, t.* from totals t where t.mins > 0
  ), shown as (
    -- n = el lugar en la lista ya ordenada: con muchos empates, rank() solo dejaba pasar más de lim filas
    select k.*, row_number() over (order by k.rnk, lower(k.username)) as n
      from ranked k where k.rnk <= lim or k.user_id = uid
  )
  select r.rnk, r.username, r.country, r.avatar, r.mins, r.xp, coalesce(r.user_id = uid, false)
    from shown r
   where r.n <= lim or r.user_id = uid
   order by r.rnk, lower(r.username);
end $$;

-- ---------------------------------------------------------------------
-- Pasar tu lugar a otra cuenta tuya (por ejemplo, de la cuenta anónima del equipo a tu
-- cuenta con correo). 1) Con la sesión de origen pides un código (dura 10 minutos y sirve
-- una sola vez). 2) Con la sesión de destino lo canjeas. Solo quien tiene las dos sesiones
-- puede hacerlo, porque el código solo se lo entrega el servidor a la de origen.
-- ---------------------------------------------------------------------
create or replace function public.create_transfer_code()
returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := private.require_user();
  code text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  delete from private.transfer_codes where user_id = uid or expires_at < now();
  insert into private.transfer_codes (code_hash, user_id, expires_at)
  values (encode(sha256(convert_to(code, 'UTF8')), 'hex'), uid, now() + interval '10 minutes');
  return code;
end $$;

create or replace function public.redeem_transfer_code(p_code text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid      uuid := private.require_user();
  src      uuid;
  has_mine boolean;
  has_src  boolean;
begin
  delete from private.transfer_codes tc
   where tc.code_hash = encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex')
     and tc.expires_at > now()
  returning tc.user_id into src;
  if src is null then
    raise exception 'code_invalid' using errcode = 'P0002';
  end if;
  if src = uid then
    return true;
  end if;
  has_mine := exists (select 1 from private.profiles where user_id = uid);
  has_src  := exists (select 1 from private.profiles where user_id = src);
  if has_src then
    update private.study_sessions set status = 'abandoned', finished_at = now()
     where user_id = src and status = 'active';
    if not has_mine then
      -- Tu perfil (nombre, minutos, todo) pasa tal cual a la cuenta de destino
      update private.profiles set user_id = uid where user_id = src;
    else
      -- Las dos tenían perfil: se queda el de destino y se suman los minutos
      update private.study_sessions set user_id = uid where user_id = src;
      insert into private.daily_totals as dt (user_id, day, credited_sec, sessions)
      select uid, d.day, d.credited_sec, d.sessions from private.daily_totals d where d.user_id = src
      on conflict (user_id, day) do update
        set credited_sec = least(dt.credited_sec + excluded.credited_sec, private.board_daily_cap_sec()),
            sessions = dt.sessions + excluded.sessions;
      delete from private.profiles where user_id = src;
    end if;
  end if;
  -- La cuenta de origen solo se borra si era anónima (nunca una con correo)
  delete from auth.users where id = src and coalesce(is_anonymous, false);
  return true;
end $$;

-- ---------------------------------------------------------------------
-- Derechos sobre los datos: descargar y borrar
-- ---------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  return jsonb_build_object(
    'profile', (select to_jsonb(p) - 'user_id' - 'hidden' from private.profiles p where p.user_id = uid),
    'daily_totals', coalesce((select jsonb_agg(to_jsonb(dt) - 'user_id' order by dt.day) from private.daily_totals dt where dt.user_id = uid), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id' order by s.started_at) from private.study_sessions s where s.user_id = uid), '[]'::jsonb),
    'progress', (select sv.data from private.saves sv where sv.user_id = uid),
    'timer', (select to_jsonb(t) - 'user_id' - 'window_start' - 'window_count' from private.timers t where t.user_id = uid),
    'premium', (select to_jsonb(e) - 'user_id' - 'synced_at' from private.entitlements e where e.user_id = uid),
    'billing_events', coalesce((select jsonb_agg(jsonb_build_object('type', b.type, 'environment', b.environment, 'received_at', b.received_at) order by b.received_at)
                                  from private.billing_events b where b.app_user_id = uid::text), '[]'::jsonb),
    'gem_refunds', coalesce((select jsonb_agg(jsonb_build_object('product', g.product, 'gems', g.gems, 'taken', g.taken, 'created_at', g.created_at) order by g.created_at)
                               from private.gem_refunds g where g.user_id = uid), '[]'::jsonb),
    'reports_made', coalesce((select jsonb_agg(jsonb_build_object('username', p.username, 'reason', r.reason, 'created_at', r.created_at) order by r.created_at)
                                from private.reports r join private.profiles p on p.user_id = r.target_id
                               where r.reporter_id = uid), '[]'::jsonb)
  );
end $$;

-- Borra tu perfil, tus sesiones y tus totales. Si la cuenta era anónima, también la cuenta.
-- (Una cuenta con correo se conserva para que puedas seguir recuperando tu contraseña.)
create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  delete from private.profiles where user_id = uid;   -- en cascada: sesiones, totales y reportes recibidos
  delete from private.transfer_codes where user_id = uid;
  delete from private.reports where reporter_id = uid;
  delete from auth.users where id = uid and coalesce(is_anonymous, false);
end $$;

-- ---------------------------------------------------------------------
-- Cuentas en línea (v4.0): guardar y traer el progreso
-- ---------------------------------------------------------------------
-- Exige una cuenta con correo (las anónimas del ranking no guardan progreso).
create or replace function private.require_account() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  if exists (select 1 from auth.users u where u.id = uid and coalesce(u.is_anonymous, false)) then
    raise exception 'account_required' using errcode = '42501';
  end if;
  return uid;
end $$;

-- (v4.5.1) Aviso al instante a TUS aparatos con Supabase Realtime (canal privado "frostpom:<tu id>"):
-- "tu reloj cambió" ({k:'t'}) o "hay progreso nuevo" ({k:'p'}). Solo AVISA: cada aparato pregunta
-- después con get_timer, y el servidor sigue siendo el que manda. El aviso no lleva datos personales
-- (un número de versión y el número al azar de la acción). Si Realtime no está, no pasa nada: los
-- aparatos igual preguntan cada 10 s. Un aviso que falla NUNCA impide guardar.
create or replace function private.notify(p_uid uuid, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_uid is null or to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then
    return;
  end if;
  begin
    execute 'select realtime.send($1, $2, $3, true)' using p_payload, 'cambio', 'frostpom:' || p_uid::text;
  exception when others then
    null;
  end;
end $$;

-- Trae tu progreso guardado (ninguna fila si todavía no hay).
create or replace function public.load_progress()
returns table (data jsonb, version int, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_account();
begin
  return query select sv.data, sv.version, sv.updated_at from private.saves sv where sv.user_id = uid;
end $$;

-- Guarda tu progreso. p_base_version = la versión que tenía este equipo (0 si es la primera vez).
-- Si otro equipo guardó después, falla con 'save_conflict' y la app decide qué copia queda.
-- Devuelve la versión nueva. Máximo 1 MB. La foto y la cuenta local nunca se guardan.
create or replace function public.save_progress(p_data jsonb, p_base_version int)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := private.require_account();
  sv     private.saves%rowtype;
  has    boolean;
  d      jsonb;
  size   int;
  bought int;
  budget numeric;   -- (v4.9.1) presupuesto de gemas (ver private.gem_rate_per_day)
  allow  numeric;
  gems   numeric;
  old    numeric := 0;
  inc    numeric := 0;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'save_invalid' using errcode = '22023';
  end if;
  d := (p_data - 'account') #- '{profile,photo}';
  select * into sv from private.saves x where x.user_id = uid for update;
  has := found;
  if has and coalesce(p_base_version, 0) <> sv.version then
    raise exception 'save_conflict' using errcode = '40001', detail = sv.version::text;
  end if;
  if has and sv.window_start > now() - interval '1 minute' and sv.window_count >= 60 then
    raise exception 'save_rate' using errcode = '54000';
  end if;

  -- (v4.9.1) Tope de gemas: solo pueden subir lo que alcanza el presupuesto (+ las compradas nuevas)
  bought := coalesce((select e.purchased_gems from private.entitlements e where e.user_id = uid), 0);
  if not has then
    budget := private.gem_first_save();
    allow  := budget + bought;
  else
    budget := greatest(sv.gem_budget, least(private.gem_budget_max(),
                sv.gem_budget + private.gem_rate_per_day() * extract(epoch from (now() - sv.gem_budget_at)) / 86400));
    allow  := budget + greatest(bought - sv.gems_purchased_seen, 0);
    if jsonb_typeof(sv.data #> '{progress,gems}') = 'number' then
      old := greatest(floor((sv.data #>> '{progress,gems}')::numeric), 0);
    end if;
  end if;
  -- (v4.9.3) Gemas que no son un número (por ejemplo "999999" como texto): la app las leería como
  -- número y se saltarían el tope. En ese caso se guardan las gemas que había antes.
  if jsonb_typeof(d -> 'progress') = 'object' and (d -> 'progress') ? 'gems'
     and jsonb_typeof(d #> '{progress,gems}') <> 'number' then
    d := jsonb_set(d, '{progress,gems}', to_jsonb(old));
  end if;
  if jsonb_typeof(d #> '{progress,gems}') = 'number' then
    gems := greatest(floor((d #>> '{progress,gems}')::numeric), 0);
    if gems - old > allow then
      gems := old + floor(allow);   -- subió más de lo posible: se guarda solo lo permitido
    end if;
    inc := gems - old;
    d := jsonb_set(d, '{progress,gems}', to_jsonb(gems));
  end if;
  budget := allow - greatest(inc, 0);
  if not has then
    budget := least(budget, private.gem_budget_max());
  end if;

  size := octet_length(d::text);
  if size > 1048576 then
    raise exception 'save_too_big' using errcode = '54000';
  end if;
  if not has then
    insert into private.saves (user_id, data, version, bytes, gem_budget, gem_budget_at, gems_purchased_seen)
    values (uid, d, 1, size, budget, now(), bought);
    perform private.notify(uid, jsonb_build_object('k', 'p', 'v', 1)); -- (v4.5.1) tus otros aparatos lo traen ya
    return 1;
  end if;
  update private.saves x
     set data = d, version = sv.version + 1, bytes = size, updated_at = now(),
         gem_budget = budget, gem_budget_at = now(), gems_purchased_seen = greatest(bought, sv.gems_purchased_seen),
         window_start = case when sv.window_start > now() - interval '1 minute' then sv.window_start else now() end,
         window_count = case when sv.window_start > now() - interval '1 minute' then sv.window_count + 1 else 1 end
   where x.user_id = uid;
  perform private.notify(uid, jsonb_build_object('k', 'p', 'v', sv.version + 1));
  return sv.version + 1;
end $$;

-- Elimina tu cuenta en línea por completo: progreso, ranking y la cuenta misma (con correo o no).
create or replace function public.delete_my_cloud_account()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  delete from private.saves where user_id = uid;
  delete from private.profiles where user_id = uid;
  delete from private.transfer_codes where user_id = uid;
  delete from private.billing_events where app_user_id = uid::text;  -- (v4.7.0)
  delete from auth.users where id = uid;   -- en cascada: el reloj en vivo, sus pomodoros anotados y Premium
end $$;

-- (v4.5.1) Lo que el servidor sabe de TU cuenta, para que la app explique bien qué pasa cuando
-- entras en un equipo nuevo y no hay progreso: ¿hay progreso guardado? ¿cómo te llamas en el
-- ranking y cuántos minutos tienes? (Si hay nombre pero no progreso, tu cuenta vive en otro equipo.)
create or replace function public.account_status()
returns table (has_progress boolean, board_name text, board_minutes int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_account();
begin
  return query select
    exists (select 1 from private.saves sv where sv.user_id = uid),
    (select p.username from private.profiles p where p.user_id = uid),
    coalesce((select (sum(s.credited_sec) / 60)::int from private.study_sessions s
               where s.user_id = uid and s.status = 'done'), 0);
end $$;

-- ---------------------------------------------------------------------
-- (v4.5) El reloj en vivo: el mismo pomodoro en todos tus aparatos (solo cuentas con correo)
--  - get_timer: el estado del reloj y la hora del servidor (con ella, cada aparato corrige su
--    propio reloj y todos muestran la misma cuenta regresiva). También dice la versión del
--    progreso guardado: si otro aparato guardó algo, este lo trae sin esperar a que lo abras.
--  - set_timer: guarda un cambio solo si es MÁS NUEVO que el que hay (gana la última acción).
--  - claim_block: el primer aparato que lo pide guarda el pomodoro; los demás reciben "no".
-- La app pregunta cada 10 s mientras se ve; máximo 30 cambios por minuto por persona.
-- (v4.5.1) Con Realtime, cada cambio AVISA al instante a tus otros aparatos (private.notify) y la
-- pregunta cada 10 s queda de respaldo (cada 30 s mientras el aviso funciona).
-- ---------------------------------------------------------------------
-- Revisa lo que manda la app: un objeto pequeño con el modo, el estado y una duración válida.
create or replace function private.check_timer_state(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 2048
     or coalesce(p->>'mode', '') not in ('study', 'break', 'long')
     or coalesce(p->>'status', '') not in ('idle', 'running', 'paused')
     or coalesce(jsonb_typeof(p->'durationSec'), '') <> 'number'
     or (p->>'durationSec')::numeric not between 60 and 10800
     or (p ? 'block' and jsonb_typeof(p->'block') <> 'null'
         and coalesce(p->>'block', '') !~ '^[A-Za-z0-9-]{8,64}$') then
    raise exception 'timer_invalid' using errcode = '22023';
  end if;
  return p;
end $$;

create or replace function public.get_timer()
returns table (state jsonb, version int, action_at timestamptz, device text, server_now timestamptz, progress_version int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_account();
  pv  int := coalesce((select s.version from private.saves s where s.user_id = uid), 0);
begin
  return query select t.state, t.version, t.action_at, t.device, clock_timestamp(), pv
                 from private.timers t where t.user_id = uid;
  if not found then
    return query select null::jsonb, 0, null::timestamptz, null::text, clock_timestamp(), pv;
  end if;
end $$;

-- p_action_at = cuándo tocaste el botón (ya corregida a la hora del servidor). Si otro aparato
-- hizo algo después, tu cambio no se guarda y te devuelve lo más nuevo (accepted = false).
-- Una hora en el futuro o de hace más de 1 día se ajusta: nadie puede "congelar" el reloj.
create or replace function public.set_timer(p_state jsonb, p_action_at timestamptz, p_device text)
returns table (state jsonb, version int, action_at timestamptz, device text, server_now timestamptz, accepted boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_account();
  s   jsonb := private.check_timer_state(p_state);
  dev text := coalesce(p_device, '');
  at  timestamptz := least(greatest(coalesce(p_action_at, now()), now() - interval '1 day'), now());
  t   private.timers%rowtype;
  ok  boolean := false;
begin
  if dev !~ '^[A-Za-z0-9-]{4,32}$' then
    raise exception 'timer_invalid' using errcode = '22023';
  end if;
  select * into t from private.timers x where x.user_id = uid for update;
  if not found then
    insert into private.timers (user_id, state, version, action_at, device, window_count)
    values (uid, s, 1, at, dev, 1);
    ok := true;
    perform private.notify(uid, jsonb_build_object('k', 't', 'v', 1, 'd', dev)); -- (v4.5.1) aviso al instante
  else
    if t.window_start > now() - interval '1 minute' then
      if t.window_count >= 30 then
        raise exception 'timer_rate' using errcode = '54000';
      end if;
      update private.timers x set window_count = x.window_count + 1 where x.user_id = uid;
    else
      update private.timers x set window_start = now(), window_count = 1 where x.user_id = uid;
    end if;
    -- Gana la última acción. Una acción se puede reenviar con su misma hora y su mismo número al
    -- azar (por ejemplo, con el número de su sesión del ranking, que llega un momento después).
    if at > t.action_at or (at = t.action_at and dev = t.device) then
      update private.timers x
         set state = s, version = t.version + 1, action_at = at, device = dev, updated_at = now()
       where x.user_id = uid;
      ok := true;
      -- (v4.5.1) Aviso al instante a tus otros aparatos (d = el número al azar de esta acción: así el
      -- aparato que la hizo sabe que el aviso es suyo y no pregunta)
      perform private.notify(uid, jsonb_build_object('k', 't', 'v', t.version + 1, 'd', dev));
    end if;
  end if;
  return query select x.state, x.version, x.action_at, x.device, clock_timestamp(), ok
                 from private.timers x where x.user_id = uid;
end $$;

-- true = este aparato guarda el pomodoro (XP, minutos y ranking); false = otro ya lo guardó.
-- Quien pregunta otra vez con el mismo número al azar (si se cortó la red a mitad) sigue siendo el dueño.
create or replace function public.claim_block(p_block text, p_device text default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_account();
  dev text := nullif(left(coalesce(p_device, ''), 32), '');
  n   int;
begin
  if p_block is null or p_block !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'block_invalid' using errcode = '22023';
  end if;
  delete from private.timer_claims c where c.user_id = uid and c.claimed_at < now() - interval '3 days';
  if (select count(*) from private.timer_claims c where c.user_id = uid) >= 500 then
    raise exception 'timer_rate' using errcode = '54000';
  end if;
  insert into private.timer_claims (user_id, block, device) values (uid, p_block, dev)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    return true;
  end if;
  return dev is not null and exists (select 1 from private.timer_claims c
                                       where c.user_id = uid and c.block = p_block and c.device = dev);
end $$;

-- ---------------------------------------------------------------------
-- (v4.1) Reportar un nombre del ranking. No dice si el nombre existe ni si ya se ocultó, para
-- que nadie pueda usarlo para averiguar cosas: solo falla si el motivo no es válido o si la
-- persona ya reportó demasiado hoy.
-- ---------------------------------------------------------------------
create or replace function public.report_name(p_username text, p_reason text default 'ofensivo')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := private.require_user();
  target uuid;
  today  int;
begin
  if p_reason is null or p_reason not in ('ofensivo', 'suplantacion', 'datos', 'otro') then
    raise exception 'Motivo no válido' using errcode = '22023';
  end if;
  select count(*) into today from private.reports r
   where r.reporter_id = uid and r.created_at > now() - interval '1 day';
  if today >= 20 then
    raise exception 'too_many_reports' using errcode = '54000';
  end if;
  -- (v4.9.1) Solo cuentan los reportes de cuentas con correo de al menos 3 días. Así nadie esconde
  -- un nombre creando 3 cuentas anónimas (o nuevas) en unos minutos. Igual que con un nombre que no
  -- existe, no se dice nada: el reporte simplemente no se anota.
  if not exists (select 1 from auth.users u
                  where u.id = uid and not coalesce(u.is_anonymous, false)
                    and u.created_at <= now() - interval '3 days') then
    return;
  end if;
  select p.user_id into target from private.profiles p
   where lower(p.username) = lower(btrim(coalesce(p_username, ''))) and p.show_on_board and not p.hidden;
  if target is null or target = uid then
    return;
  end if;
  insert into private.reports (reporter_id, target_id, reason) values (uid, target, p_reason)
    on conflict (reporter_id, target_id) do nothing;
  if (select count(*) from private.reports r where r.target_id = target) >= 3 then
    update private.profiles set hidden = true where user_id = target;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Herramientas para el dueño de la app (SQL Editor). Nadie más puede llamarlas.
-- ---------------------------------------------------------------------
-- Ocultar (o volver a mostrar) un nombre inapropiado:
--   select private.hide_name('nombre_feo');          select private.hide_name('nombre', false);
-- Al volver a mostrarlo (false) también se borran sus reportes, para que no se oculte de nuevo.
create or replace function private.hide_name(p_username text, p_hide boolean default true)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  update private.profiles set hidden = coalesce(p_hide, true), auto_hidden = false
   where lower(username) = lower(btrim(p_username));
  get diagnostics n = row_count;
  if not coalesce(p_hide, true) then
    delete from private.reports r
     using private.profiles p
     where r.target_id = p.user_id and lower(p.username) = lower(btrim(p_username));
  end if;
  return n;
end $$;

-- (v4.8.1) Prohibir una palabra nueva en los nombres. Devuelve cuántos nombres YA guardados la
-- tienen: esos se esconden solos (como los del filtro) y la app le pide a esa persona otro nombre.
create or replace function private.block_word(p_word text)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  w text := private.plain_name(p_word);
  n int;
begin
  if char_length(w) < 3 or char_length(w) > 40 then
    raise exception 'La palabra debe tener entre 3 y 40 letras (sin contar números ni signos).';
  end if;
  insert into private.extra_blocked_names (word) values (w) on conflict (word) do nothing;
  update private.profiles set hidden = true, auto_hidden = true
   where not hidden and private.name_blocked(username);
  get diagnostics n = row_count;
  return n;
end $$;

-- (v4.8.1) Quitar una palabra de la lista. Los nombres que se escondieron por ella NO vuelven solos:
-- revísalos con private.review_names() y muéstralos con private.hide_name('nombre', false).
create or replace function private.unblock_word(p_word text)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  delete from private.extra_blocked_names where word = private.plain_name(p_word);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.block_word(text), private.unblock_word(text) from public;

-- (v4.5.1) Los nombres YA guardados que el filtro nuevo no permite (para ocultarlos o revisarlos):
--   select * from private.review_names();
-- Al correr este archivo, esos nombres se esconden solos (oculto_por_filtro = true): la app le pide a
-- esa persona un nombre nuevo y, al elegirlo, vuelve a aparecer. Si alguno es inocente (el filtro se
-- equivocó), muéstralo de nuevo con: select private.hide_name('nombre', false);
create or replace function private.review_names()
returns table (username text, oculto boolean, oculto_por_filtro boolean, aparece boolean, creado timestamptz, ultima_actividad timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.username, p.hidden, p.auto_hidden, p.show_on_board and not p.hidden, p.created_at, p.last_active
    from private.profiles p
   where private.name_blocked(p.username)
   order by p.last_active desc
$$;

-- (v4.1) Ver los nombres reportados, del más reportado al menos:
--   select * from private.report_summary();
create or replace function private.report_summary()
returns table (username text, reports bigint, reasons text, hidden boolean, last_report timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.username, count(*), string_agg(distinct r.reason, ', '), p.hidden, max(r.created_at)
    from private.reports r
    join private.profiles p on p.user_id = r.target_id
   group by p.user_id, p.username, p.hidden
   order by count(*) desc, max(r.created_at) desc
$$;

-- (v4.3) Un nombre del ranking quedó guardado en otra sesión (por ejemplo, la cuenta anónima de un
-- equipo donde nunca entraste con tu correo) y tu cuenta con correo ya no puede usarlo: la app dice
-- "Ese nombre ya está en el ranking". Primero mira de quién es; si es tuyo, pásalo a tu cuenta:
--   select * from private.who_has_name('nombre');
--   select private.move_name('nombre', 'tu-correo@ejemplo.com');
-- Si la cuenta de destino tenía otro nombre en el ranking, se queda con ESTE y se suman los minutos.
-- La sesión anónima de origen se borra; una de origen con correo sigue existiendo (sin ese nombre).
create or replace function private.who_has_name(p_username text)
returns table (username text, email text, anonymous boolean, created_at timestamptz, last_active timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.username, u.email::text, coalesce(u.is_anonymous, false), p.created_at, p.last_active
    from private.profiles p
    join auth.users u on u.id = p.user_id
   where lower(p.username) = lower(btrim(p_username))
$$;

create or replace function private.move_name(p_username text, p_email text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  src      uuid;
  dst      uuid;
  v_name   text;
  was_anon boolean;
begin
  select p.user_id, p.username into src, v_name
    from private.profiles p where lower(p.username) = lower(btrim(p_username));
  if src is null then
    raise exception 'No hay nadie en el ranking con el nombre %', p_username;
  end if;
  select u.id into dst from auth.users u
   where lower(u.email) = lower(btrim(p_email)) and not coalesce(u.is_anonymous, false);
  if dst is null then
    raise exception 'No hay ninguna cuenta con el correo %', p_email;
  end if;
  if src = dst then
    return format('%s ya es de %s: no hubo que mover nada.', v_name, p_email);
  end if;
  select coalesce(u.is_anonymous, false) into was_anon from auth.users u where u.id = src;
  update private.study_sessions set status = 'abandoned', finished_at = now()
   where user_id in (src, dst) and status = 'active';
  if not exists (select 1 from private.profiles where user_id = dst) then
    -- El perfil (nombre, minutos, todo) pasa tal cual a tu cuenta
    update private.profiles set user_id = dst where user_id = src;
  else
    -- Tu cuenta ya tenía otro nombre: se queda con este y se suman los minutos
    -- (v4.5.1) y la XP más alta de las dos, y la última actividad
    update private.profiles d
       set xp = greatest(d.xp, s2.xp), xp_season = coalesce(greatest(d.xp_season, s2.xp_season), d.xp_season),
           last_active = greatest(d.last_active, s2.last_active)
      from private.profiles s2
     where d.user_id = dst and s2.user_id = src;
    update private.study_sessions set user_id = dst where user_id = src;
    insert into private.daily_totals as dt (user_id, day, credited_sec, sessions)
    select dst, d.day, d.credited_sec, d.sessions from private.daily_totals d where d.user_id = src
    on conflict (user_id, day) do update
      set credited_sec = least(dt.credited_sec + excluded.credited_sec, private.board_daily_cap_sec()),
          sessions = dt.sessions + excluded.sessions;
    delete from private.profiles where user_id = src;
    update private.profiles set username = v_name where user_id = dst;
  end if;
  delete from auth.users where id = src and coalesce(is_anonymous, false);
  return format('Listo: %s ahora es de %s%s.', v_name, p_email,
    case when was_anon then ' (estaba en una sesión anónima, que se borró)'
         else ' (estaba en otra cuenta con correo, que sigue existiendo sin ese nombre)' end);
end $$;

-- (v4.3) "Mis pomodoros no suman en el ranking": muestra qué pasó con los últimos pomodoros de
-- esa persona, en palabras simples. Ejemplo (en el SQL Editor de Supabase):
--   select * from private.ranking_check('nombre');
-- Si no aparece NINGÚN pomodoro reciente, la app de esa persona no le está avisando al servidor
-- (por ejemplo, su sesión en línea se cerró: debe volver a entrar en Ajustes → Tu cuenta).
create or replace function private.ranking_check(p_username text)
returns table (cuando timestamptz, que_paso text, minutos int)
language plpgsql stable security definer set search_path = '' as $$
declare
  p    private.profiles%rowtype;
  anon boolean;
begin
  select * into p from private.profiles pr where lower(pr.username) = lower(btrim(p_username));
  if not found then
    return query select null::timestamptz, 'No hay nadie en el ranking con ese nombre'::text, null::int;
    return;
  end if;
  select coalesce(u.is_anonymous, false) into anon from auth.users u where u.id = p.user_id;
  return query select p.last_active,
    (case when p.hidden then 'Escondido por moderación (no aparece)'
          when not p.show_on_board then 'Eligió no aparecer en el ranking (Ajustes)'
          else 'Aparece en el ranking' end)
    || ' · cuenta ' || (case when anon then 'anónima (sin correo)' else 'con correo' end)
    || ' · zona horaria ' || p.time_zone || ' · última actividad (fecha de la izquierda)',
    null::int;
  return query select private.week_start(), 'Minutos que le cuentan esta semana'::text,
    (coalesce(sum(s.credited_sec), 0) / 60)::int
    from private.study_sessions s
   where s.user_id = p.user_id and s.status = 'done' and s.finished_at >= private.week_start();
  return query
  select s.started_at,
    case
      when s.status = 'done' and s.credited_sec > 0 then 'Contó'
      when s.status = 'done' then 'Terminó, pero ese día ya llevaba el máximo (4 h)'
      when s.status = 'active' and now() < s.started_at + make_interval(secs => s.planned_sec + 600) then 'En curso'
      when s.status = 'active' then 'Empezó, pero la app nunca avisó que terminó'
      when s.finished_at < s.started_at + interval '65 seconds' then 'No contó: duró menos de 1 minuto'
      else 'No contó: lo saltó o reinició, empezó otro antes de terminarlo, o lo terminó en otro equipo'
    end,
    s.credited_sec / 60
    from private.study_sessions s
   where s.user_id = p.user_id
   order by s.started_at desc
   limit 15;
end $$;

-- (v4.5.1) "No puedo entrar en el celular" / "mi progreso aparece vacío" / "el ranking dice que mi
-- nombre ya existe": muestra, en palabras simples, cómo está la cuenta de ese correo (solo lectura).
--   select * from private.account_check('correo@ejemplo.com');
-- Ojo: el resultado incluye datos de esa persona. No lo compartas (ni en capturas) sin taparlos.
create or replace function private.account_check(p_email text)
returns table (que text, valor text)
language plpgsql stable security definer set search_path = '' as $$
declare
  u  auth.users%rowtype;
  sv private.saves%rowtype;
  p  private.profiles%rowtype;
begin
  select * into u from auth.users x where lower(x.email) = lower(btrim(p_email));
  if not found then
    return query select 'Cuenta en línea'::text, 'NO existe. La cuenta vive solo en el equipo donde se creó: allá debe tocar Ajustes → Tu cuenta → Conectar.'::text;
    return;
  end if;
  return query select 'Cuenta en línea', 'Existe (creada ' || to_char(u.created_at, 'YYYY-MM-DD') || ')';
  return query select 'Último inicio de sesión', coalesce(to_char(u.last_sign_in_at, 'YYYY-MM-DD HH24:MI'), 'nunca');
  select * into sv from private.saves x where x.user_id = u.id;
  if found then
    return query select 'Progreso guardado', 'Sí: versión ' || sv.version || ', ' || round(sv.bytes / 1024.0) || ' KB, último guardado ' || to_char(sv.updated_at, 'YYYY-MM-DD HH24:MI');
    return query select 'Nombre en el progreso', coalesce(sv.data #>> '{profile,nick}', '(sin nombre)');
    return query select 'Horas en el progreso', round(coalesce((sv.data #>> '{progress,totals,studySec}')::numeric, 0) / 3600, 1)::text;
  else
    return query select 'Progreso guardado', 'NO. Si en el ranking tiene nombre, su cuenta vive en otro equipo (correo de recuperación de una versión vieja o nunca tocó Conectar).';
  end if;
  select * into p from private.profiles x where x.user_id = u.id;
  if found then
    return query select 'Nombre en el ranking', p.username || case when p.hidden then ' (oculto)' else '' end || case when not p.show_on_board then ' (eligió no aparecer)' else '' end;
    return query select 'Minutos en el ranking (total)', coalesce((select (sum(s.credited_sec) / 60)::int from private.study_sessions s where s.user_id = u.id and s.status = 'done'), 0)::text;
    return query select 'Última actividad en el ranking', to_char(p.last_active, 'YYYY-MM-DD HH24:MI');
  else
    return query select 'Nombre en el ranking', 'No tiene (su lugar puede estar en una sesión anónima: busca su nombre con private.who_has_name)';
  end if;
  return query select 'Reloj en vivo', coalesce((select 'Último cambio ' || to_char(t.action_at, 'YYYY-MM-DD HH24:MI') from private.timers t where t.user_id = u.id), 'nunca usado');
  -- (v4.7.0) Premium pagado (si la tabla ya existe)
  if to_regclass('private.entitlements') is not null then
    return query select 'Premium (Google Play)', coalesce((select
        case when e.premium and (e.expires_at is null or e.expires_at > now()) then 'SÍ' else 'no' end
        || ' · estado ' || e.status || coalesce(' · ' || e.product, '')
        || coalesce(' · vence ' || to_char(e.expires_at, 'YYYY-MM-DD HH24:MI'), '')
        || case when e.sandbox then ' · compra de PRUEBA' else '' end
        || ' · actualizado ' || to_char(e.updated_at, 'YYYY-MM-DD HH24:MI')
      from private.entitlements e where e.user_id = u.id), 'nunca se suscribió');
    return query select 'Avisos de RevenueCat', coalesce((select count(*) || ', el último ' || to_char(max(b.received_at), 'YYYY-MM-DD HH24:MI')
      from private.billing_events b where b.app_user_id = u.id::text having count(*) > 0), 'ninguno');
  end if;
end $$;

-- Limpieza: borra cuentas anónimas sin actividad en p_days días (y las que nunca se unieron
-- después de 7 días), y sesiones de hace más de 400 días. Ejemplo: select * from private.cleanup(90);
create or replace function private.cleanup(p_days int default 90)
returns table (deleted_users int, deleted_sessions int)
language plpgsql security definer set search_path = '' as $$
declare
  du int;
  ds int;
begin
  delete from auth.users u
   where coalesce(u.is_anonymous, false)
     and (exists (select 1 from private.profiles p
                   where p.user_id = u.id and p.last_active < now() - make_interval(days => greatest(p_days, 30)))
          or (not exists (select 1 from private.profiles p where p.user_id = u.id)
              and u.created_at < now() - interval '7 days'));
  get diagnostics du = row_count;
  delete from private.study_sessions where started_at < now() - interval '400 days';
  get diagnostics ds = row_count;
  delete from private.daily_totals where day < (now() - interval '400 days')::date;
  delete from private.transfer_codes where expires_at < now();
  delete from private.reports where created_at < now() - interval '400 days';
  delete from private.timer_claims where claimed_at < now() - interval '3 days';
  delete from private.timers where updated_at < now() - interval '400 days';
  if to_regclass('private.billing_events') is not null then
    delete from private.billing_events where received_at < now() - interval '400 days';
  end if;
  return query select du, ds;
end $$;

-- ---------------------------------------------------------------------
-- (v4.7.0) Premium pagado (Google Play, con RevenueCat). Paso a paso: docs/GOOGLE-PLAY-BILLING.md
--  - El SERVIDOR decide si eres Premium: la app de Android pregunta con get_entitlements(), en vez
--    de creerle a un dato guardado en el teléfono (que cualquiera podría cambiar).
--  - Quién escribe aquí: SOLO las Edge Functions (rc-webhook y premium-sync), con la clave secreta
--    de Supabase (rol service_role). Ellas le preguntan a RevenueCat, que verifica cada compra con
--    Google. Nadie con sesión (ni anónima ni con correo) puede escribir aquí.
--  - Datos: solo el estado de la suscripción (activa, prueba gratis, cancelada…), el producto y las
--    fechas. Nunca la tarjeta, el correo de Google ni el número de pedido.
--  - Borrar la cuenta en línea borra esta fila (en cascada). La suscripción de Google Play NO se
--    cancela sola: se cancela en Google Play (la app lo avisa antes de borrar).
-- ---------------------------------------------------------------------
create table if not exists private.entitlements (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  premium       boolean not null default false,
  status        text not null default 'none'
                check (status in ('none', 'trial', 'active', 'cancelled', 'grace', 'on_hold', 'expired', 'refunded')),
  store         text,                          -- play_store, app_store, promotional…
  product       text,                          -- frostpom_premium:mensual / frostpom_premium:anual
  period_type   text,                          -- trial, intro, normal, prepaid
  expires_at    timestamptz,                   -- null con premium = sin vencimiento (regalo de por vida)
  will_renew    boolean not null default false,
  billing_issue boolean not null default false,
  sandbox       boolean not null default false,  -- compra de prueba (probadores de licencias)
  updated_at    timestamptz not null default now(),
  synced_at     timestamptz                    -- última vez que la app pidió revisar (límite de uso)
);
-- (v4.9.1) Gemas compradas en total (paquetes de Google Play verificados por RevenueCat). Solo sube: lo que se
-- reembolsa se anota aparte (private.gem_refunds).
alter table private.entitlements add column if not exists purchased_gems int not null default 0 check (purchased_gems >= 0);
-- (v6.0.0) Lo último que dijo RevenueCat. Después de un reembolso puede bajar; así la compra siguiente se nota.
alter table private.entitlements add column if not exists rc_gems int check (rc_gems >= 0);

-- (v6.0.0, auditoría X12) Paquetes de gemas que Google devolvió. La regla: si te devuelven el dinero, esas gemas
-- se descuentan una sola vez, y tu saldo nunca queda por debajo de cero (terminos.html, punto 8).
create table if not exists private.gem_refunds (
  tx         text primary key,   -- el número de la compra
  user_id    uuid not null references auth.users (id) on delete cascade,
  product    text not null,
  gems       int not null check (gems between 1 and 100000),
  taken      int not null default 0 check (taken >= 0), -- las que de verdad se descontaron (quizá ya las había gastado)
  created_at timestamptz not null default now()
);
create index if not exists gem_refunds_user on private.gem_refunds (user_id);

-- Los avisos de RevenueCat que llegaron (para revisar si algo no llegó). Sin datos personales.
create table if not exists private.billing_events (
  event_id    text primary key,
  app_user_id text not null,
  type        text not null,
  environment text,
  received_at timestamptz not null default now()
);
create index if not exists billing_events_user on private.billing_events (app_user_id, received_at desc);

alter table private.entitlements   enable row level security;
alter table private.billing_events enable row level security;
alter table private.gem_refunds    enable row level security;
revoke all on private.entitlements, private.billing_events, private.gem_refunds from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on private.entitlements, private.billing_events, private.gem_refunds from anon, authenticated';
  end if;
end $$;

-- Tu Premium según el servidor (ninguna fila si nunca te suscribiste). Solo cuentas con correo.
create or replace function public.get_entitlements()
returns table (premium boolean, status text, store text, product text, period_type text,
               expires_at timestamptz, will_renew boolean, billing_issue boolean, sandbox boolean, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := private.require_account();
begin
  -- Si la fecha ya pasó (y no llegó el aviso), el servidor ya no dice "Premium"
  return query select
    e.premium and (e.expires_at is null or e.expires_at > now()),
    case when e.premium and e.expires_at is not null and e.expires_at <= now() then 'expired' else e.status end,
    e.store, e.product, e.period_type, e.expires_at, e.will_renew, e.billing_issue, e.sandbox, e.updated_at
  from private.entitlements e where e.user_id = uid;
end $$;

-- SOLO para las Edge Functions (service_role): guarda lo que RevenueCat dice de una cuenta.
-- p_user llega como texto (el "App User ID" de RevenueCat): si no es una cuenta con correo de
-- FrostPom (por ejemplo, un id anónimo de RevenueCat o un aviso de prueba), no se guarda nada y
-- devuelve false. p_event = { id, type, environment } del aviso (opcional), para el registro.
create or replace function public.billing_apply(p_user text, p_state jsonb, p_event jsonb default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid;
  st   text := coalesce(p_state->>'status', 'none');
  exp  timestamptz;
  gp   int;
  back jsonb := p_event->'refund';  -- (v6.0.0) { tx, product, gems }: se devolvió el dinero de un paquete
  lost int := 0;
  had  int;
  ver  int;
begin
  if p_event is not null and coalesce(p_event->>'id', '') <> '' then
    insert into private.billing_events (event_id, app_user_id, type, environment)
    values (left(p_event->>'id', 100), left(coalesce(p_user, ''), 100), left(coalesce(p_event->>'type', '?'), 60), left(p_event->>'environment', 20))
    on conflict (event_id) do nothing;
  end if;
  if coalesce(p_user, '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  uid := p_user::uuid;
  if not exists (select 1 from auth.users u where u.id = uid and not coalesce(u.is_anonymous, false)) then
    return false;
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object'
     or st not in ('none', 'trial', 'active', 'cancelled', 'grace', 'on_hold', 'expired', 'refunded') then
    raise exception 'billing_invalid' using errcode = '22023';
  end if;
  begin
    exp := nullif(p_state->>'expires_at', '')::timestamptz;
  exception when others then
    raise exception 'billing_invalid' using errcode = '22023';
  end;
  -- (v4.9.1) Gemas compradas en total según RevenueCat (un número entero, o 0 si no viene)
  gp := case when jsonb_typeof(p_state->'gems_purchased') = 'number'
             then least(greatest(floor((p_state->>'gems_purchased')::numeric), 0), 100000000)::int else 0 end;
  -- (v6.0.0) El reembolso de un paquete de gemas: cada compra se descuenta una sola vez, aunque el aviso se repita
  if jsonb_typeof(back) = 'object' and coalesce(back->>'tx', '') <> '' and coalesce(back->>'gems', '') ~ '^[0-9]{1,6}$' then
    insert into private.gem_refunds (tx, user_id, product, gems)
    values (left(back->>'tx', 200), uid, left(coalesce(back->>'product', ''), 100), (back->>'gems')::int)
    on conflict (tx) do nothing;
    if found then
      select greatest(floor((sv.data #>> '{progress,gems}')::numeric), 0)::int, sv.version into had, ver
        from private.saves sv where sv.user_id = uid and jsonb_typeof(sv.data #> '{progress,gems}') = 'number' for update;
      if found and had > 0 then
        lost := least(had, (back->>'gems')::int);
        update private.saves sv set data = jsonb_set(sv.data, '{progress,gems}', to_jsonb(had - lost)), version = ver + 1, updated_at = now()
         where sv.user_id = uid;
        update private.gem_refunds r set taken = lost where r.tx = left(back->>'tx', 200);
        perform private.notify(uid, jsonb_build_object('k', 'p', 'v', ver + 1)); -- tus aparatos traen el saldo nuevo
      end if;
    end if;
  end if;
  insert into private.entitlements as e (user_id, premium, status, store, product, period_type, expires_at,
                                         will_renew, billing_issue, sandbox, purchased_gems, rc_gems, updated_at)
  values (uid, coalesce((p_state->>'premium')::boolean, false), st, left(p_state->>'store', 40),
          left(p_state->>'product', 100), left(p_state->>'period_type', 20), exp,
          coalesce((p_state->>'will_renew')::boolean, false), coalesce((p_state->>'billing_issue')::boolean, false),
          coalesce((p_state->>'sandbox')::boolean, false), gp, gp, now())
  on conflict (user_id) do update set
    premium = excluded.premium, status = excluded.status, store = excluded.store, product = excluded.product,
    period_type = excluded.period_type, expires_at = excluded.expires_at, will_renew = excluded.will_renew,
    billing_issue = excluded.billing_issue, sandbox = excluded.sandbox,
    -- Solo sube: se suma lo que RevenueCat dice de más. Su número solo puede bajar por lo reembolsado (una
    -- respuesta incompleta con 0 no hace que las mismas compras cuenten dos veces).
    purchased_gems = least(e.purchased_gems::bigint + greatest(excluded.rc_gems - coalesce(e.rc_gems, e.purchased_gems), 0), 100000000)::int,
    rc_gems = greatest(excluded.rc_gems, e.purchased_gems
                - coalesce((select sum(r.gems) from private.gem_refunds r where r.user_id = uid), 0)::int, 0),
    updated_at = now();
  -- Tus otros aparatos se enteran al instante (Realtime): "revisa tu Premium". Sin datos personales.
  perform private.notify(uid, jsonb_build_object('k', 'e'));
  return true;
end $$;

-- SOLO para premium-sync (service_role): ¿puede esta cuenta pedir revisar su Premium ahora?
-- Máximo una vez cada 10 segundos por cuenta (así nadie usa la función para molestar a RevenueCat).
create or replace function public.billing_sync_gate(p_user uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ok boolean;
begin
  if not exists (select 1 from auth.users u where u.id = p_user and not coalesce(u.is_anonymous, false)) then
    return false;
  end if;
  insert into private.entitlements as e (user_id, synced_at) values (p_user, now())
  on conflict (user_id) do update set synced_at = now()
   where e.synced_at is null or e.synced_at < now() - interval '10 seconds'
  returning true into ok;
  return coalesce(ok, false);
end $$;

-- ---------------------------------------------------------------------
-- Permisos: las funciones públicas solo para quien tiene sesión (anónima o con correo).
-- username_available y get_leaderboard también se pueden llamar sin sesión.
-- ---------------------------------------------------------------------
revoke all on all functions in schema private from public;
revoke execute on function public.username_available(text) from public;
revoke execute on function public.set_profile(text, text, text, text, boolean) from public;
revoke execute on function public.set_board_visibility(boolean) from public;
revoke execute on function public.start_session(int) from public;
revoke execute on function public.finish_session(uuid, int, int) from public;
revoke execute on function public.get_leaderboard(text, int) from public;
revoke execute on function public.create_transfer_code() from public;
revoke execute on function public.redeem_transfer_code(text) from public;
revoke execute on function public.export_my_data() from public;
revoke execute on function public.delete_my_account() from public;
revoke execute on function public.load_progress() from public;
revoke execute on function public.save_progress(jsonb, int) from public;
revoke execute on function public.delete_my_cloud_account() from public;
revoke execute on function public.report_name(text, text) from public;
revoke execute on function public.get_timer() from public;
revoke execute on function public.set_timer(jsonb, timestamptz, text) from public;
revoke execute on function public.claim_block(text, text) from public;
revoke execute on function public.account_status() from public;
revoke execute on function public.my_board_status() from public;
revoke execute on function public.get_entitlements() from public;
revoke execute on function public.billing_apply(text, jsonb, jsonb) from public;
revoke execute on function public.billing_sync_gate(uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on all functions in schema private from anon, authenticated';
    execute 'revoke execute on function public.set_profile(text, text, text, text, boolean), public.set_board_visibility(boolean), public.start_session(int), public.finish_session(uuid, int, int), public.create_transfer_code(), public.redeem_transfer_code(text), public.export_my_data(), public.delete_my_account() from anon';
    execute 'grant execute on function public.username_available(text), public.get_leaderboard(text, int) to anon, authenticated';
    execute 'grant execute on function public.set_profile(text, text, text, text, boolean), public.set_board_visibility(boolean), public.start_session(int), public.finish_session(uuid, int, int), public.create_transfer_code(), public.redeem_transfer_code(text), public.export_my_data(), public.delete_my_account() to authenticated';
    execute 'revoke execute on function public.load_progress(), public.save_progress(jsonb, int), public.delete_my_cloud_account() from anon';
    execute 'grant execute on function public.load_progress(), public.save_progress(jsonb, int), public.delete_my_cloud_account() to authenticated';
    execute 'revoke execute on function public.report_name(text, text) from anon';
    execute 'grant execute on function public.report_name(text, text) to authenticated';
    execute 'revoke execute on function public.get_timer(), public.set_timer(jsonb, timestamptz, text), public.claim_block(text, text) from anon';
    execute 'grant execute on function public.get_timer(), public.set_timer(jsonb, timestamptz, text), public.claim_block(text, text) to authenticated';
    execute 'revoke execute on function public.account_status() from anon';
    execute 'grant execute on function public.account_status() to authenticated';
    -- (v4.8.2) El estado de tu nombre en el ranking
    execute 'revoke execute on function public.my_board_status() from anon';
    execute 'grant execute on function public.my_board_status() to authenticated';
    -- (v4.7.0) Premium: leerlo, cualquiera con sesión; escribirlo, SOLO las Edge Functions
    execute 'revoke execute on function public.get_entitlements() from anon';
    execute 'grant execute on function public.get_entitlements() to authenticated';
    execute 'revoke execute on function public.billing_apply(text, jsonb, jsonb), public.billing_sync_gate(uuid) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.billing_apply(text, jsonb, jsonb), public.billing_sync_gate(uuid) to service_role';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- (v4.5.1) Los nombres ya guardados que el filtro nuevo no permite se esconden del ranking (y se
-- anotan como "escondidos por el filtro"). Revisa la lista con: select * from private.review_names();
-- ---------------------------------------------------------------------
update private.profiles set hidden = true, auto_hidden = true
 where not hidden and private.name_blocked(username);

-- ---------------------------------------------------------------------
-- (v4.5.1) Realtime: cada cuenta (con sesión) escucha SOLO su canal privado "frostpom:<su id>".
-- Nadie puede enviar por ese canal desde la app (no hay política para insertar): los avisos los
-- manda únicamente el servidor (private.notify). Si tu proyecto no tiene Realtime, esto no hace nada.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'Este proyecto no tiene Realtime: los avisos al instante quedan apagados (la app pregunta cada 10 s).';
    return;
  end if;
  -- (En Supabase, realtime.messages ya trae Row Level Security encendido.)
  begin
    execute 'drop policy if exists "frostpom: cada cuenta escucha sus avisos" on realtime.messages';
    execute $pol$
      create policy "frostpom: cada cuenta escucha sus avisos" on realtime.messages
        for select to authenticated
        using ( (select realtime.topic()) = 'frostpom:' || (select auth.uid())::text
                and extension = 'broadcast' )
    $pol$;
  exception when insufficient_privilege then
    raise notice 'No se pudo crear la política de Realtime (permisos). Créala a mano: docs/MULTI-DISPOSITIVO.md, sección 10. Todo lo demás quedó bien.';
  end;
end $$;
