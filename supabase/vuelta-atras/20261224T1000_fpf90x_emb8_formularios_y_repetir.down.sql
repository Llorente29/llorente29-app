-- supabase/vuelta-atras/20261224T1000_fpf90x_emb8_formularios_y_repetir.down.sql
-- Vuelta atrás de EMB8: el motor, byte a byte como estaba, y fuera los formularios. Si alguien ya ha contestado uno, se niega: se perdería lo que mandó.
do $$ begin
  if to_regclass('public.conta_crm_formulario_envio') is not null and exists (select 1 from public.conta_crm_formulario_envio) then
    raise exception 'EMB8 vuelta atrás: hay formularios contestados. Hay que mirarlos a mano antes.';
  end if;
end $$;
-- Una automatización que se repite no la entiende el motor de antes (no pararía al contestar): se apaga.
update public.conta_crm_regla set activa = false where activa and disparador -> 'hasta_que_conteste' = 'true'::jsonb;
select public._restaurar_funcion('public._conta_crm_regla_antes()', '20261224T1000_fpf90x_emb8_formularios_y_repetir');
select public._restaurar_funcion('public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)', '20261224T1000_fpf90x_emb8_formularios_y_repetir');
select public._restaurar_funcion('public._conta_crm_ejecutar(uuid)', '20261224T1000_fpf90x_emb8_formularios_y_repetir');
drop function if exists public.conta_crm_formulario_enviar(text, jsonb, boolean, text, text);
drop function if exists public.conta_crm_formulario_ver(text, text);
drop function if exists public.conta_crm_formulario_para(uuid, uuid);
drop function if exists public._emb8_enlace(uuid, uuid);
drop function if exists public.conta_crm_formulario_guardar(uuid, jsonb);
drop function if exists public.conta_crm_formularios(uuid);
drop table if exists public.conta_crm_formulario_envio;
drop table if exists public.conta_crm_formulario_enlace;
drop table if exists public.conta_crm_formulario;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
