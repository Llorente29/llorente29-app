-- supabase/vuelta-atras/20261213T0200_f01_subcuentas_renumerar.down.sql
--
-- F01 · Vuelta atrás de la 0200: fuera la función y el respaldo, y el CHECK de company_account_log como estaba. Para si
-- queda alguna fila con «subcuenta_renumerada» (primero, la vuelta atrás de la 0201).

do $$ begin
  if exists (select 1 from public.company_account_log where que = 'subcuenta_renumerada') then
    raise exception 'F01 (vuelta atrás): hay subcuentas renumeradas en el historial; primero la vuelta atrás de la 0201.';
  end if;
end $$;
drop function if exists public._conta_subcuentas_renumerar(uuid, jsonb, text, text);
drop table if exists public.conta_subcuenta_renumerada;
alter table public.company_account_log drop constraint if exists company_account_log_que_check;
alter table public.company_account_log add constraint company_account_log_que_check check (que = any (array[
  'activado', 'subcuenta_creada', 'oculta', 'visible', 'enlace_cambiado', 'longitud_cambiada', 'borrada_duplicada', 'fusionada', 'cerrada',
  'palabras_clave', 'subcuenta_deshecha', 'plan_cambiado', 'enlace_quitado', 'renombrada', 'importado', 'importacion_deshecha']));
