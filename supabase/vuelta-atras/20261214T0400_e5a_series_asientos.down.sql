-- supabase/vuelta-atras/20261214T0400_e5a_series_asientos.down.sql
--
-- Vuelta atrás de la 0400 (E5a): fuera las tres funciones, la de las cinco de siempre y la tabla conta_serie_asiento.
-- Los nombres que se hayan cambiado en la ventana se pierden: Sumied vuelve a los de su código (Ventas, Compras, Banco,
-- General, Nóminas). No toca ningún asiento: journal_entry no cambió.

drop function if exists public.conta_serie_asiento_borrar(uuid, smallint);
drop function if exists public.conta_serie_asiento_guardar(uuid, smallint, text, text);
drop function if exists public.conta_series_asiento(uuid, text);
drop function if exists public._conta_series_de_siempre();
drop table if exists public.conta_serie_asiento;
