-- Vuelta atrás de 20261229T1000 (LAB3g · ficha igual que Cegid): _lab_cegid_listado, como estaba, y fuera la función nueva. Lo que ya se haya escrito (IRPF y conceptos) queda en el historial de cada persona (lab_cambio, «Listado de Cegid»).
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_cegid_listado(uuid,text,jsonb)', '20261229T1000');
drop function if exists public._lab_cegid_ficha(uuid);
