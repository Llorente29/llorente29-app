-- supabase/vuelta-atras/20261225T1810_c47bxi_ren17_recordatorios.down.sql
-- Vuelta atrás de REN17. Primero para el reloj. Se niega si ya ha salido algún recordatorio: se apagan desde la pantalla y queda lo que se mandó.
do $$ begin
  if exists (select 1 from public.conta_renta_recordatorio) then raise exception 'REN17: ya han salido recordatorios. Apágalos en Renta › Recordatorios; no se quita.'; end if;
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-renta-recordatorios') then perform cron.unschedule('conta-renta-recordatorios'); end if;
  end if;
end $$;
lock table public.conta_renta_declaracion in access exclusive mode;
drop function if exists public.conta_renta_recordar_pasada(timestamptz);
drop function if exists public.conta_renta_recordar_poner(uuid, boolean);
drop function if exists public.conta_renta_recordatorios_poner(uuid, boolean, integer, integer, integer, text, integer);
drop function if exists public.conta_renta_recordatorios(uuid);
drop function if exists public._conta_renta_recordar_texto(uuid, text, integer, text, timestamptz);
drop function if exists public.conta_renta_recordatorios_cuantos(uuid, integer, integer, integer);
drop function if exists public._conta_renta_recordar_lista(uuid, timestamptz, integer, integer, integer);
drop function if exists public._conta_renta_correo(uuid);
drop table if exists public.conta_renta_no_recordar;
drop table if exists public.conta_renta_recordatorio;
drop table if exists public.conta_renta_recordar_ajuste;
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_renta_recordar_ajuste', 'conta_renta_recordatorio', 'conta_renta_no_recordar', '_conta_renta_correo', '_conta_renta_recordar_lista', '_conta_renta_recordar_texto',
  'conta_renta_recordatorios', 'conta_renta_recordatorios_cuantos', 'conta_renta_recordatorios_poner', 'conta_renta_recordar_poner', 'conta_renta_recordar_pasada');
