-- Vuelta atrás del CAJ1: las siete funciones como estaban (del respaldo byte a byte), fuera las cuatro nuevas, la marca de ERP10 y la clave
-- de «Lo comprobado» (con sus filas, que se rehacen al calcular).
-- OJO: el cuadre con ERP10 (conta-erp10-cuadre) y «Traer de ERP10» leen y escriben la columna criterio_caja: si se deshace la base con el código
-- ya publicado, hay que revertir también el PR #1575; si no, el cuadre de los autónomos falla.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261223T0010_qmbbje_caj1_proveedor_en_caja');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261223T0010_qmbbje_caj1_proveedor_en_caja');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261223T0010_qmbbje_caj1_proveedor_en_caja');
select public._restaurar_funcion('public.conta_impuesto_303_desde_libro(uuid,integer,text)', '20261223T0010_qmbbje_caj1_proveedor_en_caja');
select public._restaurar_funcion('public._conta_303_libro_por_casilla(uuid,integer,text)', '20261223T0010_qmbbje_caj1_proveedor_en_caja');
select public._restaurar_funcion('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', '20261223T0010_qmbbje_caj1_proveedor_en_caja');
select public._restaurar_funcion('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)', '20261223T0010_qmbbje_caj1_proveedor_en_caja');
drop function if exists public.conta_impuesto_303_caja(uuid, integer, text);
drop function if exists public._conta_303_caja_apuntes(uuid, date, date);
drop function if exists public._conta_303_caja_docs(uuid);
drop function if exists public._conta_303_presentado_en(uuid, date);
alter table public.conta_estimacion_erp10_tipo drop column if exists criterio_caja;
delete from public.tax_return_check where check_key = 'cash_basis_supplier';
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization', 'cut_390', 'missing_303_390',
  'unmapped_390', 'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book', 'eu_349_vs_303', 'eu_349_nif', 'eu_349_key',
  'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form', 'prorrata'
]));
