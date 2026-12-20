-- supabase/vuelta-atras/20261219T1915_m131b_estimacion_modulos.down.sql
-- M131b · Vuelta atrás: quita las dos funciones y la tabla. PARA sin tocar nada si la tabla ya tiene filas (son datos tecleados).
set local lock_timeout = '20s';
do $$ begin
  if to_regclass('public.conta_estimacion_modulos') is not null then lock table public.conta_estimacion_modulos in access exclusive mode; end if;
  if to_regclass('public.conta_estimacion_modulos') is not null and exists (select 1 from public.conta_estimacion_modulos) then
    raise exception 'M131b: conta_estimacion_modulos ya tiene filas tecleadas; no se borra. Vacíala a mano si de verdad quieres volver atrás.';
  end if;
end $$;
drop function if exists public.conta_estimacion_modulos_borrar(uuid, uuid);
drop function if exists public.conta_estimacion_modulos_guardar(uuid, jsonb);
drop table if exists public.conta_estimacion_modulos;
