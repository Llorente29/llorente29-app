-- supabase/vuelta-atras/20261222T1800_lhr7j7_lo_que_salio_no_se_frena.down.sql
-- ESP3 · vuelta atrás de la 1800: _conta_erp10_factura_frenada, desde su respaldo (sin la primera línea).
select public._restaurar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261222T1800_lhr7j7_lo_que_salio_no_se_frena');
