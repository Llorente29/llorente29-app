-- Vuelta atrás de 20261228T1950_pfqogm_chg1_grupos_del_equipo: fuera los grupos y la gente que puso (un grupo en el que ya se
-- haya escrito no se borra: se archiva) y fuera las dos funciones. Quien ya estaba en «Cobros» sigue.
-- sin prueba con datos: la cuenta solo existe en producción. La función que lo deshace sí se prueba con datos en
-- supabase/staging/sql/20261228_chg1_grupos_del_equipo_prueba.sql, paso 4.
do $$ begin
  perform public._conta_crm_chat_equipo_quitar('f4e8032d-510a-4e57-914c-4b67732d8655', '2026-12-28 19:50:00.433+00');
end $$;
drop function if exists public._conta_crm_chat_equipo_quitar(uuid, timestamptz);
drop function if exists public._conta_crm_chat_equipo_poner(uuid, text, text, timestamptz);
