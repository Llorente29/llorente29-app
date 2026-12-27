-- Vuelta atrás: lab_vencimientos como estaba antes (sin el centro), de su respaldo. No toca datos.
set local lock_timeout = '10s';
select public._restaurar_funcion('public.lab_vencimientos(date,date)', '20261227T1700_fv_lab9a_centro');
