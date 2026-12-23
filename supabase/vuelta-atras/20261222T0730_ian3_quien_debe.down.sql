-- supabase/vuelta-atras/20261222T0730_ian3_quien_debe.down.sql
-- IAN3 · Quita la consulta de qué clientes deben. No hay datos que perder.
drop function if exists public.conta_cobro_conector_deudores(uuid, text);
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
