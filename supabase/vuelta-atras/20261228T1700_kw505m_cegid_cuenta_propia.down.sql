-- Vuelta atrás de 20261228T1700 (LAB3f · empresas con su propia cuenta): _lab_cegid_pedir, como estaba.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_cegid_pedir(uuid,uuid,boolean)', '20261228T1700');
