-- supabase/vuelta-atras/20261224T0600_hj9bzu_car3_nombre_titular.down.sql
--
-- CAR3 · Vuelta atrás: las tres vuelven del respaldo y fuera la del nombre.
-- sin prueba con datos: solo restaura funciones respaldadas.
set local lock_timeout = '20s';
select public._restaurar_funcion('public._conta_crm_cartera_titular_hacer(uuid,uuid,uuid,boolean,uuid)', '20261224T0600_hj9bzu_car3_nombre_titular');
select public._restaurar_funcion('public.conta_crm_carteras(uuid)', '20261224T0600_hj9bzu_car3_nombre_titular');
select public._restaurar_funcion('public.conta_crm_cartera_clientes(uuid,uuid,text)', '20261224T0600_hj9bzu_car3_nombre_titular');
drop function if exists public._conta_crm_cartera_persona_nombre(uuid, uuid);
