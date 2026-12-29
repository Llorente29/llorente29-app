-- supabase/vuelta-atras/20261229T2350_fhf4xd_suplido_recibido_al_dia.down.sql
-- Vuelta atrás de la 2350: _conta_erp10_factura_frenada, desde su respaldo. Lo que ya haya entrado en ERP10 se queda.
select public._restaurar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261229T2350_fhf4xd_suplido_recibido_al_dia');
