-- supabase/vuelta-atras/20261202T1330_a05_cobros_de_antes.down.sql
--
-- Vuelta atrás de la 1330 (A05): las dos funciones como estaban, desde el respaldo que guardó la 1330. Las dos funciones de los cobros de antes
-- las quita la vuelta atrás de la 1325, después. Las correcciones ya guardadas con «en_lugar_del_nombre» se quedan como están (la de
-- antes no lo guarda al volver a guardar; la pantalla de antes no lo lee).

select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261202T1330_a05_cobros_de_antes');
select public._restaurar_funcion('public.conta_factura_correccion_guardar(uuid,date,text,integer,text,text,jsonb)', '20261202T1330_a05_cobros_de_antes');
