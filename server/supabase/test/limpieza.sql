-- La limpieza (private.cleanup) y su programación, con datos ficticios. SOLO en la base local: la corre run_local.sh.
-- pg_cron no viene con PostgreSQL: aquí van sus tres piezas mínimas para probar programar-limpieza.sql.
create schema if not exists cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values ($1, $2, $3) returning jobid $$;
create function cron.unschedule(bigint) returns boolean language sql as $$ delete from cron.job where jobid = $1 returning true $$;
create function cron.unschedule(text) returns boolean language sql as $$ delete from cron.job where jobname = $1 returning true $$;
\ir ../programar-limpieza.sql
\ir ../programar-limpieza.sql
do $$ begin
  assert (select count(*) from cron.job) = 1, 'FALLO: programarla dos veces dejó más de un trabajo';
  assert (select schedule || '|' || command from cron.job) = '15 8 1 * *|select private.cleanup(90)', 'FALLO: el trabajo no es el esperado';
  raise notice 'OK  limpieza: programarla dos veces deja un solo trabajo';
end $$;

-- Los límites, un minuto o una hora antes y después
insert into auth.users (id, email, is_anonymous, created_at) values
  ('f0000000-0000-0000-0000-000000000001', null, true, now() - interval '200 days'),                     -- 90 días sin actividad: se va
  ('f0000000-0000-0000-0000-000000000002', null, true, now() - interval '200 days'),                     -- todavía no los cumple
  ('f0000000-0000-0000-0000-000000000003', 'ficticia@ejemplo.test', false, now() - interval '900 days'), -- con correo: nunca se borra sola
  ('f0000000-0000-0000-0000-000000000004', null, true, now() - interval '7 days 1 minute'),              -- anónima que nunca se unió
  ('f0000000-0000-0000-0000-000000000005', null, true, now() - interval '6 days 23 hours');
insert into private.profiles (user_id, username, last_active) values
  ('f0000000-0000-0000-0000-000000000001', 'limpia_uno', now() - interval '90 days 1 minute'),
  ('f0000000-0000-0000-0000-000000000002', 'limpia_dos', now() - interval '89 days 23 hours'),
  ('f0000000-0000-0000-0000-000000000003', 'limpia_tres', now() - interval '800 days');
insert into private.study_sessions (user_id, planned_sec, started_at, finished_at, status) values
  ('f0000000-0000-0000-0000-000000000003', 1500, now() - interval '400 days 1 minute', now() - interval '400 days', 'done'),
  ('f0000000-0000-0000-0000-000000000003', 1500, now() - interval '399 days 23 hours', now() - interval '399 days', 'done');
insert into private.billing_events (event_id, app_user_id, type, received_at) values
  ('limpieza-viejo', 'x', 'TEST', now() - interval '400 days 1 minute'), ('limpieza-nuevo', 'x', 'TEST', now() - interval '399 days 23 hours');
do $$ declare c text; begin select command into c from cron.job; execute c; execute c; end $$; -- dos veces: la segunda no borra nada más
do $$
declare quedan text := (select string_agg(right(id::text, 1), ',' order by id) from auth.users where id::text like 'f0000000%');
begin
  assert quedan = '2,3,5', 'FALLO: quedaron las cuentas ' || quedan;
  assert (select count(*) from private.study_sessions where user_id = 'f0000000-0000-0000-0000-000000000003') = 1, 'FALLO: el límite de 400 días de las sesiones';
  assert (select string_agg(event_id, ',') from private.billing_events where event_id like 'limpieza-%') = 'limpieza-nuevo', 'FALLO: el límite de 400 días de billing_events';
  perform cron.unschedule('frostpom-limpieza');
  assert (select count(*) from cron.job) = 0, 'FALLO: no se pudo quitar';
  raise notice 'OK  limpieza: respeta los 7, 90 y 400 días, nunca borra una cuenta con correo, y se puede quitar';
end $$;
