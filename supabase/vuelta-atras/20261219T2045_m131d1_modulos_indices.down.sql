-- supabase/vuelta-atras/20261219T2045_m131d1_modulos_indices.down.sql
-- M131d1 · Vuelta atrás: restaura conta_estimacion_modulos_guardar de la 1915 (respaldo byte a byte) y quita las cinco columnas.
-- PARA sin tocar nada si alguna fila ya usa una de ellas (son datos tecleados).
set local lock_timeout = '20s';
do $$ begin
  lock table public.conta_estimacion_modulos in access exclusive mode;
  if exists (select 1 from public.conta_estimacion_modulos where indice_transporte is not null or temporada_desde is not null or temporada_hasta is not null or inicio_nueva or inicio_discapacidad) then
    raise exception 'M131d1: hay datos-base con índice de transporte, temporada o inicio ya tecleados; no se quitan las columnas. Bórralos a mano si de verdad quieres volver atrás.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_estimacion_modulos_guardar(uuid,jsonb)', '20261219T2045_m131d1_modulos_indices');
alter table public.conta_estimacion_modulos drop column if exists indice_transporte, drop column if exists temporada_desde, drop column if exists temporada_hasta,
  drop column if exists inicio_nueva, drop column if exists inicio_discapacidad;
