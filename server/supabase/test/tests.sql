-- Pruebas del servidor del ranking (v3.9). Se ejecutan con server/supabase/test/run_local.sh
-- Cada bloque falla con un mensaje claro si algo no se cumple.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on

-- Personas de prueba:
--  Ana (con correo), Beto, Caro (sale del ranking), Dani (pasa su lugar a Eva, con correo),
--  Fede (se une con Gabi, con correo), Hugo (nombre ocultado) y una cuenta anónima vieja.
insert into auth.users (id, is_anonymous) values
  ('11111111-1111-1111-1111-111111111111', false),
  ('22222222-2222-2222-2222-222222222222', true),
  ('33333333-3333-3333-3333-333333333333', true),
  ('44444444-4444-4444-4444-444444444444', true),
  ('55555555-5555-5555-5555-555555555555', false),
  ('66666666-6666-6666-6666-666666666666', true),
  ('77777777-7777-7777-7777-777777777777', false),
  ('88888888-8888-8888-8888-888888888888', true);
insert into auth.users (id, is_anonymous, created_at) values
  ('99999999-9999-9999-9999-999999999999', true, now() - interval '10 days');

-- Ayudante de prueba: crea una sesión terminada de N minutos para alguien (como dueño)
create function pg_temp.studied(p_user uuid, p_min int, p_finished timestamptz default now()) returns void
language sql as $$
  insert into private.study_sessions (user_id, planned_sec, started_at, finished_at, credited_sec, status)
  values (p_user, least(p_min * 60, 10800), p_finished - make_interval(mins => p_min), p_finished, p_min * 60, 'done');
$$;

-- ===================== Nombres: mismas reglas que la app =====================
do $$
declare n text;
begin
  foreach n in array array['kevin','nightowl','conocer','xavier','luna.k','Kaka','computadora','esperanza','MariaCálculo','Sebas_23','pingu.estudia'] loop
    perform private.check_username(n);
  end loop;
  foreach n in array array['ab','nombre con espacios','<script>','12345','putito99','Pu7a_123','m.i.e.r.d.a','n1gg4','Hitler88','admin','puuuta','kkk_fan','perrra','frostpom_oficial'] loop
    begin
      perform private.check_username(n);
      raise exception 'FALLO: aceptó el nombre "%"', n;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  raise notice 'OK  nombres: los inocentes pasan ("kevin", "esperanza"…) y los ofensivos no';
end $$;

-- ===================== Ana =====================
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
declare r record;
begin
  select * into r from public.set_profile('Ana_23', 'CO', '🐧', 'America/Bogota');
  assert r.username = 'Ana_23', 'el nombre se guarda tal cual';
  assert r.show_on_board, 'FALLO: por defecto todos aparecen';
  begin
    perform public.set_profile('Pu7a_1');
    raise exception 'FALLO: aceptó un nombre grosero';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK  perfil: nombre de usuario revisado y aparece por defecto';
end $$;

-- Trampa 1: empezar y terminar al instante diciendo "estudié 25 min".
do $$
declare sid uuid; r record;
begin
  sid := public.start_session(1500);
  select * into r from public.finish_session(sid, 1500);
  assert r.credited_sec = 0, 'FALLO: terminar al instante dio ' || r.credited_sec || ' s';
  raise notice 'OK  trampa "termino ya y digo 25 min": 0 minutos acreditados';
end $$;

-- Sesión real: el servidor la inicia; simulamos que pasaron 10 minutos.
select public.start_session(1500) as sid \gset
reset role;
update private.study_sessions set started_at = now() - interval '10 minutes' where id = :'sid';
set role authenticated;
set st.sid = :'sid';
do $$
declare r record;
begin
  -- Trampa 2: decir que fueron 25 min cuando pasaron 10. Solo cuentan ~10.
  select * into r from public.finish_session(current_setting('st.sid')::uuid, 1500, 1000000);
  assert r.credited_sec between 600 and 605, 'FALLO: se acreditaron ' || r.credited_sec || ' s en vez de ~600';
  raise notice 'OK  trampa "digo 25 min, pasaron 10": se acreditan % s', r.credited_sec;
  -- Trampa 3: terminar dos veces la misma sesión.
  begin
    perform public.finish_session(current_setting('st.sid')::uuid, 1500);
    raise exception 'FALLO: dejó terminar dos veces la misma sesión';
  exception when no_data_found then null;
  end;
  raise notice 'OK  no se puede terminar dos veces la misma sesión';
end $$;

-- Trampa 4: decir que tienes 1.000.000 de XP para mostrar el emblema de Leyenda.
reset role;
do $$
declare x int;
begin
  select xp into x from private.profiles where user_id = '11111111-1111-1111-1111-111111111111';
  assert x <= 10 * 3 + 60 + 300, 'FALLO: la XP no se acotó (' || x || ')';
  raise notice 'OK  trampa "tengo 1.000.000 de XP": se guarda solo % (lo posible con 10 min)', x;
end $$;
set role authenticated;

-- Acceso directo a las tablas: debe estar prohibido.
do $$
begin
  begin
    perform 1 from private.daily_totals;
    raise exception 'FALLO: pudo leer la tabla directamente';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into private.daily_totals (user_id, day, credited_sec) values (auth.uid(), current_date, 999999);
    raise exception 'FALLO: pudo escribir minutos directamente';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.hide_name('Ana_23');
    raise exception 'FALLO: un usuario pudo usar las herramientas del dueño';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  las tablas y las herramientas del dueño no se pueden usar desde la app';
end $$;

-- Límite diario: aunque estudie 6 horas, solo cuentan 4 en el ranking.
reset role;
update private.daily_totals set credited_sec = 4 * 3600 - 300 where user_id = '11111111-1111-1111-1111-111111111111';
set role authenticated;
select public.start_session(3600) as sid2 \gset
reset role;
update private.study_sessions set started_at = now() - interval '60 minutes' where id = :'sid2';
set role authenticated;
set st.sid2 = :'sid2';
do $$
declare r record;
begin
  select * into r from public.finish_session(current_setting('st.sid2')::uuid, 3600);
  assert r.credited_sec = 300 and r.capped, 'FALLO: el límite diario no se aplicó (' || r.credited_sec || ')';
  raise notice 'OK  límite diario: de 60 min solo cuentan 5 (se llegó a las 4 h)';
end $$;

-- ===================== Beto =====================
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
begin
  -- El nombre no se repite (sin importar mayúsculas)
  begin
    perform public.set_profile('ana_23');
    raise exception 'FALLO: Beto tomó el nombre de Ana';
  exception when unique_violation then null;
  end;
  perform public.set_profile('Beto.fan', 'MX', 'no-es-un-animal', 'Zona/Inventada');
  -- Beto no puede terminar la sesión de Ana.
  begin
    perform public.finish_session(current_setting('st.sid2')::uuid, 60);
    raise exception 'FALLO: Beto terminó una sesión ajena';
  exception when no_data_found then null;
  end;
  raise notice 'OK  el nombre no se repite y nadie puede tocar sesiones de otra persona';
end $$;
reset role;
do $$
declare r record;
begin
  select avatar, time_zone into r from private.profiles where username = 'Beto.fan';
  assert r.avatar = '🐧' and r.time_zone = 'UTC', 'FALLO: aceptó un avatar o una zona horaria inventados';
  raise notice 'OK  avatar y zona horaria inventados se reemplazan por los de siempre';
end $$;

-- (v4.9.1) La zona horaria solo se cambia una vez cada 7 días (si no, saltando de UTC+14 a UTC−12 el
-- mismo día real contaría como varios días y se pasaría el tope de 4 h)
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin perform public.set_profile('Beto.fan', 'MX', '🦊', 'Pacific/Kiritimati'); end $$;  -- 1er cambio: sí
do $$ begin perform public.set_profile('Beto.fan', 'MX', '🦊', 'Etc/GMT+12'); end $$;          -- 2º, enseguida: no
reset role;
do $$
declare r record;
begin
  select time_zone, tz_changed_at into r from private.profiles where username = 'Beto.fan';
  assert r.time_zone = 'Pacific/Kiritimati' and r.tz_changed_at is not null,
    'FALLO: dejó cambiar la zona horaria dos veces seguidas';
  raise notice 'OK  la zona horaria solo se cambia una vez cada 7 días (el segundo cambio se ignora)';
end $$;
-- Pasada la semana, se puede cambiar otra vez; con la misma zona no se gasta el cambio
update private.profiles set tz_changed_at = now() - interval '8 days' where username = 'Beto.fan';
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin perform public.set_profile('Beto.fan', 'MX', '🦊', 'Pacific/Kiritimati'); end $$;  -- misma zona
do $$ begin perform public.set_profile('Beto.fan', 'MX', '🦊', 'UTC'); end $$;                 -- cambio: sí
reset role;
do $$
declare r record;
begin
  select time_zone, tz_changed_at into r from private.profiles where username = 'Beto.fan';
  assert r.time_zone = 'UTC' and r.tz_changed_at > now() - interval '1 minute',
    'FALLO: después de 7 días no dejó cambiar la zona horaria';
  raise notice 'OK  después de 7 días se puede cambiar la zona horaria otra vez';
end $$;
do $$ begin perform pg_temp.studied('22222222-2222-2222-2222-222222222222', 20); end $$;

-- ===================== Caro (sale del ranking) =====================
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin perform public.set_profile('caro.lee', 'AR', '🦊', 'America/Argentina/Buenos_Aires', false); end $$;
reset role;
do $$ begin perform pg_temp.studied('33333333-3333-3333-3333-333333333333', 45); end $$;
set role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.get_leaderboard('week', 50) where username = 'caro.lee';
  assert n = 0, 'FALLO: Caro aparece aunque salió del ranking';
  perform public.set_board_visibility(true);
  select count(*) into n from public.get_leaderboard('week', 50) where username = 'caro.lee' and is_me;
  assert n = 1, 'FALLO: Caro no volvió a aparecer';
  perform public.set_board_visibility(false);
  raise notice 'OK  salir del ranking y volver funciona';
end $$;

-- ===================== El ranking =====================
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
declare r record; n int;
begin
  select count(*) into n from public.get_leaderboard('week', 50);
  assert n = 2, 'FALLO: el ranking debería tener a Ana y Beto, tiene ' || n;
  select * into r from public.get_leaderboard('week', 50) where is_me;
  assert r.username = 'Beto.fan' and r.minutes = 20 and r.pos = 1, 'FALLO: Beto debería ser 1.º con 20 min: ' || row_to_json(r)::text;
  select * into r from public.get_leaderboard('week', 50) where username = 'Ana_23';
  assert r.minutes = 15 and r.country = 'CO' and r.avatar = '🐧' and not r.is_me, 'FALLO: fila de Ana: ' || row_to_json(r)::text;
  select count(*) into n from public.get_leaderboard('season', 50);
  assert n = 2, 'FALLO: la temporada debería tener 2 personas';
  begin
    perform public.get_leaderboard('all', 50);
    raise exception 'FALLO: aceptó un periodo inválido';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK  ranking semanal y de temporada: Beto 20 min (1.º), Ana 15 min';
end $$;

-- La semana empieza el lunes 00:00 UTC: lo de antes no cuenta en la semana.
reset role;
do $$ begin perform pg_temp.studied('22222222-2222-2222-2222-222222222222', 30, private.week_start() - interval '1 minute'); end $$;
select (case when private.week_start() - interval '1 minute' >= private.season_start() then 50 else 20 end) as expect \gset
set st.expect = :'expect';
set role authenticated;
do $$
declare w int; s int; expect int := current_setting('st.expect')::int;
begin
  select minutes into w from public.get_leaderboard('week', 50) where is_me;
  select minutes into s from public.get_leaderboard('season', 50) where is_me;
  assert w = 20, 'FALLO: una sesión de la semana pasada contó en esta semana';
  assert s = expect, 'FALLO: la temporada debería sumar ' || expect || ', suma ' || s;
  raise notice 'OK  la semana se reinicia el lunes 00:00 UTC (temporada: % min)', s;
end $$;

-- El ranking no expone identificadores internos.
do $$
declare cols text;
begin
  select string_agg(a.attname, ',' order by a.n) into cols
    from pg_proc p
    cross join lateral unnest(p.proargnames) with ordinality as a(attname, n)
   where p.proname = 'get_leaderboard' and a.attname not like 'p\_%';
  assert cols !~ 'user_id', 'FALLO: el ranking devuelve user_id';
  raise notice 'OK  el ranking solo devuelve: %', cols;
end $$;

-- ===================== Moderación: ocultar un nombre =====================
set request.jwt.claim.sub = '88888888-8888-8888-8888-888888888888';
do $$ begin perform public.set_profile('hugo.x'); end $$;
reset role;
do $$ begin perform pg_temp.studied('88888888-8888-8888-8888-888888888888', 5); end $$;
do $$
declare n int;
begin
  assert private.hide_name('HUGO.X') = 1, 'FALLO: no encontró el nombre';
  select count(*) into n from public.get_leaderboard('week', 50) where username = 'hugo.x';
  assert n = 0, 'FALLO: el nombre ocultado sigue en el ranking';
  perform private.hide_name('hugo.x', false);
  select count(*) into n from public.get_leaderboard('week', 50) where username = 'hugo.x';
  assert n = 1, 'FALLO: el nombre no volvió a aparecer';
  raise notice 'OK  el dueño puede ocultar y volver a mostrar un nombre';
end $$;

-- ===================== Sin sesión (anon) =====================
set role anon;
set request.jwt.claim.sub = '';
do $$
declare n int;
begin
  select count(*) into n from public.get_leaderboard('week', 10) where is_me;
  assert n = 0, 'FALLO: sin sesión no puede haber "tú"';
  assert public.username_available('libre_99'), 'FALLO: un nombre libre aparece ocupado';
  assert not public.username_available('ANA_23'), 'FALLO: un nombre ocupado aparece libre';
  assert not public.username_available('Pu7a_1'), 'FALLO: un nombre grosero aparece libre';
  begin
    perform public.start_session(1500);
    raise exception 'FALLO: un visitante sin cuenta pudo empezar una sesión';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  sin sesión: se puede ver el ranking y revisar nombres, pero no sumar minutos';
end $$;

-- ===================== Pasar el lugar: Dani (anónima) → Eva (con correo) =====================
reset role;
set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$ begin perform public.set_profile('dani_x'); end $$;
reset role;
do $$ begin perform pg_temp.studied('44444444-4444-4444-4444-444444444444', 12); end $$;
set role authenticated;
select public.create_transfer_code() as code \gset
set st.code = :'code';
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$
declare r record;
begin
  begin
    perform public.redeem_transfer_code('codigo-inventado');
    raise exception 'FALLO: aceptó un código inventado';
  exception when no_data_found then null;
  end;
  assert public.redeem_transfer_code(current_setting('st.code')), 'FALLO: no canjeó el código';
  select * into r from public.get_leaderboard('week', 50) where is_me;
  assert r.username = 'dani_x' and r.minutes = 12, 'FALLO: el lugar no pasó a la cuenta con correo';
  begin
    perform public.redeem_transfer_code(current_setting('st.code'));
    raise exception 'FALLO: el código sirvió dos veces';
  exception when no_data_found then null;
  end;
  raise notice 'OK  pasar el lugar a la cuenta con correo (código de un solo uso)';
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from auth.users where id = '44444444-4444-4444-4444-444444444444'), 'FALLO: quedó la cuenta anónima';
  raise notice 'OK  la cuenta anónima de origen se borra';
end $$;

-- Código vencido
set role authenticated;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
do $$ begin perform public.set_profile('fede.f'); end $$;
select public.create_transfer_code() as oldcode \gset
reset role;
update private.transfer_codes set expires_at = now() - interval '1 second';
set role authenticated;
set st.oldcode = :'oldcode';
set request.jwt.claim.sub = '77777777-7777-7777-7777-777777777777';
do $$
begin
  begin
    perform public.redeem_transfer_code(current_setting('st.oldcode'));
    raise exception 'FALLO: aceptó un código vencido';
  exception when no_data_found then null;
  end;
  raise notice 'OK  un código vencido no sirve';
end $$;

-- Unir dos perfiles: Fede (anónimo, 30 min) → Gabi (con correo, 20 min) = 50 min a nombre de Gabi
do $$ begin perform public.set_profile('gabi.g'); end $$;
reset role;
do $$ begin perform pg_temp.studied('66666666-6666-6666-6666-666666666666', 30); end $$;
do $$ begin perform pg_temp.studied('77777777-7777-7777-7777-777777777777', 20); end $$;
set role authenticated;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
select public.create_transfer_code() as code2 \gset
set st.code2 = :'code2';
set request.jwt.claim.sub = '77777777-7777-7777-7777-777777777777';
do $$
declare r record;
begin
  perform public.redeem_transfer_code(current_setting('st.code2'));
  select * into r from public.get_leaderboard('week', 50) where is_me;
  assert r.username = 'gabi.g' and r.minutes = 50, 'FALLO: no se sumaron los minutos: ' || row_to_json(r)::text;
  assert public.username_available('fede.f'), 'FALLO: el nombre del perfil unido no quedó libre';
  raise notice 'OK  unir dos perfiles suma los minutos (50 min para gabi.g)';
end $$;

-- ===================== Descargar y borrar =====================
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
declare j jsonb;
begin
  j := public.export_my_data();
  assert j->'profile'->>'username' = 'Ana_23' and jsonb_array_length(j->'sessions') = 3, 'FALLO: exportación incompleta: ' || j::text;
  assert not (j->'profile' ? 'user_id') and not (j->'profile' ? 'hidden'), 'FALLO: la exportación incluye datos internos';
  perform public.delete_my_account();
  raise notice 'OK  descargar mis datos (% sesiones) y borrarlos', jsonb_array_length(j->'sessions');
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin perform public.delete_my_account(); end $$;
reset role;
do $$
begin
  assert not exists (select 1 from private.profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'FALLO: quedó el perfil de Ana';
  assert not exists (select 1 from private.study_sessions where user_id = '11111111-1111-1111-1111-111111111111'), 'FALLO: quedaron sesiones de Ana';
  assert exists (select 1 from auth.users where id = '11111111-1111-1111-1111-111111111111'), 'FALLO: se borró la cuenta con correo (debe quedar para recuperar la contraseña)';
  assert not exists (select 1 from auth.users where id = '22222222-2222-2222-2222-222222222222'), 'FALLO: quedó la cuenta anónima de Beto';
  raise notice 'OK  al borrar no quedan datos del ranking (la cuenta con correo se conserva; la anónima no)';
end $$;

-- ===================== Limpieza (dueño) =====================
update private.profiles set last_active = now() - interval '100 days' where username = 'hugo.x';
do $$
declare r record;
begin
  select * into r from private.cleanup(90);
  assert not exists (select 1 from auth.users where id = '99999999-9999-9999-9999-999999999999'), 'FALLO: no borró la cuenta anónima abandonada';
  assert not exists (select 1 from auth.users where id = '88888888-8888-8888-8888-888888888888'), 'FALLO: no borró al anónimo inactivo 100 días';
  assert exists (select 1 from auth.users where id = '33333333-3333-3333-3333-333333333333'), 'FALLO: borró a alguien activo';
  assert exists (select 1 from auth.users where id = '55555555-5555-5555-5555-555555555555'), 'FALLO: borró una cuenta con correo';
  raise notice 'OK  limpieza: % cuentas anónimas abandonadas borradas', r.deleted_users;
end $$;

-- ===================== (v4.0) Cuentas en línea: guardar el progreso =====================
insert into auth.users (id, is_anonymous) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', false);
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$
declare v int; r record;
begin
  select count(*) into v from public.load_progress();
  assert v = 0, 'FALLO: una cuenta nueva no debería tener progreso';
  v := public.save_progress('{"progress":{"xp":120},"profile":{"nick":"iris","photo":"data:image/png;base64,AAAA"},"account":{"hash":"secreto"}}', 0);
  assert v = 1, 'FALLO: la primera versión debe ser 1';
  select * into r from public.load_progress();
  assert (r.data->'progress'->>'xp')::int = 120 and r.version = 1, 'FALLO: no se trajo lo guardado';
  assert not (r.data->'profile' ? 'photo'), 'FALLO: la foto se guardó en el servidor';
  assert not (r.data ? 'account'), 'FALLO: la cuenta local (huella de la contraseña) se guardó en el servidor';
  v := public.save_progress('{"progress":{"xp":150}}', 1);
  assert v = 2, 'FALLO: la segunda versión debe ser 2';
  begin
    perform public.save_progress('{"progress":{"xp":10}}', 1);  -- otro equipo con una copia vieja
    raise exception 'FALLO: una copia vieja pisó a una más nueva';
  exception when serialization_failure then null;
  end;
  begin
    perform public.save_progress(jsonb_build_object('x', repeat('a', 1100000)), 2);
    raise exception 'FALLO: aceptó un guardado de más de 1 MB';
  exception when program_limit_exceeded then null;
  end;
  begin
    perform public.save_progress('[1,2,3]', 2);
    raise exception 'FALLO: aceptó algo que no es un objeto';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK  cuentas en línea: guardar y traer el progreso (sin foto ni contraseña), versiones y tamaño máximo';
end $$;

-- Las cuentas anónimas (las del ranking) no guardan progreso, y sin sesión tampoco
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
begin
  begin
    perform public.save_progress('{"progress":{}}', 0);
    raise exception 'FALLO: una cuenta anónima guardó progreso';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  una cuenta anónima no puede guardar progreso';
end $$;
set role anon;
set request.jwt.claim.sub = '';
do $$
begin
  begin
    perform public.load_progress();
    raise exception 'FALLO: un visitante sin cuenta leyó progreso';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  sin sesión no se puede leer ni guardar progreso';
end $$;

-- Eliminar la cuenta en línea: se va todo, también la cuenta con correo
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
do $$ begin perform public.set_profile('iris.v'); perform public.delete_my_cloud_account(); end $$;
reset role;
do $$
begin
  assert not exists (select 1 from auth.users where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 'FALLO: quedó la cuenta con correo';
  assert not exists (select 1 from private.saves where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 'FALLO: quedó el progreso';
  assert not exists (select 1 from private.profiles where username = 'iris.v'), 'FALLO: quedó el perfil del ranking';
  raise notice 'OK  eliminar la cuenta en línea borra el progreso, el ranking y la cuenta';
end $$;
-- ===================== (v4.1) Reportar nombres del ranking =====================
reset role;
insert into auth.users (id, is_anonymous) values
  ('b0000000-0000-0000-0000-000000000001', false);   -- Tomi: su nombre será reportado
-- Quienes reportan: (v4.9.1) cuentas con correo de más de 3 días (las únicas cuyos reportes cuentan)
insert into auth.users (id, is_anonymous, created_at) values
  ('b0000000-0000-0000-0000-000000000011', false, now() - interval '10 days'),
  ('b0000000-0000-0000-0000-000000000012', false, now() - interval '10 days'),
  ('b0000000-0000-0000-0000-000000000013', false, now() - interval '10 days'),
  ('b0000000-0000-0000-0000-000000000014', false, now() - interval '10 days');
-- (v4.9.1) Cuentas cuyos reportes NO cuentan: anónimas (aunque sean viejas) y con correo recién creadas
insert into auth.users (id, is_anonymous, created_at) values
  ('b0000000-0000-0000-0000-000000000021', true,  now() - interval '10 days'),
  ('b0000000-0000-0000-0000-000000000022', true,  now() - interval '10 days'),
  ('b0000000-0000-0000-0000-000000000023', false, now() - interval '1 day');
-- 20 nombres más, para probar el tope diario
insert into auth.users (id, is_anonymous)
  select ('c0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, true from generate_series(1, 21) i;
insert into private.profiles (user_id, username)
  select ('c0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'relleno_' || i from generate_series(1, 21) i;

set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
do $$ begin perform public.set_profile('tomi.reportado'); end $$;
do $$
begin
  perform public.report_name('tomi.reportado', 'ofensivo');   -- reportarse a sí mismo no cuenta
  perform public.report_name('no_existe_este_nombre', 'ofensivo');   -- no dice si existe: no falla
  raise notice 'OK  reportarse a uno mismo o un nombre que no existe no da error ni revela nada';
end $$;

set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000011';
do $$
begin
  perform public.report_name('TOMI.reportado ', 'ofensivo');   -- sin importar mayúsculas ni espacios
  perform public.report_name('tomi.reportado', 'otro');        -- la segunda vez no suma
  begin
    perform public.report_name('tomi.reportado', 'me cae mal');
    raise exception 'FALLO: aceptó un motivo inventado';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK  reportar: un reporte por persona y nombre, y solo motivos de la lista';
end $$;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000012';
do $$ begin perform public.report_name('tomi.reportado', 'suplantacion'); end $$;
reset role;
do $$
begin
  assert (select count(*) from private.reports r join private.profiles p on p.user_id = r.target_id where p.username = 'tomi.reportado') = 2,
    'FALLO: debían quedar 2 reportes (uno por persona, sin el de él mismo)';
  assert not (select hidden from private.profiles where username = 'tomi.reportado'), 'FALLO: se ocultó con solo 2 reportes';
  raise notice 'OK  con 2 personas el nombre sigue visible';
end $$;

-- (v4.9.1) Los reportes de cuentas anónimas o recién creadas no cuentan (sin error: no revela la regla)
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000021';
do $$ begin perform public.report_name('tomi.reportado', 'ofensivo'); end $$;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000022';
do $$ begin perform public.report_name('tomi.reportado', 'ofensivo'); end $$;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000023';
do $$ begin perform public.report_name('tomi.reportado', 'ofensivo'); end $$;
reset role;
do $$
begin
  assert (select count(*) from private.reports r join private.profiles p on p.user_id = r.target_id where p.username = 'tomi.reportado') = 2,
    'FALLO: contó reportes de cuentas anónimas o recién creadas';
  assert not (select hidden from private.profiles where username = 'tomi.reportado'),
    'FALLO: 3 cuentas anónimas o nuevas escondieron un nombre';
  raise notice 'OK  los reportes de cuentas anónimas o de menos de 3 días no cuentan';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000013';
do $$ begin perform public.report_name('tomi.reportado', 'datos'); end $$;
reset role;
do $$
declare r record;
begin
  assert (select hidden from private.profiles where username = 'tomi.reportado'), 'FALLO: con 3 personas el nombre debía ocultarse';
  select * into r from private.report_summary() where username = 'tomi.reportado';
  assert r.reports = 3 and r.hidden and r.reasons like '%datos%', 'FALLO: el resumen para el dueño no cuadra';
  raise notice 'OK  con 3 personas distintas el nombre se oculta solo y el dueño lo ve en report_summary()';
end $$;

-- Lo que hiciste también sale en tu copia de datos
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000011';
do $$
declare d jsonb := public.export_my_data();
begin
  assert jsonb_array_length(d->'reports_made') = 1 and d->'reports_made'->0->>'username' = 'tomi.reportado', 'FALLO: la copia de datos no trae los reportes hechos';
  raise notice 'OK  la copia de tus datos incluye los reportes que hiciste';
end $$;

-- Tope: 20 reportes al día por persona
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000014';
do $$
declare i int;
begin
  for i in 1..20 loop perform public.report_name('relleno_' || i, 'otro'); end loop;
  begin
    perform public.report_name('relleno_21', 'otro');
    raise exception 'FALLO: dejó reportar más de 20 veces en un día';
  exception when program_limit_exceeded then null;
  end;
  raise notice 'OK  máximo 20 reportes al día por persona';
end $$;

-- Sin sesión no se puede reportar
set role anon;
set request.jwt.claim.sub = '';
do $$
begin
  begin
    perform public.report_name('tomi.reportado', 'ofensivo');
    raise exception 'FALLO: un visitante sin sesión reportó';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  sin sesión no se puede reportar';
end $$;

-- Nadie lee la tabla de reportes directamente (ni con sesión)
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000011';
do $$
begin
  begin
    perform 1 from private.reports;
    raise exception 'FALLO: alguien con sesión leyó la tabla de reportes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.report_summary();
    raise exception 'FALLO: alguien con sesión usó la herramienta del dueño';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  los reportes y el resumen solo los ve el dueño';
end $$;

-- El dueño revisa: si el nombre estaba bien, lo vuelve a mostrar y se borran sus reportes
reset role;
do $$
begin
  perform private.hide_name('tomi.reportado', false);
  assert not (select hidden from private.profiles where username = 'tomi.reportado'), 'FALLO: no se volvió a mostrar';
  assert not exists (select 1 from private.report_summary() where username = 'tomi.reportado'), 'FALLO: quedaron sus reportes (se ocultaría otra vez)';
  raise notice 'OK  hide_name(nombre, false) lo vuelve a mostrar y limpia sus reportes';
end $$;

-- Borrar tu cuenta del ranking borra también los reportes que hiciste
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000014';
do $$ begin perform public.delete_my_account(); end $$;
reset role;
do $$
begin
  assert not exists (select 1 from private.reports where reporter_id = 'b0000000-0000-0000-0000-000000000014'), 'FALLO: quedaron los reportes de quien borró su cuenta';
  raise notice 'OK  al borrar tu cuenta se borran los reportes que hiciste';
end $$;

-- (v4.3) El dueño pasa un nombre atrapado en una sesión anónima a la cuenta con correo
reset role;
do $$
declare
  anon_id uuid := 'd4300000-0000-0000-0000-000000000001';
  mail_id uuid := 'd4300000-0000-0000-0000-000000000002';
  msg text;
begin
  insert into auth.users (id, email, is_anonymous) values (anon_id, null, true), (mail_id, 'sebas.prueba@ejemplo.com', false);
  insert into private.profiles (user_id, username) values (anon_id, 'sebas.atrapado');
  insert into private.daily_totals (user_id, day, credited_sec, sessions) values (anon_id, current_date, 1800, 1);
  assert (select anonymous from private.who_has_name('SEBAS.atrapado')), 'FALLO: who_has_name no dice que es anónima';
  msg := private.move_name('sebas.atrapado', 'Sebas.Prueba@ejemplo.com');
  assert (select user_id from private.profiles where username = 'sebas.atrapado') = mail_id, 'FALLO: el nombre no pasó a la cuenta con correo';
  assert (select credited_sec from private.daily_totals where user_id = mail_id and day = current_date) = 1800, 'FALLO: se perdieron los minutos';
  assert not exists (select 1 from auth.users where id = anon_id), 'FALLO: quedó la sesión anónima';
  assert msg like 'Listo:%', 'FALLO: mensaje inesperado';
  assert private.move_name('sebas.atrapado', 'sebas.prueba@ejemplo.com') like '%no hubo que mover%', 'FALLO: mover dos veces';
  raise notice 'OK  move_name pasa un nombre de una sesión anónima a la cuenta con correo (con sus minutos)';
end $$;

-- Si la cuenta con correo ya tenía otro nombre, se queda con el que se pasa y se suman los minutos
do $$
declare
  anon_id uuid := 'd4300000-0000-0000-0000-000000000003';
  mail_id uuid := 'd4300000-0000-0000-0000-000000000004';
begin
  insert into auth.users (id, email, is_anonymous) values (anon_id, null, true), (mail_id, 'otra.prueba@ejemplo.com', false);
  insert into private.profiles (user_id, username) values (anon_id, 'nombre.viejo'), (mail_id, 'nombre.nuevo');
  insert into private.daily_totals (user_id, day, credited_sec, sessions) values (anon_id, current_date, 600, 1), (mail_id, current_date, 900, 1);
  perform private.move_name('nombre.viejo', 'otra.prueba@ejemplo.com');
  assert (select username from private.profiles where user_id = mail_id) = 'nombre.viejo', 'FALLO: no quedó el nombre pedido';
  assert not exists (select 1 from private.profiles where username = 'nombre.nuevo'), 'FALLO: quedó el otro nombre';
  assert (select credited_sec from private.daily_totals where user_id = mail_id and day = current_date) = 1500, 'FALLO: no se sumaron los minutos';
  raise notice 'OK  move_name con dos perfiles: se queda el nombre pedido y se suman los minutos';
end $$;

-- (v4.3) ranking_check: qué pasó con los pomodoros de alguien, en palabras simples
do $$
declare
  uid uuid := 'd4300000-0000-0000-0000-000000000005';
  r   record;
begin
  insert into auth.users (id, email, is_anonymous) values (uid, 'revisar.prueba@ejemplo.com', false);
  insert into private.profiles (user_id, username) values (uid, 'amigo.revisar');
  insert into private.study_sessions (user_id, planned_sec, started_at, finished_at, credited_sec, status) values
    (uid, 1500, now() - interval '3 hours', now() - interval '150 minutes', 1500, 'done'),
    (uid, 1500, now() - interval '2 hours', now() - interval '119 minutes', 0, 'abandoned'),
    (uid, 1500, now() - interval '90 minutes', null, 0, 'active');
  assert (select count(*) from private.ranking_check('AMIGO.revisar')) = 5, 'FALLO: ranking_check no muestra perfil, semana y 3 pomodoros';
  select * into r from private.ranking_check('amigo.revisar') limit 1;
  assert r.que_paso like 'Aparece en el ranking · cuenta con correo%', 'FALLO: ranking_check no describe el perfil: ' || r.que_paso;
  assert exists (select 1 from private.ranking_check('amigo.revisar') where que_paso = 'Contó' and minutos = 25), 'FALLO: no muestra el pomodoro que contó';
  assert exists (select 1 from private.ranking_check('amigo.revisar') where que_paso like 'No contó: duró menos%'), 'FALLO: no explica el pomodoro corto';
  assert exists (select 1 from private.ranking_check('amigo.revisar') where que_paso like 'Empezó, pero la app nunca%'), 'FALLO: no explica el que nunca terminó';
  assert (select que_paso from private.ranking_check('nadie.asi') limit 1) like 'No hay nadie%', 'FALLO: nombre que no existe';
  raise notice 'OK  ranking_check explica qué pasó con los pomodoros de alguien';
end $$;

-- Nadie con sesión puede usar estas herramientas
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000011';
do $$
begin
  begin
    perform private.move_name('nombre.viejo', 'x@ejemplo.com');
    raise exception 'FALLO: alguien con sesión movió un nombre';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from private.ranking_check('amigo.revisar');
    raise exception 'FALLO: alguien con sesión revisó los pomodoros de otro';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  move_name, who_has_name y ranking_check solo los usa el dueño';
end $$;
reset role;

-- ===================== (v4.5) El reloj en vivo en todos tus aparatos =====================
insert into auth.users (id, is_anonymous) values
  ('d5000000-0000-0000-0000-000000000001', false),
  ('d5000000-0000-0000-0000-000000000002', false),
  ('d5000000-0000-0000-0000-000000000003', true);
set role authenticated;
set request.jwt.claim.sub = 'd5000000-0000-0000-0000-000000000001';
do $$
declare r record; t0 timestamptz := now();
begin
  select * into r from public.get_timer();
  assert r.version = 0 and r.state is null, 'FALLO: una cuenta nueva no debería tener reloj';
  assert r.progress_version = 0, 'FALLO: una cuenta sin progreso debería decir versión 0';
  perform public.save_progress('{"progress":{"xp":1}}'::jsonb, 0);
  assert (select g.progress_version from public.get_timer() g) = 1, 'FALLO: get_timer no dice la versión del progreso';
  assert abs(extract(epoch from (r.server_now - clock_timestamp()))) < 5, 'FALLO: get_timer no devuelve la hora del servidor';
  select * into r from public.set_timer('{"mode":"study","status":"running","durationSec":1500,"block":"blk-0000-aaaa"}', t0 - interval '10 minutes', 'pc-1234');
  assert r.accepted and r.version = 1 and r.device = 'pc-1234', 'FALLO: no se guardó la primera acción';
  -- El celular pausa después: gana
  select * into r from public.set_timer('{"mode":"study","status":"paused","durationSec":1500,"block":"blk-0000-aaaa"}', t0 - interval '5 minutes', 'cel-5678');
  assert r.accepted and r.version = 2 and r.state->>'status' = 'paused', 'FALLO: la acción más nueva no ganó';
  -- Una acción vieja (de un aparato que estaba sin internet) no pisa la nueva: devuelve lo más nuevo
  select * into r from public.set_timer('{"mode":"break","status":"idle","durationSec":300}', t0 - interval '7 minutes', 'pc-1234');
  assert not r.accepted and r.version = 2 and r.state->>'status' = 'paused', 'FALLO: una acción vieja pisó a una nueva';
  -- El mismo aparato puede reenviar su acción (con el número del ranking, que llega un momento después)
  select * into r from public.set_timer('{"mode":"study","status":"paused","durationSec":1500,"block":"blk-0000-aaaa","rank":"x"}', t0 - interval '5 minutes', 'cel-5678');
  assert r.accepted and r.version = 3 and r.state->>'rank' = 'x', 'FALLO: el mismo aparato no pudo completar su acción';
  select * into r from public.set_timer('{"mode":"study","status":"running","durationSec":1500}', t0 - interval '5 minutes', 'otro-9999');
  assert not r.accepted, 'FALLO: otro aparato con la misma hora ganó';
  -- Una hora en el futuro se ajusta a la del servidor (nadie puede "congelar" el reloj de los demás)
  select * into r from public.set_timer('{"mode":"study","status":"idle","durationSec":1500}', t0 + interval '3 hours', 'pc-1234');
  assert r.accepted and r.action_at <= clock_timestamp(), 'FALLO: aceptó una hora en el futuro';
  raise notice 'OK  reloj en vivo: gana la última acción, una vieja no pisa la nueva y el futuro se ajusta';
end $$;

do $$
declare bad jsonb;
begin
  foreach bad in array array['[1]'::jsonb, '{"mode":"dormir","status":"idle","durationSec":1500}',
      '{"mode":"study","status":"idle","durationSec":5}', '{"mode":"study","status":"idle","durationSec":"1500"}',
      '{"mode":"study","status":"idle","durationSec":1500,"block":"<script>"}',
      jsonb_build_object('mode', 'study', 'status', 'idle', 'durationSec', 1500, 'x', repeat('a', 3000))] loop
    begin
      perform public.set_timer(bad, now(), 'pc-1234');
      raise exception 'FALLO: aceptó un estado raro: %', left(bad::text, 60);
    exception when invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.set_timer('{"mode":"study","status":"idle","durationSec":1500}', now(), 'a b');
    raise exception 'FALLO: aceptó un aparato con un nombre raro';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK  reloj en vivo: rechaza estados raros, enormes o de un aparato inválido';
end $$;

reset role;
update private.timers set window_start = now(), window_count = 0 where user_id = 'd5000000-0000-0000-0000-000000000001';
set role authenticated;
do $$
declare i int; n int := 0;
begin
  for i in 1..40 loop
    begin
      perform public.set_timer('{"mode":"study","status":"idle","durationSec":1500}', now(), 'pc-1234');
      n := n + 1;
    exception when program_limit_exceeded then exit;
    end;
  end loop;
  assert n = 30, 'FALLO: el límite debería ser 30 cambios por minuto y fue ' || n;
  raise notice 'OK  reloj en vivo: máximo 30 cambios por minuto por persona';
end $$;

do $$
begin
  assert public.claim_block('blk-0000-aaaa', 'pc-1234'), 'FALLO: el primer aparato no pudo guardar el pomodoro';
  assert not public.claim_block('blk-0000-aaaa', 'cel-5678'), 'FALLO: el mismo pomodoro se guardó dos veces';
  assert public.claim_block('blk-0000-aaaa', 'pc-1234'), 'FALLO: el mismo aparato, al reintentar, perdió su pomodoro';
  assert not public.claim_block('blk-0000-aaaa'), 'FALLO: sin decir el aparato, un pomodoro ya guardado volvió a guardarse';
  assert public.claim_block('blk-0000-bbbb', 'cel-5678'), 'FALLO: otro pomodoro no se pudo guardar';
  begin
    perform public.claim_block('x', 'pc-1234');
    raise exception 'FALLO: aceptó un pomodoro con un número raro';
  exception when invalid_parameter_value then null;
  end;
  assert public.export_my_data()->'timer'->>'device' = 'pc-1234', 'FALLO: la copia de tus datos no trae el reloj';
  begin
    perform 1 from private.timers;
    raise exception 'FALLO: alguien con sesión leyó la tabla del reloj';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  claim_block: cada pomodoro se guarda una sola vez (el mismo aparato puede reintentar)';
end $$;

-- Cada persona tiene su propio reloj y sus propios pomodoros guardados
set request.jwt.claim.sub = 'd5000000-0000-0000-0000-000000000002';
do $$
begin
  assert public.claim_block('blk-0000-aaaa', 'pc-1234'), 'FALLO: los pomodoros de otra persona chocaron con los tuyos';
  assert (select r.version from public.get_timer() r) = 0, 'FALLO: se ve el reloj de otra persona';
  raise notice 'OK  el reloj y los pomodoros guardados son de cada persona';
end $$;

-- Solo cuentas con correo (las anónimas del ranking no), y sin sesión nada
set request.jwt.claim.sub = 'd5000000-0000-0000-0000-000000000003';
do $$
begin
  begin
    perform public.get_timer();
    raise exception 'FALLO: una cuenta anónima usó el reloj en vivo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_block('blk-0000-cccc', 'pc-1234');
    raise exception 'FALLO: una cuenta anónima guardó un pomodoro compartido';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  el reloj en vivo es solo para cuentas con correo';
end $$;
set role anon;
set request.jwt.claim.sub = '';
do $$
begin
  begin
    perform public.set_timer('{"mode":"study","status":"idle","durationSec":1500}', now(), 'pc-1234');
    raise exception 'FALLO: sin sesión se cambió un reloj';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  sin sesión no hay reloj en vivo';
end $$;

-- La limpieza borra los pomodoros anotados de hace más de 3 días, y eliminar la cuenta borra todo
reset role;
insert into private.timer_claims (user_id, block, device, claimed_at)
values ('d5000000-0000-0000-0000-000000000002', 'blk-viejo-0001', 'pc-1234', now() - interval '4 days');
do $$ begin perform private.cleanup(90); end $$;
do $$
begin
  assert not exists (select 1 from private.timer_claims where block = 'blk-viejo-0001'), 'FALLO: la limpieza no borró un pomodoro anotado viejo';
  assert exists (select 1 from private.timer_claims where user_id = 'd5000000-0000-0000-0000-000000000002'), 'FALLO: la limpieza borró uno reciente';
  raise notice 'OK  limpieza: los pomodoros anotados se guardan solo 3 días';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'd5000000-0000-0000-0000-000000000001';
do $$ begin perform public.delete_my_cloud_account(); end $$;
reset role;
do $$
begin
  assert not exists (select 1 from private.timers where user_id = 'd5000000-0000-0000-0000-000000000001'), 'FALLO: quedó el reloj de una cuenta eliminada';
  assert not exists (select 1 from private.timer_claims where user_id = 'd5000000-0000-0000-0000-000000000001'), 'FALLO: quedaron sus pomodoros anotados';
  raise notice 'OK  eliminar la cuenta en línea borra también el reloj en vivo';
end $$;
-- ===================== v4.5.1 =====================
-- Nombres: la MISMA lista de prueba que la app (tests/_nombres.json, la lee run_local.sh)
reset role;
\set nombres `cat :nombres_file`
create temp table nombres_prueba as select :'nombres'::jsonb as d;
do $$
declare
  d jsonb := (select x.d from nombres_prueba x);
  n text;
begin
  for n in select jsonb_array_elements_text(d->'permitidos') loop
    if private.name_blocked(n) then raise exception 'FALLO: el servidor bloquea el nombre inocente "%"', n; end if;
    perform private.check_username(n);
  end loop;
  for n in select jsonb_array_elements_text(d->'bloqueados') loop
    if not private.name_blocked(n) then raise exception 'FALLO: el servidor deja pasar "%"', n; end if;
  end loop;
  assert private.name_blocked('PoossyDestroyer') and private.name_blocked('Jeffery_Epstein'), 'FALLO: pasan los nombres de la prueba cerrada';
  raise notice 'OK  nombres (v4.5.1): el servidor decide igual que la app con la lista de prueba (% nombres)',
    jsonb_array_length(d->'permitidos') + jsonb_array_length(d->'bloqueados');
end $$;

-- Los nombres YA guardados que el filtro nuevo no permite: review_names() los muestra; al volver a correr
-- el schema se esconden solos y, al elegir un nombre permitido, la persona vuelve a aparecer.
insert into auth.users (id, email, is_anonymous) values
  ('e4510000-0000-0000-0000-000000000001', 'malo@example.com', false),
  ('e4510000-0000-0000-0000-000000000002', 'bueno@example.com', false);
insert into private.profiles (user_id, username) values
  ('e4510000-0000-0000-0000-000000000001', 'Jeffery_Epstein'),
  ('e4510000-0000-0000-0000-000000000002', 'Pingu_Lector');
update private.profiles set hidden = true, auto_hidden = true where not hidden and private.name_blocked(username);
do $$
begin
  assert exists (select 1 from private.review_names() r where r.username = 'Jeffery_Epstein' and r.oculto_por_filtro), 'FALLO: review_names no muestra un nombre prohibido ya guardado';
  assert not exists (select 1 from private.review_names() r where r.username = 'Pingu_Lector'), 'FALLO: review_names muestra un nombre inocente';
  assert not exists (select 1 from public.get_leaderboard('week', 50) g where g.username = 'Jeffery_Epstein'), 'FALLO: el nombre prohibido sigue en el ranking';
  raise notice 'OK  review_names: los nombres guardados que el filtro nuevo no permite se ven y se esconden';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'e4510000-0000-0000-0000-000000000001';
do $$
begin
  begin
    perform public.set_profile('Jeffery_Epstein');
    raise exception 'FALLO: el servidor aceptó otra vez un nombre prohibido';
  exception when invalid_parameter_value then null;
  end;
  perform public.set_profile('Pingu_Nuevo');
  raise notice 'OK  con un nombre permitido, el perfil se actualiza';
end $$;
reset role;
do $$
begin
  assert (select not hidden and not auto_hidden from private.profiles where user_id = 'e4510000-0000-0000-0000-000000000001'), 'FALLO: al cambiar el nombre no volvió a aparecer';
  -- (v4.8.2, opción a del autor) Lo que esconde el dueño (o los reportes) TAMBIÉN vuelve con un nombre nuevo
  update private.profiles set hidden = true, auto_hidden = false where user_id = 'e4510000-0000-0000-0000-000000000002';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'e4510000-0000-0000-0000-000000000002';
do $$ begin perform public.set_profile('Pingu_Lector2'); end $$;
reset role;
do $$
begin
  assert (select not hidden from private.profiles where user_id = 'e4510000-0000-0000-0000-000000000002'), 'FALLO: con un nombre nuevo, lo escondido por moderación debía volver (opción a)';
  raise notice 'OK  al elegir un nombre permitido vuelve a aparecer (v4.8.2: también lo escondido por moderación)';
end $$;

-- account_status: lo que el servidor sabe de TU cuenta (progreso, nombre y minutos del ranking)
insert into auth.users (id, email, is_anonymous) values
  ('e4510000-0000-0000-0000-000000000003', 'compu@example.com', false),
  ('e4510000-0000-0000-0000-000000000004', 'cel@example.com', false);
insert into private.profiles (user_id, username) values ('e4510000-0000-0000-0000-000000000003', 'Sebas_PC');
do $$ begin perform pg_temp.studied('e4510000-0000-0000-0000-000000000003', 50); end $$;
set role authenticated;
set request.jwt.claim.sub = 'e4510000-0000-0000-0000-000000000003';
do $$
declare r record;
begin
  select * into r from public.account_status();
  assert not r.has_progress and r.board_name = 'Sebas_PC' and r.board_minutes = 50,
    format('FALLO: account_status dijo %s', row_to_json(r));
  perform public.save_progress('{"profile":{"nick":"Sebas_PC"}}'::jsonb, 0);
  select * into r from public.account_status();
  assert r.has_progress, 'FALLO: account_status no ve el progreso guardado';
  raise notice 'OK  account_status: progreso, nombre y minutos de tu cuenta';
end $$;
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$
begin
  begin
    perform public.account_status();
    raise exception 'FALLO: sin sesión se pudo preguntar por una cuenta';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  account_status necesita sesión (nadie averigua cuentas ajenas)';
end $$;

-- account_check (solo el dueño, en el SQL Editor): cómo está la cuenta de un correo
reset role;
do $$
declare txt text;
begin
  select string_agg(que || ': ' || valor, ' | ') into txt from private.account_check('compu@example.com');
  assert txt like '%Progreso guardado: Sí%' and txt like '%Sebas_PC%', 'FALLO: account_check no describe la cuenta: ' || txt;
  select string_agg(que || ': ' || valor, ' | ') into txt from private.account_check('cel@example.com');
  assert txt like '%Progreso guardado: NO%', 'FALLO: account_check no dice que no hay progreso: ' || txt;
  select string_agg(valor, ' ') into txt from private.account_check('nadie@example.com');
  assert txt like 'NO existe%', 'FALLO: account_check con un correo sin cuenta: ' || txt;
  raise notice 'OK  account_check: describe una cuenta en palabras simples';
end $$;
set role authenticated;
do $$
begin
  begin
    perform private.account_check('compu@example.com');
    raise exception 'FALLO: alguien con sesión usó account_check';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  account_check es solo para el dueño';
end $$;

-- move_name (unir a mano un caso roto): el perfil viejo (con sus minutos y su XP) pasa a la cuenta
-- con correo, que se queda con ESE nombre y la XP más alta
reset role;
insert into auth.users (id, is_anonymous) values ('e4510000-0000-0000-0000-000000000005', true);
insert into private.profiles (user_id, username, xp) values ('e4510000-0000-0000-0000-000000000005', 'Sebas_Viejo', 900);
insert into private.profiles (user_id, username, xp) values ('e4510000-0000-0000-0000-000000000004', 'Sebas_Cel', 20);
do $$ begin perform pg_temp.studied('e4510000-0000-0000-0000-000000000005', 120); end $$;
do $$ begin perform pg_temp.studied('e4510000-0000-0000-0000-000000000004', 25); end $$;
do $$
declare
  msg text := private.move_name('Sebas_Viejo', 'cel@example.com');
  p private.profiles%rowtype;
begin
  select * into p from private.profiles where user_id = 'e4510000-0000-0000-0000-000000000004';
  assert p.username = 'Sebas_Viejo' and p.xp = 900, format('FALLO: move_name dejó %s', row_to_json(p));
  assert (select sum(credited_sec) / 60 from private.study_sessions where user_id = 'e4510000-0000-0000-0000-000000000004') = 145, 'FALLO: no se sumaron los minutos';
  assert not exists (select 1 from auth.users where id = 'e4510000-0000-0000-0000-000000000005'), 'FALLO: la sesión anónima vieja no se borró';
  raise notice 'OK  move_name: une el perfil viejo con la cuenta con correo (%)', msg;
end $$;

-- Realtime: set_timer y save_progress AVISAN al canal privado de la cuenta (sin datos personales)
delete from realtime.messages;
set role authenticated;
set request.jwt.claim.sub = 'e4510000-0000-0000-0000-000000000004';
do $$
declare r record;
begin
  select * into r from public.set_timer('{"mode":"study","status":"running","durationSec":1500}', now(), 'tok-aaaa1111');
  assert r.accepted, 'FALLO: set_timer no aceptó';
  perform public.set_timer('{"mode":"study","status":"paused","durationSec":1500}', now() - interval '1 hour', 'tok-bbbb2222');
  perform public.save_progress('{"profile":{"nick":"Sebas_Viejo"}}'::jsonb, 0);
end $$;
reset role;
do $$
declare
  t jsonb := (select m.payload from realtime.messages m where m.payload->>'k' = 't' order by m.id limit 1);
begin
  assert (select count(*) from realtime.messages m where m.payload->>'k' = 't') = 1, 'FALLO: un cambio viejo (que no ganó) también avisó';
  assert (select bool_and(m.topic = 'frostpom:e4510000-0000-0000-0000-000000000004' and m.private and m.extension = 'broadcast') from realtime.messages m), 'FALLO: el aviso no fue al canal privado de la cuenta';
  assert t->>'d' = 'tok-aaaa1111' and (t->>'v')::int = 1, format('FALLO: el aviso del reloj dice %s', t);
  assert exists (select 1 from realtime.messages m where m.payload = '{"k":"p","v":1}'::jsonb), 'FALLO: guardar el progreso no avisó';
  assert not exists (select 1 from realtime.messages m where m.payload::text ~ '@|nick|Sebas'), 'FALLO: el aviso lleva datos personales';
  raise notice 'OK  Realtime: cada cambio del reloj o del progreso avisa al canal privado de la cuenta';
end $$;
-- Solo TÚ escuchas tu canal (la política de realtime.messages)
set role authenticated;
set request.jwt.claim.sub = 'e4510000-0000-0000-0000-000000000004';
do $$ begin perform set_config('realtime.topic', 'frostpom:e4510000-0000-0000-0000-000000000004', false); end $$;
do $$ begin assert (select count(*) from realtime.messages) = 2, 'FALLO: la cuenta no puede escuchar su propio canal'; end $$;
do $$ begin perform set_config('realtime.topic', 'frostpom:e4510000-0000-0000-0000-000000000003', false); end $$;
do $$
begin
  assert (select count(*) from realtime.messages) = 0, 'FALLO: una cuenta escuchó el canal de otra';
  begin
    insert into realtime.messages (topic, extension, payload) values ('frostpom:e4510000-0000-0000-0000-000000000003', 'broadcast', '{}');
    raise exception 'FALLO: alguien con sesión envió un aviso falso';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  Realtime: cada cuenta escucha solo su canal y nadie puede enviar avisos falsos';
end $$;
reset role;
-- Sin Realtime (proyecto sin el esquema realtime) guardar sigue funcionando
alter function realtime.send(jsonb, text, text, boolean) rename to send_apagado;
set role authenticated;
do $$
declare r record;
begin
  select * into r from public.set_timer('{"mode":"study","status":"idle","durationSec":1500}', now(), 'tok-cccc3333');
  assert r.accepted, 'FALLO: sin Realtime, set_timer dejó de funcionar';
  raise notice 'OK  sin Realtime todo sigue funcionando (los aparatos preguntan cada 10 s)';
end $$;
reset role;
alter function realtime.send_apagado(jsonb, text, text, boolean) rename to send;

-- ===================== (v4.7.0) Premium pagado: entitlements =====================
-- Pau tiene cuenta con correo y se suscribe; Quique es anónimo (solo ranking).
reset role;
insert into auth.users (id, email, is_anonymous) values
  ('b4700000-0000-0000-0000-000000000001', 'pau@ejemplo.com', false),
  ('b4700000-0000-0000-0000-000000000002', null, true);
delete from realtime.messages;

-- Desde la app nadie puede escribir su Premium (ni con sesión ni sin ella)
set role authenticated;
set request.jwt.claim.sub = 'b4700000-0000-0000-0000-000000000001';
do $$
begin
  begin
    perform public.billing_apply('b4700000-0000-0000-0000-000000000001', '{"premium":true,"status":"active"}');
    raise exception 'FALLO: una cuenta con sesión se dio Premium a sí misma';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.billing_sync_gate('b4700000-0000-0000-0000-000000000001');
    raise exception 'FALLO: una cuenta con sesión usó billing_sync_gate';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from private.entitlements;
    raise exception 'FALLO: una cuenta con sesión leyó la tabla de Premium';
  exception when insufficient_privilege then null;
  end;
  assert not exists (select 1 from public.get_entitlements()), 'FALLO: sin suscripción, get_entitlements devolvió algo';
  raise notice 'OK  Premium: nadie se lo da desde la app; sin suscripción no hay nada';
end $$;
-- Una cuenta anónima (la del ranking) no tiene Premium pagado
set request.jwt.claim.sub = 'b4700000-0000-0000-0000-000000000002';
do $$
begin
  begin
    perform public.get_entitlements();
    raise exception 'FALLO: una cuenta anónima preguntó por Premium';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set role anon;
do $$
begin
  begin
    perform public.get_entitlements();
    raise exception 'FALLO: sin sesión se pudo preguntar por Premium';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  Premium: sin sesión o con cuenta anónima no se puede preguntar';
end $$;
reset role;

-- Las Edge Functions (service_role) guardan lo que dice RevenueCat
set role service_role;
do $$
declare ok boolean;
begin
  ok := public.billing_apply('b4700000-0000-0000-0000-000000000001',
    jsonb_build_object('premium', true, 'status', 'trial', 'store', 'play_store', 'product', 'frostpom_premium:anual',
                       'period_type', 'trial', 'expires_at', now() + interval '7 days', 'will_renew', true, 'sandbox', true),
    '{"id":"evt-1","type":"INITIAL_PURCHASE","environment":"SANDBOX"}');
  assert ok, 'FALLO: no se guardó la suscripción de Pau';
  -- El mismo aviso repetido (RevenueCat reintenta) no se anota dos veces
  ok := public.billing_apply('b4700000-0000-0000-0000-000000000001',
    jsonb_build_object('premium', true, 'status', 'trial', 'expires_at', now() + interval '7 days', 'will_renew', true, 'sandbox', true,
                       'store', 'play_store', 'product', 'frostpom_premium:anual', 'period_type', 'trial'),
    '{"id":"evt-1","type":"INITIAL_PURCHASE","environment":"SANDBOX"}');
  assert not public.billing_apply('b4700000-0000-0000-0000-000000000002', '{"premium":true,"status":"active"}'), 'FALLO: se dio Premium a una cuenta anónima';
  assert not public.billing_apply('$RCAnonymousID:abc123', '{"premium":true,"status":"active"}', '{"id":"evt-2","type":"TEST"}'), 'FALLO: aceptó un id que no es de FrostPom';
  assert not public.billing_apply('00000000-0000-0000-0000-00000000dead', '{"premium":true,"status":"active"}'), 'FALLO: aceptó una cuenta que no existe';
  begin
    perform public.billing_apply('b4700000-0000-0000-0000-000000000001', '{"premium":true,"status":"gratis-para-siempre"}');
    raise exception 'FALLO: aceptó un estado inventado';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK  Premium: las Edge Functions guardan la suscripción (y solo de cuentas con correo)';
end $$;
reset role;
do $$
begin
  assert (select count(*) from private.billing_events) = 2, 'FALLO: los avisos no se anotaron una sola vez cada uno';
  assert exists (select 1 from realtime.messages m where m.topic = 'frostpom:b4700000-0000-0000-0000-000000000001' and m.payload = '{"k":"e"}'::jsonb),
    'FALLO: los otros aparatos de Pau no se enteraron';
  raise notice 'OK  Premium: cada aviso se anota una vez y avisa a los otros aparatos';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'b4700000-0000-0000-0000-000000000001';
do $$
declare r record;
begin
  select * into r from public.get_entitlements();
  assert r.premium and r.status = 'trial' and r.will_renew and r.sandbox and r.product = 'frostpom_premium:anual',
    format('FALLO: Pau debería estar en la prueba gratis: %s', row_to_json(r));
  raise notice 'OK  Premium: la app lee "prueba gratis" del servidor';
end $$;
reset role;
-- Si la fecha pasó y no llegó el aviso, el servidor ya no dice Premium
update private.entitlements set expires_at = now() - interval '1 minute' where user_id = 'b4700000-0000-0000-0000-000000000001';
set role authenticated;
do $$
declare r record;
begin
  select * into r from public.get_entitlements();
  assert not r.premium and r.status = 'expired', format('FALLO: con la fecha vencida sigue siendo Premium: %s', row_to_json(r));
  raise notice 'OK  Premium: con la fecha vencida, el servidor ya no dice Premium';
end $$;
reset role;

-- Límite de uso de premium-sync: una vez cada 10 s por cuenta
set role service_role;
do $$
begin
  assert public.billing_sync_gate('b4700000-0000-0000-0000-000000000001'), 'FALLO: la primera revisión no se permitió';
  assert not public.billing_sync_gate('b4700000-0000-0000-0000-000000000001'), 'FALLO: se permitieron dos revisiones seguidas';
  assert not public.billing_sync_gate('b4700000-0000-0000-0000-000000000002'), 'FALLO: una cuenta anónima pidió revisar';
end $$;
reset role;
update private.entitlements set synced_at = now() - interval '11 seconds' where user_id = 'b4700000-0000-0000-0000-000000000001';
set role service_role;
do $$
begin
  assert public.billing_sync_gate('b4700000-0000-0000-0000-000000000001'), 'FALLO: pasados 10 s no se permitió revisar';
  raise notice 'OK  Premium: revisar la suscripción tiene límite (una vez cada 10 s)';
end $$;
reset role;

-- Descargar y borrar los datos incluye Premium
set role authenticated;
set request.jwt.claim.sub = 'b4700000-0000-0000-0000-000000000001';
do $$
declare d jsonb;
begin
  d := public.export_my_data();
  assert d->'premium'->>'status' = 'expired' or d->'premium'->>'status' = 'trial', format('FALLO: la descarga no trae Premium: %s', d->'premium');
  assert not (d->'premium' ? 'user_id') and not (d->'premium' ? 'synced_at'), 'FALLO: la descarga trae campos internos';
  perform public.delete_my_cloud_account();
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from private.entitlements where user_id = 'b4700000-0000-0000-0000-000000000001'), 'FALLO: Premium quedó después de borrar la cuenta';
  assert not exists (select 1 from private.billing_events where app_user_id = 'b4700000-0000-0000-0000-000000000001'), 'FALLO: los avisos quedaron después de borrar la cuenta';
  raise notice 'OK  Premium: descargar tus datos lo incluye y borrar la cuenta lo borra';
end $$;

-- (v4.8.1) Palabras prohibidas que agrega el dueño de la app
do $$
declare uid uuid; n int;
begin
  select user_id into uid from private.profiles where not hidden and username !~* 'pingu' limit 1;
  assert private.check_username('Pinguzote') = 'Pinguzote', 'FALLO: Pinguzote debía valer antes de prohibir';
  n := private.block_word('PINGÜ');
  assert exists (select 1 from private.extra_blocked_names where word = 'pingu'), 'FALLO: la palabra no se guardó en forma plana';
  begin
    perform private.check_username('Pinguzote');
    assert false, 'FALLO: un nombre con la palabra prohibida pasó';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform private.check_username('p1ngu_99');
    assert false, 'FALLO: p1ngu (con 1) pasó';
  exception when sqlstate '22023' then null;
  end;
  assert private.unblock_word('pingu') = 1, 'FALLO: no se quitó la palabra';
  assert private.check_username('Pinguzote') = 'Pinguzote', 'FALLO: tras quitarla, el nombre debía valer otra vez';
  raise notice 'OK  Nombres: block_word prohíbe una palabra nueva (también con 1 por i) y unblock_word la quita';
end $$;
do $$
declare n int;
begin
  insert into auth.users (id, is_anonymous) values ('b4810000-0000-0000-0000-000000000001', true) on conflict do nothing;
  insert into private.profiles (user_id, username) values ('b4810000-0000-0000-0000-000000000001', 'Tontolin.7');
  n := private.block_word('tontolin');
  assert n >= 1, 'FALLO: no escondió el nombre ya guardado';
  assert (select hidden and auto_hidden from private.profiles where user_id = 'b4810000-0000-0000-0000-000000000001'), 'FALLO: el nombre guardado no quedó oculto por filtro';
  perform private.unblock_word('tontolin');
  delete from private.profiles where user_id = 'b4810000-0000-0000-0000-000000000001';
  raise notice 'OK  Nombres: al prohibir una palabra, los nombres ya guardados con ella se esconden solos';
end $$;

-- (v4.8.2) El estado de tu nombre y la opción a del autor: con un nombre NUEVO vuelves a aparecer
reset role;
insert into auth.users (id, is_anonymous) values
  ('b4820000-0000-0000-0000-000000000001', false), ('b4820000-0000-0000-0000-000000000002', false),
  ('b4820000-0000-0000-0000-000000000003', false);
set role authenticated;
set request.jwt.claim.sub = 'b4820000-0000-0000-0000-000000000001';
do $$
declare r record;
begin
  select * into r from public.my_board_status();
  assert r.status = 'none', format('FALLO: sin perfil debía decir none: %s', r.status);
  perform public.set_profile('lucho.escondido');
  select * into r from public.my_board_status();
  assert r.status = 'ok' and r.username = 'lucho.escondido', format('FALLO: debía decir ok: %s', r.status);
  perform public.set_board_visibility(false);
  assert (select status from public.my_board_status()) = 'optout', 'FALLO: debía decir optout';
  perform public.set_board_visibility(true);
end $$;
reset role;
insert into private.reports (reporter_id, target_id, reason) values
  ('b4820000-0000-0000-0000-000000000002', 'b4820000-0000-0000-0000-000000000001', 'ofensivo'),
  ('b4820000-0000-0000-0000-000000000003', 'b4820000-0000-0000-0000-000000000001', 'otro');
select private.hide_name('lucho.escondido');
set role authenticated;
set request.jwt.claim.sub = 'b4820000-0000-0000-0000-000000000001';
do $$
begin
  assert (select status from public.my_board_status()) = 'hidden', 'FALLO: escondido por moderación debía decir hidden';
  perform public.set_profile('lucho.escondido', 'CO');   -- el MISMO nombre: sigue escondido
  assert (select status from public.my_board_status()) = 'hidden', 'FALLO: con el mismo nombre no debía volver a aparecer';
  perform public.set_profile('lucho.nuevo');             -- un nombre NUEVO: vuelve (opción a)
  assert (select status from public.my_board_status()) = 'ok', 'FALLO: con un nombre nuevo debía volver a aparecer';
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from private.reports where target_id = 'b4820000-0000-0000-0000-000000000001'), 'FALLO: quedaron los reportes del nombre viejo';
  raise notice 'OK  Nombres: my_board_status dice none/ok/optout/hidden y un nombre NUEVO vuelve a aparecer sin los reportes viejos';
end $$;
-- Una palabra prohibida después: 'blocked' (y la app pide otro nombre)
do $$ begin perform private.block_word('luchonuevo'); end $$;
set role authenticated;
set request.jwt.claim.sub = 'b4820000-0000-0000-0000-000000000001';
do $$
begin
  assert (select status from public.my_board_status()) = 'blocked', 'FALLO: con una palabra prohibida debía decir blocked';
  perform public.set_profile('lucho.bueno');
  assert (select status from public.my_board_status()) = 'ok', 'FALLO: con otro nombre debía volver';
end $$;
reset role;
do $$ begin perform private.unblock_word('luchonuevo'); raise notice 'OK  Nombres: una palabra prohibida después dice blocked y con otro nombre vuelve'; end $$;
set role anon;
set request.jwt.claim.sub = '';
do $$
begin
  begin
    perform public.my_board_status();
    raise exception 'FALLO: un visitante sin sesión pudo preguntar';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK  Nombres: sin sesión no se puede preguntar el estado';
end $$;
reset role;

-- ===================== (v4.9.1) Tope de gemas al guardar el progreso =====================
insert into auth.users (id, is_anonymous) values ('e4910000-0000-4000-8000-000000000001', false);
create function pg_temp.gems() returns numeric language sql as $$
  select (data #>> '{progress,gems}')::numeric from private.saves where user_id = 'e4910000-0000-4000-8000-000000000001' $$;
set role authenticated;
set request.jwt.claim.sub = 'e4910000-0000-4000-8000-000000000001';
do $$ begin perform public.save_progress('{"progress":{"gems":999999}}', 0); end $$;   -- 1ª vez: máximo 5000
reset role;
do $$ begin
  assert pg_temp.gems() = 5000, 'FALLO: la primera vez aceptó más de 5000 gemas';
  raise notice 'OK  Gemas: la primera vez que una cuenta guarda, máximo 5000';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'e4910000-0000-4000-8000-000000000001';
do $$ begin perform public.save_progress('{"progress":{"gems":5100}}', 1); end $$;     -- sin presupuesto: no sube
do $$ begin perform public.save_progress('{"progress":{"gems":4000}}', 2); end $$;     -- gastar: siempre se puede
reset role;
do $$ begin
  assert pg_temp.gems() = 4000, 'FALLO: no respetó el presupuesto o recortó un gasto';
  raise notice 'OK  Gemas: sin presupuesto no suben; gastarlas nunca se recorta';
end $$;
-- Compra verificada por RevenueCat: esas gemas sí pasan, aunque no quede presupuesto
insert into private.entitlements (user_id, purchased_gems) values ('e4910000-0000-4000-8000-000000000001', 1500);
set role authenticated;
set request.jwt.claim.sub = 'e4910000-0000-4000-8000-000000000001';
do $$ begin perform public.save_progress('{"progress":{"gems":5500}}', 3); end $$;
do $$ begin perform public.save_progress('{"progress":{"gems":7000}}', 4); end $$;     -- la misma compra no vale dos veces
reset role;
do $$ begin
  assert pg_temp.gems() = 5500, 'FALLO: recortó gemas compradas o dejó usar la misma compra dos veces';
  raise notice 'OK  Gemas: las compradas pasan completas, una sola vez';
end $$;
-- El presupuesto se llena con el tiempo: 150 por día (2 días = 300)
update private.saves set gem_budget = 0, gem_budget_at = now() - interval '2 days'
 where user_id = 'e4910000-0000-4000-8000-000000000001';
set role authenticated;
set request.jwt.claim.sub = 'e4910000-0000-4000-8000-000000000001';
do $$ begin perform public.save_progress('{"progress":{"gems":9000}}', 5); end $$;
do $$ begin perform public.save_progress('{"progress":{"xp":1}}', 6); end $$;           -- sin gemas: guarda igual
reset role;
do $$ begin
  assert (select data #>> '{progress,gems}' from private.saves where user_id = 'e4910000-0000-4000-8000-000000000001') is null,
    'FALLO: inventó gemas en un progreso que no las trae';
  assert (select version from private.saves where user_id = 'e4910000-0000-4000-8000-000000000001') = 7, 'FALLO: no guardó';
  raise notice 'OK  Gemas: un progreso sin gemas se guarda igual';
end $$;
update private.saves set data = '{"progress":{"gems":5500}}', gem_budget = 0, gem_budget_at = now() - interval '2 days'
 where user_id = 'e4910000-0000-4000-8000-000000000001';
set role authenticated;
set request.jwt.claim.sub = 'e4910000-0000-4000-8000-000000000001';
do $$ begin perform public.save_progress('{"progress":{"gems":9000}}', 7); end $$;
reset role;
do $$ begin
  assert pg_temp.gems() = 5800, 'FALLO: en 2 días el presupuesto debía dar 300 gemas';
  raise notice 'OK  Gemas: el presupuesto se llena con el tiempo (150 por día)';
end $$;
-- billing_apply guarda las gemas compradas y nunca las baja
set role service_role;
do $$ begin
  perform public.billing_apply('e4910000-0000-4000-8000-000000000001', '{"status":"none","gems_purchased":60}'::jsonb);
end $$;
reset role;
do $$ begin
  assert (select purchased_gems from private.entitlements where user_id = 'e4910000-0000-4000-8000-000000000001') = 1500,
    'FALLO: billing_apply bajó las gemas compradas';
  raise notice 'OK  Gemas: las compradas que guarda billing_apply solo suben';
end $$;
-- (v6.0.0, auditoría X12) El reembolso de un paquete: se descuenta una sola vez y nunca queda en negativo
do $$
declare
  u uuid := 'e4910000-0000-4000-8000-000000000001';
  v int;
begin
  update private.saves set data = '{"progress":{"gems":500,"xp":7}}' where user_id = u;
  select version into v from private.saves where user_id = u;
  -- Compra: 1500 + 60. Nada se descuenta
  perform public.billing_apply(u::text, '{"status":"none","gems_purchased":1560}', '{"id":"x12-a","type":"NON_RENEWING_PURCHASE"}');
  assert (select purchased_gems from private.entitlements where user_id = u) = 1560 and pg_temp.gems() = 500, 'FALLO: la compra';
  -- Reembolso del de 60 (RevenueCat ya no lo cuenta), dos veces el mismo aviso con distinto id
  perform public.billing_apply(u::text, '{"status":"none","gems_purchased":1500}', '{"id":"x12-b","type":"CANCELLATION","refund":{"tx":"GPA.1","product":"gemas_60","gems":60}}');
  perform public.billing_apply(u::text, '{"status":"none","gems_purchased":1500}', '{"id":"x12-c","type":"CANCELLATION","refund":{"tx":"GPA.1","product":"gemas_60","gems":60}}');
  assert pg_temp.gems() = 440, 'FALLO: el reembolso debía descontar 60 gemas una sola vez';
  assert (select data #>> '{progress,xp}' from private.saves where user_id = u) = '7', 'FALLO: tocó algo más que las gemas';
  assert (select version from private.saves where user_id = u) = v + 1, 'FALLO: los demás aparatos no se enterarían';
  raise notice 'OK  Reembolso: descuenta las gemas del paquete una sola vez, aunque el aviso se repita';
  -- La siguiente compra se nota aunque RevenueCat haya bajado su cuenta
  perform public.billing_apply(u::text, '{"status":"none","gems_purchased":1560}', null);
  assert (select purchased_gems from private.entitlements where user_id = u) = 1620, 'FALLO: la compra después del reembolso no cuenta';
  -- Una respuesta incompleta (0) y después la buena: nada se cuenta dos veces
  perform public.billing_apply(u::text, '{"status":"none","gems_purchased":0}', null);
  perform public.billing_apply(u::text, '{"status":"none","gems_purchased":1560}', null);
  assert (select purchased_gems from private.entitlements where user_id = u) = 1620, 'FALLO: contó dos veces las mismas compras';
  raise notice 'OK  Reembolso: las compras de después cuentan, y ninguna cuenta dos veces';
  -- Ya se las gastó: queda en cero, no en negativo
  perform public.billing_apply(u::text, '{"status":"none","gems_purchased":60}', '{"id":"x12-d","type":"CANCELLATION","refund":{"tx":"GPA.2","product":"gemas_1500","gems":1500}}');
  assert pg_temp.gems() = 0, 'FALLO: el saldo quedó negativo o no bajó';
  assert (select taken from private.gem_refunds where tx = 'GPA.2') = 440, 'FALLO: no anotó cuántas se descontaron';
  raise notice 'OK  Reembolso: si ya las gastó, el saldo queda en cero';
  -- Datos raros no descuentan nada
  update private.saves set data = '{"progress":{"gems":5800}}' where user_id = u;
  perform public.billing_apply(u::text, '{"status":"none"}', '{"id":"x12-e","refund":{"tx":"GPA.3","gems":"-5"}}');
  perform public.billing_apply(u::text, '{"status":"none"}', '{"id":"x12-f","refund":"GPA.4"}');
  assert pg_temp.gems() = 5800 and (select count(*) from private.gem_refunds) = 2, 'FALLO: un aviso raro cambió las gemas';
  update private.saves set version = v where user_id = u;
  delete from private.billing_events where event_id like 'x12-%';
end $$;
-- Auditoría (dic 2026): límite al guardar, zona horaria, RLS en TODAS las tablas y descarga completa
do $$ begin
  assert not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'private' and c.relkind = 'r' and not c.relrowsecurity),
    'FALLO: hay una tabla private sin Row Level Security';
  raise notice 'OK  Seguridad: todas las tablas private tienen Row Level Security';
end $$;
do $$ begin
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'private' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
    'FALLO: una función private se puede llamar desde la app';
  assert (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')) = array['get_leaderboard', 'username_available'],
    'FALLO: sin sesión solo se pueden llamar get_leaderboard y username_available';
  raise notice 'OK  Seguridad: sin sesión solo se ven la tabla y los nombres libres; nada de private se puede llamar';
end $$;
update private.saves set window_start = now(), window_count = 59 where user_id = 'e4910000-0000-4000-8000-000000000001';
set role authenticated;
set request.jwt.claim.sub = 'e4910000-0000-4000-8000-000000000001';
do $$ begin perform public.save_progress('{"progress":{"xp":60}}', 8); end $$;             -- la número 60: pasa
do $$ begin
  perform public.save_progress('{"progress":{"xp":61}}', 9);
  raise exception 'FALLO: dejó guardar más de 60 veces en un minuto';
exception when program_limit_exceeded then
  assert sqlerrm = 'save_rate', 'FALLO: el límite no dice save_rate';
end $$;
reset role;
do $$ begin
  assert (select data #>> '{progress,xp}' from private.saves where user_id = 'e4910000-0000-4000-8000-000000000001') = '60', 'FALLO: el guardado rechazado cambió algo';
end $$;
update private.saves set window_start = now() - interval '61 seconds' where user_id = 'e4910000-0000-4000-8000-000000000001';
insert into private.billing_events (event_id, app_user_id, type, environment) values ('ev-auditoria', 'e4910000-0000-4000-8000-000000000001', 'RENEWAL', 'PRODUCTION');
set role authenticated;
do $$ begin
  assert public.save_progress('{"progress":{"xp":62}}', 9) = 10, 'FALLO: pasado el minuto debía volver a guardar';
  raise notice 'OK  Progreso: máximo 60 guardados por minuto; el rechazado no cambia nada y al minuto vuelve a guardar';
  assert (select count(*) from jsonb_array_elements(public.export_my_data() -> 'billing_events')) = 1, 'FALLO: la descarga no trae los avisos de cobro';
  assert (select count(*) from jsonb_array_elements(public.export_my_data() -> 'gem_refunds')) = 2, 'FALLO: la descarga no trae los reembolsos';
  raise notice 'OK  Tus datos: la descarga incluye los avisos de cobro y los reembolsos de tu cuenta';
  perform public.set_profile('Zona_Auditoria', null, null, 'America/Bogota', true);
  perform public.set_profile('Zona_Auditoria', null, null, 'No/Existe', true);
end $$;
reset role;
do $$ begin
  assert (select time_zone from private.profiles where user_id = 'e4910000-0000-4000-8000-000000000001') in ('America/Bogota', 'UTC'), 'FALLO: guardó una zona horaria que no existe';
  raise notice 'OK  Perfil: una zona horaria inventada nunca se guarda';
end $$;
-- Muchos empates: el ranking nunca devuelve más filas de las pedidas (más la tuya)
do $$
declare n int; i int; u uuid;
begin
  for i in 1..30 loop
    u := ('e4920000-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid;
    insert into auth.users (id, is_anonymous) values (u, true);
    insert into private.profiles (user_id, username) values (u, 'empate_' || lpad(i::text, 2, '0'));
    perform pg_temp.studied(u, 170);
  end loop;
  select count(*) into n from public.get_leaderboard('week', 5);
  assert n = 5, 'FALLO: con empates el ranking devolvió ' || n || ' filas y se pidieron 5';
  delete from auth.users where id::text like 'e4920000-%';
  raise notice 'OK  Ranking: con 30 empatados devuelve solo las filas pedidas';
end $$;
\echo 'Todas las pruebas del servidor pasaron.'
