-- Vuelta atrás de 20261228T1600 (LAB3h): la cola queda como estaba y se quitan pedir, el estado y su columna. No toca ninguna nómina.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._lab_nominas_cegid_cola(boolean)', '20261228T1600');
drop function if exists public._lab_nominas_cegid_pedir(uuid, uuid), public._lab_nominas_cegid_estado(uuid), public._lab_nominas_cegid_ocupado();
alter table public.lab_nomina_cegid_empresa drop column if exists pedida_en;
