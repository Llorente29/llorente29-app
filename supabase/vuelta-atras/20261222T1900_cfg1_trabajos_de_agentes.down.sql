-- supabase/vuelta-atras/20261222T1900_cfg1_trabajos_de_agentes.down.sql
--
-- Deshace la 20261222T1900_cfg1_trabajos_de_agentes: todos los agentes vuelven a preguntar siempre. Las tareas ya creadas se quedan.
drop function if exists public.conta_crm_agente_turno_pedir(uuid, text, text);
drop function if exists public.conta_crm_agente_trabajo_poner(uuid, text, text);
drop function if exists public.conta_crm_agente_trabajos(uuid);
drop table if exists public.conta_crm_agente_turno;
drop table if exists public.conta_crm_agente_trabajo;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
