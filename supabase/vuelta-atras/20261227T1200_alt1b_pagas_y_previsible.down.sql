-- supabase/vuelta-atras/20261227T1200_alt1b_pagas_y_previsible.down.sql
-- Vuelta atrás de la ALT1b (base): las dos funciones vuelven, byte a byte, a como las dejó la ALT1a (respaldo de la migración) y se quitan las tres columnas.
-- Las pagas y el motivo ya guardados se pierden (solo existen por esta migración).
set local lock_timeout = '10s';
select public._restaurar_funcion('public.lab_alta_guardar(jsonb)', '20261227T1200_alt1b_pagas_y_previsible');
select public._restaurar_funcion('public._lab_alta_falta_de(uuid)', '20261227T1200_alt1b_pagas_y_previsible');
alter table public.lab_contrato drop column if exists motivo_temporal;
alter table public.lab_contrato_condicion drop column if exists pagas_anuales, drop column if exists pagas_prorrateadas;
