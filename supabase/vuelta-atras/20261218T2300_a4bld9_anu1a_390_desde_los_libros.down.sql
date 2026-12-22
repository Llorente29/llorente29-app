-- supabase/vuelta-atras/20261218T2300_a4bld9_anu1a_390_desde_los_libros.down.sql
-- ANU1a · vuelta atrás: fuera lo añadido (nada del 303 se tocó). Los 390 ya calculados quedan, sin sus tres comprobaciones nuevas.
drop trigger if exists conta_impuesto_corte_al_presentar on public.tax_return;
drop function if exists public._conta_impuesto_corte_al_presentar();
drop function if exists public.conta_impuesto_390_calcular(uuid, integer);
drop function if exists public.conta_impuesto_390_casillas(uuid, integer, jsonb, boolean, jsonb);
drop function if exists public._conta_390_lineas(uuid, integer, jsonb, boolean, jsonb);
drop function if exists public.conta_libro_apuntes_anio(uuid, integer);
drop table if exists public.conta_impuesto_corte;
delete from public.conta_estimacion_erp10_tipo where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and ejercicio = 2025;
delete from public.tax_return_check where check_key in ('cut_390', 'missing_303_390', 'unmapped_390');
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization'
]));
