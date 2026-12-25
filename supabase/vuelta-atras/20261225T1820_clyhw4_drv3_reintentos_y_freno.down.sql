-- supabase/vuelta-atras/20261225T1820_clyhw4_drv3_reintentos_y_freno.down.sql
--
-- DRV3 · Antes, volver a desplegar la conta-drive-gastos de antes: la nueva usa estas funciones.
select public._restaurar_funcion('public._conta_drive_apuntar(uuid,jsonb)', '20261225T1820_clyhw4_drv3_reintentos_y_freno');
drop function if exists public._conta_drive_avisar();
drop function if exists public._conta_drive_gasto(uuid);
drop function if exists public._conta_drive_vistos(uuid);
drop function if exists public._conta_drive_agotado(integer, integer, text, text);
alter table public.conta_drive_fichero drop column if exists avisado_at;
alter table public.conta_drive_fichero drop column if exists intentos_documento;
alter table public.conta_drive_conexion drop column if exists gasto_tope_usd;
