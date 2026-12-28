-- Vuelta atrás de 20261228T2000 (LAB3k): deja de mirarse el permiso. No toca ninguna fila.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_nominas_cegid_cuenta(uuid,uuid)', '20261228T2000');
