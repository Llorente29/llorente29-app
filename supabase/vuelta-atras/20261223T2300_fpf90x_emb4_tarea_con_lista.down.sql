-- supabase/vuelta-atras/20261223T2300_fpf90x_emb4_tarea_con_lista.down.sql
-- Vuelta atrás de EMB4: el motor de automatizaciones, byte a byte como estaba. Las automatizaciones guardadas con una lista siguen encendidas y
-- crean su tarea sin ella (el motor de antes no mira esas claves). Las tareas ya creadas se quedan como están.
select public._restaurar_funcion('public._conta_crm_regla_antes()', '20261223T2300_fpf90x_emb4_tarea_con_lista');
select public._restaurar_funcion('public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)', '20261223T2300_fpf90x_emb4_tarea_con_lista');
select public._restaurar_funcion('public.conta_crm_probar_regla(uuid,jsonb)', '20261223T2300_fpf90x_emb4_tarea_con_lista');
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
