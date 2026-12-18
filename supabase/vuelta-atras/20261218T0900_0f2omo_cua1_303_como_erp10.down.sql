-- Vuelta atrás del CUA1: las cuatro funciones del 303 como estaban (del respaldo byte a byte), fuera las dos nuevas, la
-- comprobación «regularization» fuera de la lista y la tabla conta_estimacion_erp10_tipo fuera.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261218T0900_0f2omo_cua1_303_como_erp10');
select public._restaurar_funcion('public.conta_impuesto_303_cajas(public.vat_book_entry)', '20261218T0900_0f2omo_cua1_303_como_erp10');
select public._restaurar_funcion('public.conta_impuesto_303_desde_libro(uuid,integer,text)', '20261218T0900_0f2omo_cua1_303_como_erp10');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261218T0900_0f2omo_cua1_303_como_erp10');
drop function if exists public.conta_impuesto_303_regularizacion(uuid, integer, text);
drop function if exists public._conta_303_libro_por_casilla(uuid, integer, text);
delete from public.tax_return_check where check_key = 'regularization';
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180']));
drop table if exists public.conta_estimacion_erp10_tipo;
