-- Vuelta atrás de 20261228T1800 (LAB3i): la espera vuelve a mirar solo la lectura de trabajadores. No toca ninguna fila.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_nominas_cegid_ocupado()', '20261228T1800');
drop function if exists public._lab_nominas_cegid_sociedades(timestamptz);
