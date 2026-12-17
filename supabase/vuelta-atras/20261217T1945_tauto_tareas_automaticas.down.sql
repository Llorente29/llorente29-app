-- supabase/vuelta-atras/20261217T1945_tauto_tareas_automaticas.down.sql
--
-- TAUTO · Vuelta atrás de las tareas automáticas: fuera el reloj, los disparadores, las funciones nuevas, la cola y el
-- ajuste; conta_crm_tareas vuelve a la de antes (del respaldo). Las columnas nuevas de conta_crm_tarea se QUEDAN (nulas en
-- las de siempre; quitarlas borraría el origen de las tareas ya creadas, que siguen siendo tareas normales).
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
lock table public.accounts in share row exclusive mode;
lock table public.conta_crm_canal_mensaje, public.conta_crm_canal_conversacion in share row exclusive mode;
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-crm-analisis') then perform cron.unschedule('conta-crm-analisis'); end if;
  end if;
end $$;
do $$ begin
  if exists (select 1 from public.funcion_respaldo where firma = 'public.conta_crm_tareas(uuid,text,jsonb,integer)' and migracion = '20261217T1945_tauto_tareas_automaticas') then
    perform public._restaurar_funcion('public.conta_crm_tareas(uuid,text,jsonb,integer)', '20261217T1945_tauto_tareas_automaticas');
  elsif position('sin_asignar' in coalesce(pg_get_functiondef(to_regprocedure('public.conta_crm_tareas(uuid,text,jsonb,integer)')), '')) > 0 then
    raise exception 'conta_crm_tareas es la de TAUTO y no hay respaldo: no se puede dejar como estaba.' using errcode = 'P0002';
  end if;
end $$;
drop trigger if exists conta_crm_canal_mensaje_tauto_analisis on public.conta_crm_canal_mensaje;
drop trigger if exists conta_crm_canal_conversacion_tauto_cliente on public.conta_crm_canal_conversacion;
drop function if exists public.conta_crm_analisis_minuto();
drop function if exists public.conta_crm_analisis_activar();
drop function if exists public.conta_crm_tarea_reasignar(uuid, uuid);
drop function if exists public.conta_crm_tarea_auto_descartar(uuid);
drop function if exists public.conta_crm_analisis_fallo(uuid[], text);
drop function if exists public.conta_crm_analisis_guardar(uuid[], jsonb, jsonb, text, integer, integer);
drop function if exists public.conta_crm_analisis_reclamar(integer);
drop function if exists public.conta_crm_tarea_automatica(uuid, uuid, jsonb);
drop function if exists public._conta_crm_habiles(date, integer);
drop function if exists public._conta_crm_tarea_auto_error(jsonb);
drop function if exists public._conta_crm_analisis_t_conversacion();
drop function if exists public._conta_crm_analisis_t_mensaje();
drop function if exists public._conta_crm_analisis_encolar(uuid, uuid);
drop function if exists public._conta_crm_conversacion_cliente(uuid);
drop table if exists public.conta_crm_mensaje_analisis;
drop table if exists public.conta_crm_analisis_ajuste;
