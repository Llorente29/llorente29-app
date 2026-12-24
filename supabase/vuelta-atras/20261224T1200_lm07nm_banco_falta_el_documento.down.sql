-- supabase/vuelta-atras/20261224T1200_lm07nm_banco_falta_el_documento.down.sql
-- Vuelta atrás de la A22b: la lectura de Bancos › Sin justificante, de su respaldo.
select public._restaurar_funcion('public.conta_banco_justificantes_datos(uuid, date, date)', '20261224T1200_lm07nm_banco_falta_el_documento');
