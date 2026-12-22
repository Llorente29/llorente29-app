-- supabase/vuelta-atras/20261222T1330_ian6_acciones.down.sql
-- IAN6 · Los agentes vuelven a solo contestar. Las tareas y notas ya creadas se quedan; se pierde qué propuesta salió de qué pregunta.
drop function if exists public.conta_crm_agente_accion_hacer(uuid, integer, jsonb);
drop function if exists public.conta_crm_agente_accion_apuntar(uuid, integer, text, jsonb, uuid);
alter table public.conta_crm_agente_pregunta drop column if exists acciones;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
