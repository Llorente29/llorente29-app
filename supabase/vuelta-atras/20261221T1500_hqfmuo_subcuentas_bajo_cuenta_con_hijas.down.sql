-- supabase/vuelta-atras/20261221T1500_hqfmuo_subcuentas_bajo_cuenta_con_hijas.down.sql
--
-- Vuelta atrás de la 1500: conta_diez_subcuentas, la de antes, desde su respaldo (funcion_respaldo). Las subcuentas que ya se
-- crearon colgando de un antecesor con hijas se quedan (son de esas empresas).
select public._restaurar_funcion('public.conta_diez_subcuentas(uuid,uuid,jsonb)', '20261221T1500_hqfmuo_subcuentas_bajo_cuenta_con_hijas');
select public._restaurar_funcion('public.company_account_madre()', '20261221T1500_hqfmuo_subcuentas_bajo_cuenta_con_hijas');
