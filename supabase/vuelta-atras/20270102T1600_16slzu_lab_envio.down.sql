-- Vuelta atrás de A1 (bandeja de envíos laborales): quita sus funciones, su clasificación y sus cuatro tablas.
-- Con un solo envío que no sea de prueba, o una puerta abierta alguna vez, para: es el registro de lo presentado y no se borra.
set local lock_timeout = '5s';
do $$ begin
  if to_regclass('public.lab_envio') is not null
     and (exists (select 1 from public.lab_envio where not pruebas) or exists (select 1 from public.lab_envio_puerta)) then
    raise exception 'A1: hay envíos de verdad o puertas abiertas. Cópialos antes de deshacer.';
  end if;
end $$;
drop function if exists public.lab_envios(boolean), public.lab_envio_ver(uuid), public.lab_envio_confirmar(uuid, text), public.lab_envio_anular(uuid, text),
  public.lab_envio_aclarar(uuid, boolean, text), public.lab_envio_probar(uuid, text, text), public.lab_envio_puedo(uuid), public.lab_envio_salir(uuid, uuid),
  public.lab_envio_volver(uuid, int, uuid, text, text, text, jsonb), public._lab_envio_preparar(uuid, text, text, text, jsonb, uuid, date, text),
  public._lab_envio_apuntar(uuid, uuid, text, jsonb), public._lab_envio_coger(uuid), public._lab_envio_puede(uuid, uuid, int);
drop table if exists public.lab_envio_paso;
drop table if exists public.lab_envio;
drop table if exists public.lab_envio_puerta;
drop table if exists public.lab_envio_tramite;
drop function if exists public._lab_envio_guarda(), public._lab_envio_abierta(uuid, uuid, text);
delete from public.conta_acceso_recurso where tipo = 'rpc' and recurso in
  ('lab_envios', 'lab_envio_ver', 'lab_envio_confirmar', 'lab_envio_anular', 'lab_envio_aclarar', 'lab_envio_probar', 'lab_envio_puedo');
