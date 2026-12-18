-- supabase/vuelta-atras/20261218T0830_s9tuo4_rec2_perdonar_recargo.down.sql
--
-- Vuelta atrás de REC2: las cinco funciones, byte a byte como estaban (_restaurar_funcion comprueba la huella), fuera las nuevas y la tabla.
select public._restaurar_funcion('public.conta_banco_cobros_datos(uuid)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');
select public._restaurar_funcion('public.conta_impagados(uuid,date)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');
select public._restaurar_funcion('public.conta_recibos_cobros(uuid,text)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');
select public._restaurar_funcion('public.conta_cruce_otra_empresa(uuid)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');
select public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');
drop function if exists public.conta_recargo_restaurar(uuid, uuid, text, text);
drop function if exists public.conta_recargo_perdonar(uuid, uuid, text, text, text);
drop function if exists public._conta_recargo_perdonado(uuid, uuid, text);
drop table if exists public.conta_recargo_perdonado;
