-- supabase/vuelta-atras/20261223T1400_80cy1u_m303s_iva_simplificado.down.sql
-- Vuelta atrás del M303S: las nueve funciones como estaban (del respaldo byte a byte), fuera las cuatro nuevas, los dos importes de los
-- datos-base y la clave de «Lo comprobado» (con sus filas, que se rehacen al calcular).
-- OJO: la pantalla de datos-base lee las dos columnas con «select *» (sin ellas, 0) y el fichero pide «simplificado» solo si viene: el front
-- publicado sigue funcionando sin esta base.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_modulos_guardar(uuid,jsonb)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_303_regularizacion(uuid,integer,text)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_303_desde_libro(uuid,integer,text)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_303_fichero(uuid)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_303_contabilizar(uuid)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_casillas_poner(uuid,jsonb,text)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_reglas(uuid)', '20261223T1400_80cy1u_m303s_iva_simplificado');
select public._restaurar_funcion('public.conta_impuesto_349_calcular(uuid,integer,text)', '20261223T1400_80cy1u_m303s_iva_simplificado');
drop function if exists public._conta_303_simplificado(uuid, int, text, jsonb);
drop function if exists public._conta_303_simplificado_libro(uuid, int, text);
drop function if exists public._conta_303_simplificada(uuid);
drop function if exists public._conta_modulos_iva(int);
alter table public.conta_estimacion_modulos drop column if exists reducciones_iva;
alter table public.conta_estimacion_modulos drop column if exists cuotas_otros_paises;
delete from public.tax_return_check where check_key = 'simplified';
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization', 'cut_390', 'missing_303_390',
  'unmapped_390', 'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book', 'eu_349_vs_303', 'eu_349_nif', 'eu_349_key',
  'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form', 'prorrata',
  'cash_basis_supplier'
]));
