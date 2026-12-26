-- supabase/migrations/20261226T1405_gokp3x_gre1_en_su_modulo.sql
--
-- GRE1 · Las tablas y las funciones de 20261226T1400_gokp3x_gre1_grupos_de_empresas.sql, en el módulo de Contabilidad, para quien solo tiene
-- permiso de una parte. Aparte, para que aquella solo añada. No cambia nada más.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1405_gokp3x_gre1_en_su_modulo.down.sql
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
