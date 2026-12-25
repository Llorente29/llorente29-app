-- supabase/vuelta-atras/20261225T1700_c47bxi_ren15_tarifas.down.sql
-- Vuelta atrás de REN15. Se niega si alguien ya ha guardado tarifas o puesto un precio: eso no se borra con una vuelta atrás.
do $$ begin
  if exists (select 1 from public.conta_renta_tarifa) or exists (select 1 from public.conta_renta_precio) then
    raise exception 'REN15: ya hay tarifas guardadas o precios puestos por una persona. No se quita.';
  end if;
end $$;
lock table public.conta_renta_declaracion in access exclusive mode;
drop function if exists public.conta_renta_precio_poner(uuid, text, boolean, bigint, text);
drop function if exists public.conta_renta_precios(uuid, integer, uuid);
drop function if exists public.conta_renta_tarifa_guardar(uuid, integer, jsonb, timestamptz);
drop function if exists public.conta_renta_tarifa(uuid, integer);
drop function if exists public._conta_renta_tarifa(uuid, integer);
drop table if exists public.conta_renta_precio;
drop table if exists public.conta_renta_tarifa;
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_renta_tarifa', 'conta_renta_precio', 'conta_renta_tarifa_guardar', 'conta_renta_precios', 'conta_renta_precio_poner', '_conta_renta_tarifa');
