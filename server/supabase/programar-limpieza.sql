-- =====================================================================
-- FrostPom: la limpieza mensual que promete la política de privacidad (control X17)
--
-- Antes: Supabase → Integrations → Cron → Enable (la extensión pg_cron).
-- Cómo usarlo: Supabase → SQL Editor → pega este archivo → Run. Se puede correr otra vez: deja UN solo trabajo.
-- Qué hace: el día 1 de cada mes a las 08:15 UTC (03:15 en Colombia) corre private.cleanup(90).
--
-- Comprobarlo (después del día 1):
--   select jobname, schedule, active from cron.job where jobname = 'frostpom-limpieza';
--   select status, return_message, start_time from cron.job_run_details
--    where jobid = (select jobid from cron.job where jobname = 'frostpom-limpieza') order by start_time desc limit 3;
-- Quitarlo:
--   select cron.unschedule('frostpom-limpieza');
--
-- Lo que se borra NO vuelve: quitar el trabajo solo evita las limpiezas que faltan. Antes de la primera, mira cuánto
-- se iría con la consulta de docs/OPERACION.md, «Limpieza mensual», y haz una copia (docs/COPIA-DE-SEGURIDAD.md).
-- =====================================================================
do $$
begin
  if to_regclass('cron.job') is null then
    raise exception 'Falta pg_cron: enciéndelo en Supabase → Integrations → Cron y vuelve a correr este archivo.';
  end if;
  if to_regprocedure('private.cleanup(integer)') is null then
    raise exception 'Falta private.cleanup: corre primero server/supabase/schema.sql.';
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'frostpom-limpieza';
  perform cron.schedule('frostpom-limpieza', '15 8 1 * *', 'select private.cleanup(90)');
end $$;
