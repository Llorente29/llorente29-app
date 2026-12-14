-- supabase/vuelta-atras/20261214T1046_m130_contador_comisiones.down.sql
--
-- M130 · Vuelta atrás de la 1046: conta_banco_est_contador vuelve a ser la de antes (la de la BAN1, sin las comisiones de
-- GoCardless por aprobar), restaurada de su respaldo. Va ANTES de la de la 1045.
select public._restaurar_funcion('public.conta_banco_est_contador(uuid,date,date)', '20261214T1046_m130_contador_comisiones');
