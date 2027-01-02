-- Vuelta atrás de CTL1. Se pierde la lista de lo que falta; lo ya copiado a Drive se queda.
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-control-aviso') then perform cron.unschedule('conta-drive-control-aviso'); end if;
  end if;
end $$;
drop function if exists public._conta_drive_control_aviso();
drop function if exists public.conta_drive_control_desde(uuid, date);
drop function if exists public.conta_drive_control_decidir(uuid, uuid, text, text, uuid, boolean, text, text);
drop function if exists public.conta_drive_control_clientes(uuid, text);
drop function if exists public.conta_drive_control_leer(uuid, integer);
drop function if exists public._conta_drive_control_mirado(uuid, boolean);
drop function if exists public._conta_drive_control_reintentar(uuid, integer);
drop function if exists public._conta_drive_control_apuntar(jsonb);
drop function if exists public._conta_drive_control_del_crm(uuid, integer);
drop function if exists public._conta_drive_control_nuevos(uuid, uuid, text[]);
drop function if exists public._conta_drive_control_en_marcha(uuid, uuid, text);
drop function if exists public._conta_drive_cliente_comercial(uuid, uuid);
drop function if exists public._conta_drive_control_cliente(uuid, text, uuid, text);
drop table if exists public.conta_drive_correo_remitente;
drop table if exists public.conta_drive_correo;
alter table public.conta_drive_conexion drop column if exists control_desde, drop column if exists control_mirado_at, drop column if exists control_entero_at;
