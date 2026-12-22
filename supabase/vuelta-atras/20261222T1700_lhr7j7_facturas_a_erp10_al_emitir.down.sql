-- supabase/vuelta-atras/20261222T1700_lhr7j7_facturas_a_erp10_al_emitir.down.sql
-- ESP1 · vuelta atrás de la 1700: _conta_erp10_factura_frenada, desde su respaldo (todo el mes espera al cuadre), y fuera el interruptor.
-- Lo que ya haya salido a ERP10 se queda en ERP10 y apuntado en conta_erp10_envio.
select public._restaurar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261222T1700_lhr7j7_facturas_a_erp10_al_emitir');
alter table public.conta_erp10_salida_empresa drop column if exists facturas_al_emitir;
