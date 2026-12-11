-- supabase/vuelta-atras/20261211T2125_crt01_certificados.down.sql
--
-- CRT01 · La vuelta atrás de la base de certificados y notificaciones (2125): quita su trabajo de pg_cron, sus
-- funciones y sus tablas. Las tareas del CRM que creó se quedan (son del CRM, con su historia); pierden el enlace.
-- No toca nada que existiera antes.

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-noche') then perform cron.unschedule('conta-cyn-noche'); end if;
  end if;
end $$;

drop function if exists public.conta_cyn_pasada();
drop function if exists public.conta_cyn_pedir_apoderamiento(uuid, uuid, text);
drop function if exists public.conta_cyn_contestar(uuid);
drop function if exists public.conta_cyn_abrir(uuid, date, text, uuid);
drop function if exists public.conta_cyn_plazo_propuesto(uuid);
drop function if exists public.conta_cyn_notificacion_alta(uuid, jsonb);
drop function if exists public.conta_cyn_bandeja(uuid, timestamptz);
drop function if exists public.conta_cyn_apoderamientos_pendientes(uuid);
drop function if exists public.conta_cyn_caducidades(uuid, integer);
drop function if exists public.conta_cyn_ficha(uuid, uuid);
drop function if exists public._conta_cyn_sumar_dias(date, integer, boolean);
drop function if exists public._conta_cyn_estado(text, timestamptz);
drop function if exists public._conta_cyn_contratado(uuid);

drop table if exists public.conta_cyn_aviso;
drop table if exists public.conta_cyn_notificacion;
drop table if exists public.conta_cyn_apoderamiento;
drop table if exists public.conta_cyn_certificado;
drop table if exists public.conta_cyn_ajuste;
drop function if exists public._conta_cyn_texto_ok(text);
