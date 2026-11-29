-- supabase/vuelta-atras/20261129T1725_r22g_texto_en_la_linea.down.sql
--
-- Vuelta atrás de la 20261129T1725: conta_factura_correccion_guardar como estaba, desde su respaldo (el cuerpo de la
-- 20261129T0015, md5 b9a30a928b3f64ae65184bc8535aa347). Los textos ya guardados se quedan en datos: la pantalla de antes
-- no los lee.
select public._restaurar_funcion('public.conta_factura_correccion_guardar(uuid,date,text,integer,text,text,jsonb)', '20261129T1725_r22g_texto_en_la_linea');
