-- supabase/vuelta-atras/20261217T1630_2kf1vh_drive_gastos.down.sql
--
-- DRV1 · La vuelta atrás: se quitan el reloj, las funciones y las tres tablas de la carpeta de Drive. Las llegadas
-- que ya entraron desde Drive se quedan en la bandeja, con sus facturas: son documentos de la empresa.
-- sin prueba con datos: solo quita lo que crea la 1630 (sus tres tablas, sus funciones y su reloj); no toca ninguna fila de
-- lo que ya existía. Probada en local (17/12): la vuelta atrás y otra vez la 1630, con la prueba en verde después.
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-drive-gastos') then perform cron.unschedule('conta-drive-gastos'); end if;
  end if;
end $$;
drop function if exists public._conta_drive_despertar();
drop function if exists public._conta_drive_acabar(uuid, jsonb);
drop function if exists public._conta_drive_apuntar(uuid, jsonb);
drop function if exists public._conta_drive_tomar(uuid, text);
drop function if exists public._conta_drive_factura_desde_lectura(uuid, uuid, uuid);
drop function if exists public._conta_drive_llegada(uuid, jsonb);
drop function if exists public.conta_drive_puede_pasar(uuid);
drop function if exists public.conta_drive_carpeta_guardar(uuid, text, text, date, boolean, text);
drop function if exists public.conta_drive_carpetas(uuid);
drop table if exists public.conta_drive_pasada;
drop table if exists public.conta_drive_fichero;
drop table if exists public.conta_drive_carpeta;
