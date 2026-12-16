-- supabase/vuelta-atras/20261217T0030_2fz6rv_c5b_cuadre_del_cobro.down.sql
--
-- Vuelta atrás de la 0030 (C5b): fuera la lectura del cuadre y las partidas de los abonos. Las partidas son una copia de
-- lo que da GoCardless (payout_items): la siguiente lectura las vuelve a pedir si la 0030 se pasa otra vez.

drop function if exists public.conta_pantalla_cuadre_cobro(uuid, uuid, text);
drop table if exists public.conta_gc_payout_partida;
