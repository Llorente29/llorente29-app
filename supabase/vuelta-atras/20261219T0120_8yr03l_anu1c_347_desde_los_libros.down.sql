-- supabase/vuelta-atras/20261219T0120_8yr03l_anu1c_347_desde_los_libros.down.sql
-- ANU1c · vuelta atrás: fuera lo añadido; conta_347_desde_los_libros vuelve a la de K11g (su copia está en funcion_respaldo con este nombre de migración).
drop function if exists public.conta_impuesto_347_calcular(uuid, integer);
delete from public.tax_return_check where check_key in ('payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book');
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization',
  'cut_390', 'missing_303_390', 'unmapped_390'
]));
select public._restaurar_funcion('public.conta_347_desde_los_libros(uuid,integer)', '20261219T0120_8yr03l_anu1c_347_desde_los_libros');
drop function if exists public._conta_347_clasificados(uuid, integer);
drop function if exists public.conta_libro_apuntes_347(uuid, integer);
alter table public.conta_estimacion_erp10 drop column if exists no347;
