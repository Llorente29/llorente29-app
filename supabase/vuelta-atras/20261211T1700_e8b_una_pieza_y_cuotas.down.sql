-- supabase/vuelta-atras/20261211T1700_e8b_una_pieza_y_cuotas.down.sql
--
-- Vuelta atrás de la 1700 (E8b): las cuatro funciones que reemplaza o quita, restauradas de su respaldo (funcion_respaldo,
-- guardado por la 1700 antes de tocarlas), byte a byte: conta_venta_emitir como en producción y, de la 1530, «Modificar»,
-- «¿Se puede?» y _conta_venta_e8_apuntes. Y fuera las tres que añade. La 1530.down, detrás, quita las del E8.
-- Lo modificado con ellas se queda como está, con su historial.
select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261211T1700_e8b_una_pieza_y_cuotas');
select public._restaurar_funcion('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261211T1700_e8b_una_pieza_y_cuotas');
select public._restaurar_funcion('public.conta_venta_se_puede_modificar(uuid)', '20261211T1700_e8b_una_pieza_y_cuotas');
select public._restaurar_funcion('public._conta_venta_e8_apuntes(uuid,text,text)', '20261211T1700_e8b_una_pieza_y_cuotas');
drop function if exists public._conta_venta_e8_cuotas(uuid, uuid, date);
drop function if exists public._conta_venta_apuntes_iguales(uuid);
drop function if exists public._conta_venta_apuntes(uuid, text, text, jsonb, text);
