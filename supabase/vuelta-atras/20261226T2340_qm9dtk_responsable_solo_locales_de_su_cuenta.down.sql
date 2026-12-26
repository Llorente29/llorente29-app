-- Vuelta atrás: se quita el disparador y su función. No se toca ningún dato.
drop trigger if exists manager_locations_misma_cuenta on public.manager_locations;
drop function if exists public.manager_locations_misma_cuenta();
