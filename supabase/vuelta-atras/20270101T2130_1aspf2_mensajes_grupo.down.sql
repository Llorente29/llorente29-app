-- Vuelta atrás de 20270101T2130_1aspf2_mensajes_grupo.sql. Ninguna conversación ni mensaje cambia: solo se pierde a qué grupo iba cada uno.
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-crm-grupos') then perform cron.unschedule('conta-crm-grupos'); end if;
  end if;
end $$;
drop function if exists public.conta_crm_grupo_minuto();
drop function if exists public.conta_crm_grupo_fallo(uuid, text, boolean);
drop function if exists public.conta_crm_grupo_guardar(uuid, jsonb);
drop function if exists public.conta_crm_grupo_reclamar(integer);
drop function if exists public._conta_crm_grupo_por_leer();
drop function if exists public._conta_crm_grupo_sin_contestar(uuid);
drop function if exists public.conta_crm_mensajes_grupos(uuid);
drop table if exists public.conta_crm_canal_grupo;
drop table if exists public.conta_crm_mensaje_grupo;
drop table if exists public.conta_crm_grupo_ajuste;
delete from public.conta_acceso_recurso where recurso in ('conta_crm_canal_grupo', 'conta_crm_mensajes_grupos');
