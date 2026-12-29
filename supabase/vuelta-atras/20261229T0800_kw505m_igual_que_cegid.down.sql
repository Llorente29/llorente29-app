-- Vuelta atrás de 20261229T0800 (LAB3f · igual que en Cegid): la función, como estaba. Lo que ya se haya cambiado se deshace desde la pantalla, con «Deshacer».
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_listado_mirar(uuid)', '20261229T0800');
drop function if exists public._lab_misma_persona(uuid, jsonb), public._lab_decidido(uuid, uuid, text[], date, date);
