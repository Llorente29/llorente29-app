-- supabase/vuelta-atras/20261223T2100_mppsha_emb3_embudos_propios.down.sql
-- Vuelta atrás de EMB3: quita el control de datos obligatorios, las funciones de los embudos propios y deja el motor de automatizaciones byte a
-- byte como estaba. Las automatizaciones con «cambiar un dato» se apagan (el motor de antes no lo entiende). Los embudos y pasos creados se quedan;
-- se pierde qué datos pedía cada paso.
update public.conta_crm_regla set activa = false where activa and acciones @> '[{"tipo": "cambiar_dato"}]';
drop trigger if exists conta_crm_registro_exige on public.conta_crm_registro;
drop function if exists public._conta_crm_registro_exige();
drop function if exists public._conta_crm_falta(jsonb, uuid, uuid);
drop function if exists public.conta_crm_guardar_embudo(uuid, jsonb);
drop function if exists public.conta_crm_quitar_embudo(uuid, uuid);
select public._restaurar_funcion('public._conta_crm_regla_antes()', '20261223T2100_mppsha_emb3_embudos_propios');
select public._restaurar_funcion('public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)', '20261223T2100_mppsha_emb3_embudos_propios');
select public._restaurar_funcion('public._conta_crm_ejecutar(uuid)', '20261223T2100_mppsha_emb3_embudos_propios');
select public._restaurar_funcion('public.conta_crm_probar_regla(uuid,jsonb)', '20261223T2100_mppsha_emb3_embudos_propios');
alter table public.conta_crm_paso drop column if exists exige;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
