-- supabase/vuelta-atras/20261223T1300_3r3336_tre1_traer_no_une_distintas.down.sql
-- TRE1 · vuelta atrás: «Traer de ERP10» vuelve a unir por proveedor, número y total, sin mirar la fecha (del respaldo).
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261223T1300_3r3336_tre1_traer_no_une_distintas');
