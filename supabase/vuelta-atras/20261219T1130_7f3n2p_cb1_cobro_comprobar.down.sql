-- supabase/vuelta-atras/20261219T1130_7f3n2p_cb1_cobro_comprobar.down.sql
-- CB1 · vuelta atrás: fuera las tres funciones añadidas (nada más se tocó).
drop function if exists public.conta_cobro_comprobar_ficha(uuid, text, uuid);
drop function if exists public.conta_cobro_comprobar(uuid, text);
drop function if exists public._conta_cobro_comprobar_filas(uuid, text, uuid);
