-- supabase/migrations/20261226T2035_fpf90x_chat_web_e_ia_en_su_modulo.sql
--
-- CHW1 y CRMI1 · Las tablas y las funciones del chat de la web (T1930) y de la IA en las tareas (T2030), en el módulo del CRM, para quien solo tiene
-- permiso de una parte. Aparte, para que aquellas no escriban nada. No cambia nada más.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2035_fpf90x_chat_web_e_ia_en_su_modulo.down.sql
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
