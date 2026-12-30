-- supabase/migrations/20261230T2321_lxwlr8_fir1_accesos.sql
--
-- FIR1 · Pone en el catálogo de accesos las tablas y funciones de la 2320. Va aparte para que la 2320 solo añada y se pueda poner de verdad en
-- staging desde su rama; esto, que reescribe filas del catálogo, allí se ensaya en ROLLBACK.
-- Vuelta atrás: supabase/vuelta-atras/20261230T2321_lxwlr8_fir1_accesos.down.sql

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
