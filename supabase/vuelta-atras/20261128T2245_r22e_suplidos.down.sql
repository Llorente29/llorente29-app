-- supabase/vuelta-atras/20261128T2245_r22e_suplidos.down.sql
-- Vuelta atrás del R22e: quita las dos funciones y la tabla de los suplidos. No toca la revisión (la 1925) ni el visto
-- bueno (la 1826).
drop function if exists public.conta_factura_suplido_deshacer(uuid, date, text, int, text);
drop function if exists public.conta_factura_suplido_marcar(uuid, date, text, int, text, numeric, text);
drop table if exists public.conta_factura_suplido;
