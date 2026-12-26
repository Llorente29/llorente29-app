-- supabase/migrations/20261226T1835_fpf90x_crmp1_en_su_modulo.sql
--
-- CRMP1 · La tabla de 20261226T1830_fpf90x_crmp1_respuestas.sql, en el módulo del CRM, para quien solo tiene permiso de una parte. Aparte, para que
-- aquella solo añada (y llegue de verdad a la base de pruebas). No cambia nada más.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1835_fpf90x_crmp1_en_su_modulo.down.sql
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
