-- Vuelta atrás de 20261229T0800 (LAB3f · igual que en Cegid): las dos funciones, como estaban. Lo que ya se haya cambiado se deshace desde la pantalla, con «Deshacer».
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_listado_mirar(uuid)', '20261229T0800');
select public._restaurar_funcion('public._lab_cegid_listado(uuid,text,jsonb)', '20261229T0800');
drop function if exists public._lab_misma_persona(uuid, jsonb), public._lab_decidido(uuid, uuid, text[], date, date);
