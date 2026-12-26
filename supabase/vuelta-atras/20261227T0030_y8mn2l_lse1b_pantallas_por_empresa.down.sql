-- Vuelta atrás de LSE1b: la función nueva se quita y `_acc_trabaja_en_folvy` vuelve a su texto de producción (su respaldo).
set local lock_timeout = '10s';
drop function if exists public.lab_import_lote_empresa(uuid, uuid);
select public._restaurar_funcion('public._acc_trabaja_en_folvy(uuid)', '20261227T0030_y8mn2l_lse1b_pantallas_por_empresa');
