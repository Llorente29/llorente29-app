-- supabase/vuelta-atras/20261224T2030_4ujgub_not1_buzon.down.sql
--
-- NOT1 · Vuelta atrás: quita los avisos de plazo, las acciones y las lecturas del buzón, y deja las cuatro funciones byte a byte como estaban
-- (de su respaldo). Las notificaciones apuntadas se quedan: son de CRT01.
-- Para no borrar nada en silencio, SE NIEGA si ya hay documentos colgados de una notificación o alguna sin cliente: entonces lo decide Julio.
-- Va DESPUÉS de la vuelta atrás de MSN1 (2040), que se apoya en esta.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
do $$ begin
  if exists (select 1 from public.conta_crm_archivo where objeto = 'notificacion')
     or exists (select 1 from public.conta_cyn_notificacion where party_id is null or origen = 'msnotifica') then
    raise exception 'NOT1: ya hay documentos o notificaciones sin cliente en el buzón; la vuelta atrás los perdería. Para y avisa a Julio.' using errcode = 'P0001';
  end if;
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-plazos') then perform cron.unschedule('conta-cyn-plazos'); end if;
  end if;
end $$;
select public._restaurar_funcion('public._conta_crm_veo(text,uuid)', '20261224T2030_4ujgub_not1_buzon');
select public._restaurar_funcion('public._conta_crm_cuenta_de(text,uuid)', '20261224T2030_4ujgub_not1_buzon');
select public._restaurar_funcion('public.conta_cyn_ficha(uuid,uuid)', '20261224T2030_4ujgub_not1_buzon');
select public._restaurar_funcion('public._conta_crm_alta_apuntar()', '20261224T2030_4ujgub_not1_buzon');
drop function if exists public.conta_cyn_avisar_plazos();
drop function if exists public._conta_cyn_avisar_a(uuid, uuid, uuid, text, text);
drop function if exists public.conta_cyn_archivar(uuid, boolean);
drop function if exists public.conta_cyn_asignar(uuid, uuid, uuid);
drop function if exists public.conta_cyn_apuntar(uuid, jsonb);
drop function if exists public.conta_cyn_poner_plazo(uuid, date, text, date);
drop function if exists public._conta_cyn_es_mia(uuid);
drop function if exists public._conta_cyn_responsable(uuid, uuid, text);
drop function if exists public.conta_cyn_plazo_desde(uuid, text, date);
drop function if exists public.conta_cyn_buzon(uuid, boolean);
drop function if exists public._conta_cyn_estado_ver(text, timestamptz, text);
drop table if exists public.conta_cyn_notificacion_aviso;
alter table public.conta_crm_archivo drop constraint if exists conta_crm_archivo_objeto_check;
alter table public.conta_crm_archivo add constraint conta_crm_archivo_objeto_check check (objeto in ('tarea', 'conversacion', 'registro', 'chat', 'cliente'));
alter table public.conta_cyn_ajuste drop column if exists plazo_aviso_dias;
alter table public.conta_cyn_notificacion drop column if exists estado_origen;
alter table public.conta_cyn_notificacion drop column if exists notificado;
alter table public.conta_cyn_notificacion drop constraint if exists conta_cyn_notificacion_origen_check;
alter table public.conta_cyn_notificacion add constraint conta_cyn_notificacion_origen_check check (origen in ('manual', 'agente'));
alter table public.conta_cyn_notificacion alter column party_id set not null;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
