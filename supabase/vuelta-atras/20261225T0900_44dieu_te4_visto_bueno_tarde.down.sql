-- supabase/vuelta-atras/20261225T0900_44dieu_te4_visto_bueno_tarde.down.sql
--
-- TE4 · conta_trabajo_extra_aprobar, como estaba, y fuera las dos funciones nuevas. Los cargos que ya hubieran pasado de mes se quedan donde están: es donde se cobran.
select public._restaurar_funcion('public.conta_trabajo_extra_aprobar(uuid,boolean,text)', '20261225T0900_44dieu_te4_visto_bueno_tarde');
drop function if exists public._conta_extra_mes_porque(uuid, uuid, text);
drop function if exists public._conta_extra_mes_cargo(uuid, uuid, text);
