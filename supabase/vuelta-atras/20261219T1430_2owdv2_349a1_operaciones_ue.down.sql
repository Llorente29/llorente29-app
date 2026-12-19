-- supabase/vuelta-atras/20261219T1430_2owdv2_349a1_operaciones_ue.down.sql
-- 349a1 · vuelta atrás: fuera lo añadido; conta_impuesto_reglas vuelve a la de antes (su copia está en funcion_respaldo con este nombre de migración).
drop function if exists public.conta_impuesto_349_calcular(uuid, integer, text);
drop function if exists public._conta_349_lineas(uuid, integer, text);
drop function if exists public._conta_349_nif(text, text, text);
drop function if exists public.conta_349_marcar_clave(uuid, text, text);
drop table if exists public.conta_349_clave_proveedor;
delete from public.tax_return_check where check_key like 'eu\_349\_%';
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization',
  'cut_390', 'missing_303_390', 'unmapped_390',
  'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book'
]));
select public._restaurar_funcion('public.conta_impuesto_reglas(uuid)', '20261219T1430_2owdv2_349a1_operaciones_ue');
