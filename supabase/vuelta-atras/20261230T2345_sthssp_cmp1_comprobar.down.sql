-- supabase/vuelta-atras/20261230T2345_sthssp_cmp1_comprobar.down.sql
-- CMP1 · Se van las tres comprobaciones. Se pierde solo lo que alguien haya corregido a mano sobre una carta (conta_cyn_comprobacion).
drop function if exists public.conta_cyn_aplazamientos(uuid);
drop function if exists public.conta_cyn_comprobar(uuid);
drop function if exists public.conta_cyn_comprobar_guardar(uuid, jsonb);
drop function if exists public._conta_cyn_comprobar_trabajador(uuid, text);
drop function if exists public._conta_cyn_comprobar_lectura(uuid);
drop table if exists public.conta_cyn_comprobacion;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
