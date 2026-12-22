-- Vuelta atrás del PRO1: las ocho funciones como estaban (del respaldo byte a byte), fuera las cuatro nuevas, la tabla de la prorrata
-- por año, la marca de ERP10 y la clave de «Lo comprobado» (con sus filas, que se rehacen al calcular).
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261222T1900_vx9386_pro1_prorrata_303');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261222T1900_vx9386_pro1_prorrata_303');
select public._restaurar_funcion('public.conta_impuesto_303_cajas(public.vat_book_entry)', '20261222T1900_vx9386_pro1_prorrata_303');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261222T1900_vx9386_pro1_prorrata_303');
select public._restaurar_funcion('public.conta_impuesto_303_desde_libro(uuid,integer,text)', '20261222T1900_vx9386_pro1_prorrata_303');
select public._restaurar_funcion('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', '20261222T1900_vx9386_pro1_prorrata_303');
select public._restaurar_funcion('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)', '20261222T1900_vx9386_pro1_prorrata_303');
select public._restaurar_funcion('public.conta_impuesto_390_fichero(uuid,uuid)', '20261222T1900_vx9386_pro1_prorrata_303');
drop function if exists public.conta_prorrata_poner(uuid, integer, text, numeric, numeric, text);
drop function if exists public.conta_prorrata_de(uuid, integer, boolean);
drop function if exists public.conta_impuesto_303_prorrata(uuid, integer, text);
drop function if exists public._conta_prorrata(uuid, integer);
drop table if exists public.conta_prorrata_ejercicio;
alter table public.conta_estimacion_erp10_tipo drop column if exists prorrata;
delete from public.tax_return_check where check_key = 'prorrata';
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization', 'cut_390', 'missing_303_390',
  'unmapped_390', 'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book', 'eu_349_vs_303', 'eu_349_nif', 'eu_349_key',
  'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form'
]));
