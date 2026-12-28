-- Vuelta atrás de 20261228T1900 (LAB3j): la gente se vuelve a buscar solo en la cuenta del despacho. No toca ninguna nómina: las guardadas en la cuenta de su empresa se quedan y se ven en su ficha.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_nominas_cegid_cola(boolean)', '20261228T1900');
select public._restaurar_funcion('public._lab_nominas_cegid_pedir(uuid,uuid)', '20261228T1900');
select public._restaurar_funcion('public._lab_nominas_cegid_indice(uuid,int,jsonb)', '20261228T1900');
select public._restaurar_funcion('public._lab_nominas_cegid_guardar(uuid,int,int,jsonb)', '20261228T1900');
select public._restaurar_funcion('public._lab_nominas_cegid_estado(uuid)', '20261228T1900');
drop function if exists public._lab_nominas_cegid_cuenta(uuid, uuid);
