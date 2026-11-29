-- supabase/vuelta-atras/20261129T0015_r22f_correcciones.down.sql
-- Vuelta atrás del R22f · PR 1: quita las dos funciones y la tabla de las correcciones. No toca la revisión (la 1925),
-- el visto bueno (la 1826) ni los suplidos (la 2245).
drop function if exists public.conta_factura_correccion_deshacer(uuid, date, text, int, text, text);
drop function if exists public.conta_factura_correccion_guardar(uuid, date, text, int, text, text, jsonb);
drop table if exists public.conta_factura_correccion;
