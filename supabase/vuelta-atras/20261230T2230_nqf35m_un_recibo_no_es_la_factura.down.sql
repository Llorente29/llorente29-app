-- supabase/vuelta-atras/20261230T2230_nqf35m_un_recibo_no_es_la_factura.down.sql
--
-- Vuelta atrás de la 20261230T2230: la función, desde su respaldo. Lo ya subido a Cegid se queda.
select public._restaurar_funcion('public._conta_del_despacho_ya_en_cegid(uuid)', '20261230T2230_nqf35m_un_recibo_no_es_la_factura');
