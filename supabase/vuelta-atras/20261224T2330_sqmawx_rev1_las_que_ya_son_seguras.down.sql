-- supabase/vuelta-atras/20261224T2330_sqmawx_rev1_las_que_ya_son_seguras.down.sql
--
-- REV1 · Las dos funciones, como estaban, y fuera las dos nuevas. Las facturas ya guardadas se quedan en los libros.
select public._restaurar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261224T2330_sqmawx_rev1_las_que_ya_son_seguras');
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261224T2330_sqmawx_rev1_las_que_ya_son_seguras');
drop function if exists public._conta_grupo_de_primera(uuid, boolean);
drop function if exists public._conta_lectura_vale(uuid);
