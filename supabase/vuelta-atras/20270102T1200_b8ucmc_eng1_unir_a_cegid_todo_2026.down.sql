-- supabase/vuelta-atras/20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026.down.sql
-- Vuelve al 01/10/2026. Lo que se haya unido se queda unido: se recupera en «Apartadas».

select public._restaurar_funcion('public._conta_recibida_en_cegid(uuid)', '20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026');
select public._restaurar_funcion('public._conta_recibidas_unir_a_cegid(uuid)', '20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026');
