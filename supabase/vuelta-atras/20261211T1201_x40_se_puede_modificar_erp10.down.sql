-- supabase/vuelta-atras/20261211T1201_x40_se_puede_modificar_erp10.down.sql
--
-- X40 · Vuelta atrás de la 1201: conta_recibida_se_puede_modificar, desde su respaldo (la del X26: sin ERP10, sin los
-- modelos y sin lo pagado; la pantalla, sin «pagado», no avisa de los pagos y la base sigue sin dejar bajar de lo pagado).
select public._restaurar_funcion('public.conta_recibida_se_puede_modificar(uuid)', '20261211T1201_x40_se_puede_modificar_erp10');
