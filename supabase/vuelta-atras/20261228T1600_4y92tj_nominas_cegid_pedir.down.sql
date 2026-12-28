-- Vuelta atrás de 20261228T1600 (LAB3h): la cola, lo que falta, guardar y el fallo de un mes quedan como estaban y se quita lo nuevo. No toca ninguna nómina.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_nominas_cegid_cola(boolean)', '20261228T1600');
select public._restaurar_funcion('public._lab_nominas_cegid_falta(uuid)', '20261228T1600');
select public._restaurar_funcion('public._lab_nominas_cegid_guardar(uuid,integer,integer,jsonb)', '20261228T1600');
select public._restaurar_funcion('public._lab_nominas_cegid_mes_fallo(uuid,integer,integer,text)', '20261228T1600');
drop function if exists public._lab_nominas_cegid_pedir(uuid, uuid), public._lab_nominas_cegid_estado(uuid), public._lab_nominas_cegid_ocupado();
alter table public.lab_nomina_cegid_empresa drop column if exists pedida_en;
alter table public.lab_nomina_cegid_mes drop column if exists intento_en;
