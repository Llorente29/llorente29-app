-- supabase/vuelta-atras/20261217T1100_5hctz5_cobro_otra_empresa.down.sql
--
-- 5hctz5 · La vuelta atrás de la 1100: lo que casó una persona con un movimiento de otra empresa se queda pagado, pero sin
-- el movimiento (como lo apuntado a mano de siempre), para que el cruce DA1b de antes no lo quite; fuera la función nueva
-- y conta_cruce_otra_empresa vuelve a ser la de antes (desde su respaldo byte a byte).
update public.conta_gc_cobro_otra_via set movement_id = null where movement_id is not null and quien is not null;
drop function if exists public.conta_cobro_otra_empresa(uuid, uuid, uuid, text[]);
select public._restaurar_funcion('public.conta_cruce_otra_empresa(uuid)', '20261217T1100_5hctz5_cobro_otra_empresa');
