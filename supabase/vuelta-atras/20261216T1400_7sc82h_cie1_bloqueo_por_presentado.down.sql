-- Vuelta atrás del CIE1: deja conta_modelo_traer_erp10 como era (sin bloquear al traer), restaurada del respaldo byte a byte.
-- Los meses ya bloqueados se reabren a mano con motivo.
select public._restaurar_funcion('public.conta_modelo_traer_erp10(uuid,jsonb,text)', '20261216T1400_7sc82h_cie1_bloqueo_por_presentado');
