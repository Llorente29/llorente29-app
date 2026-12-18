-- supabase/vuelta-atras/20261218T0700_mqlqi8_rec1_recargo_configurable.down.sql
--
-- Vuelta atrás de REC1: las cuatro funciones, byte a byte como estaban (_restaurar_funcion comprueba la huella), fuera las nuevas y la columna.
select public._restaurar_funcion('public.conta_impagados(uuid,date)', '20261218T0700_mqlqi8_rec1_recargo_configurable');
select public._restaurar_funcion('public.conta_recibos_cobros(uuid,text)', '20261218T0700_mqlqi8_rec1_recargo_configurable');
select public._restaurar_funcion('public.conta_cruce_otra_empresa(uuid)', '20261218T0700_mqlqi8_rec1_recargo_configurable');
select public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261218T0700_mqlqi8_rec1_recargo_configurable');
drop function if exists public.conta_recobro_recargo_guardar(uuid, integer, text);
drop function if exists public.conta_recargo_devuelto_cent(uuid);
drop function if exists public._conta_recargo_cent(uuid);
alter table public.conta_recobro_ajuste drop constraint if exists conta_recobro_ajuste_recargo_cent_check;
alter table public.conta_recobro_ajuste drop column if exists recargo_cent;
