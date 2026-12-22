-- supabase/vuelta-atras/20261222T0800_ian4_agentes.down.sql
-- IAN4 · Quita los agentes. Se pierden las preguntas hechas y su coste apuntado; ningún dato del despacho.
drop function if exists public.conta_cobro_agente_lista(uuid, text, date, date);
drop function if exists public.conta_crm_agente_lista(uuid, text, date, date);
drop function if exists public.conta_crm_agente_clientes(uuid);
drop function if exists public.conta_crm_agente_estado(uuid);
drop function if exists public.conta_crm_agente_terminar(uuid, jsonb);
drop function if exists public.conta_crm_agente_empezar(uuid, uuid, text, uuid, text);
drop function if exists public.conta_crm_agente_gasto(uuid);
drop table if exists public.conta_crm_agente_pregunta;
drop table if exists public.conta_crm_agente_ajuste;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
