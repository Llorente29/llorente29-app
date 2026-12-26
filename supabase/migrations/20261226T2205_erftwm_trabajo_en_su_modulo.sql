-- supabase/migrations/20261226T2205_erftwm_trabajo_en_su_modulo.sql
--
-- TRR1 · Las tablas y funciones de 20261226T2200_erftwm_trabajo_que_se_repite.sql, en el módulo del CRM, para quien solo tiene permiso de una parte.
-- Aparte, como en CRMP1. No cambia nada más.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2205_erftwm_trabajo_en_su_modulo.down.sql
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
