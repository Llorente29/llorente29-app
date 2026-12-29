-- Vuelta atrás de la 20261229T2130 (FEC1): quita el cron, las funciones y la tabla. Las fechas ya cambiadas se quedan (están igual en ERP10) y su copia, en conta_erp10_cambio_hecho.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'conta-erp10-fechas';
  end if;
end $$;
drop function if exists public.conta_erp10_fecha_despertar();
drop function if exists public.conta_erp10_fecha_hecha(uuid);
drop function if exists public.conta_erp10_fecha_fallo(uuid, text, boolean);
drop function if exists public.conta_erp10_fecha_pendientes(integer);
drop function if exists public._conta_cadena_rota_desde(uuid, bigint);
drop function if exists public._conta_erp10_fecha_no(uuid, date, date);
drop table if exists public.conta_erp10_fecha;
