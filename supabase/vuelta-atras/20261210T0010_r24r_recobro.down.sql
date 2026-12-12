-- supabase/vuelta-atras/20261210T0010_r24r_recobro.down.sql
-- Vuelta atrás de la 20261210T0010 (R24r): quita las funciones y las tres tablas nuevas (con lo que tengan). No toca nada
-- más: ni el recibo del mes, ni la lista del mes, ni su historial (los eventos de parar e incobrable se quedan, son historia;
-- un recibo dado por incobrable se queda incobrable).
drop function if exists public.conta_recobro_incobrable(uuid, text);
drop function if exists public.conta_recobro_parar(uuid, text, text);
drop function if exists public.conta_recobro_reclamar_solo(uuid, boolean, text);
drop function if exists public.conta_recobro_ajustes_guardar(uuid, integer, integer, text);
drop function if exists public.conta_impagados(uuid, date);
drop function if exists public._conta_recobro_correo(text);
drop table if exists public.conta_recobro_aviso;
drop table if exists public.conta_recobro_parada;
drop table if exists public.conta_recobro_ajuste;
