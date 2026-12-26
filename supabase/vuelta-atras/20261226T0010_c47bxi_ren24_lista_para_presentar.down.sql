-- supabase/vuelta-atras/20261226T0010_c47bxi_ren24_lista_para_presentar.down.sql
--
-- REN24 · la vuelta atrás. Con algún envío a Hacienda guardado se niega: es la prueba de lo que se presentó.
do $$ begin
  if to_regclass('public.conta_renta_envio') is not null and exists (select 1 from public.conta_renta_envio) then raise exception 'REN24 · hay envíos a Hacienda guardados: no se quitan.'; end if;
end $$;
drop function if exists public.conta_renta_envios(uuid, integer);
drop function if exists public.conta_renta_envio_cerrar(uuid, text, text, jsonb, text);
drop function if exists public.conta_renta_envio_abrir(uuid, uuid, bigint, text, text);
drop table if exists public.conta_renta_envio;
