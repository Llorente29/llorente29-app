-- Vuelta atrás de 20261229T0910 (LAB3f · misma persona por NIF y nacimiento): la función, como estaba.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_misma_persona(uuid,jsonb)', '20261229T0910');
