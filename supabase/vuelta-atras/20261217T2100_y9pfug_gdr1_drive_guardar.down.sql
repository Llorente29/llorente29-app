-- supabase/vuelta-atras/20261217T2100_y9pfug_gdr1_drive_guardar.down.sql
--
-- GDR1 · La vuelta atrás: se quita el reloj, las funciones y las cuatro tablas de guardar en Drive. Los ficheros que ya
-- se copiaron a Drive se quedan en Drive (son de los clientes). El permiso de Google del Vault se borra.
-- sin prueba con datos: solo quita lo que crea la 2100; no toca ninguna fila de lo que ya existía.
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-drive-guardar') then perform cron.unschedule('conta-drive-guardar'); end if;
  end if;
end $$;
delete from vault.secrets where name like 'drive_guardar:%:renovacion';
drop function if exists public._conta_drive_guardar_despertar();
drop function if exists public._conta_drive_guardar_acabar(uuid, text, text);
drop function if exists public._conta_drive_guardar_tomar(uuid);
drop function if exists public._conta_drive_guardado_fallo(uuid, text);
drop function if exists public._conta_drive_guardado_apuntar(jsonb);
drop function if exists public._conta_drive_cliente_apuntar(uuid, uuid, text, text, text, text);
drop function if exists public._conta_drive_cliente_de(uuid, uuid);
drop function if exists public._conta_drive_mensaje_hecho(uuid, text, integer);
drop function if exists public._conta_drive_correos_pendientes(uuid, integer);
drop function if exists public.conta_drive_puede_ajustar(uuid);
drop function if exists public.conta_drive_conexion_ajustar(uuid, text, text, boolean, text);
drop function if exists public.conta_drive_conexion_estado(uuid);
drop function if exists public._conta_drive_quitar(uuid, text, text);
drop function if exists public._conta_drive_conectado(uuid, text, text);
drop function if exists public._conta_drive_secreto(uuid);
drop function if exists public.conta_drive_guardar(uuid, uuid, text, text, text, text, text);
drop table if exists public.conta_drive_mensaje;
drop table if exists public.conta_drive_guardado;
drop table if exists public.conta_drive_cliente;
drop table if exists public.conta_drive_conexion;
