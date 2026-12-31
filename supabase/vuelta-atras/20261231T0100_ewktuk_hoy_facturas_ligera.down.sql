-- supabase/vuelta-atras/20261231T0100_ewktuk_hoy_facturas_ligera.down.sql
-- Deshace 20261231T0100_ewktuk_hoy_facturas_ligera.sql: _conta_hoy_facturas vuelve, de su respaldo, a llamar a conta_documentos_recibidos, y se quita la ligera.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._conta_hoy_facturas(uuid,uuid[],timestamptz)', '20261231T0100_ewktuk_hoy_facturas_ligera');
drop function if exists public._conta_hoy_facturas_estado(uuid, uuid, date, date);
