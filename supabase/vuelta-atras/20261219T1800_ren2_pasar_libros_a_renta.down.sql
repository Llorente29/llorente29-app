-- supabase/vuelta-atras/20261219T1800_ren2_pasar_libros_a_renta.down.sql
--
-- REN2 · Vuelta atrás de la 1800: fuera la función nueva. Los datos que haya escrito (origen 'sumied') son datos de la
-- declaración y se quedan; se pueden rehacer desde los libros.
set local lock_timeout = '20s';
drop function if exists public.conta_renta_pasar_libros(uuid, uuid, integer, jsonb);
