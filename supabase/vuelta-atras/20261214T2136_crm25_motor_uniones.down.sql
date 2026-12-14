-- supabase/vuelta-atras/20261214T2136_crm25_motor_uniones.down.sql
--
-- CRM25 · Vuelta atrás de la 2136: el motor de identidad como estaba (del respaldo que guardó la 2136, byte a byte).
-- Después va la de la 2135.
select public._restaurar_funcion('public.conta_crm_identidad_calcular(uuid)', '20261214T2136_crm25_motor_uniones');
