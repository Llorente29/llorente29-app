-- supabase/vuelta-atras/20261226T1830_fpf90x_crmp1_respuestas.down.sql
-- Vuelta atrás de CRMP1. Se niega si el despacho ya tiene respuestas escritas: se perderían.
do $$ begin
  if to_regclass('public.conta_crm_respuesta') is not null then
    if exists (select 1 from public.conta_crm_respuesta) then raise exception 'CRMP1 vuelta atrás: hay respuestas escritas. Hay que mirarlas a mano antes.'; end if;
  end if;
end $$;
drop table if exists public.conta_crm_respuesta;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
