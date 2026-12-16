-- supabase/vuelta-atras/20261214T2245_act1_actividad_de_serie_y_servicio.down.sql
--
-- ACT1 · La vuelta atrás de la 2245: fuera la función y las dos columnas (con la actividad que se haya puesto a series y servicios).
drop function if exists public.conta_tarifa_servicio_actividad(uuid, uuid, uuid);
alter table public.invoice_series drop column if exists actividad_id;
alter table public.conta_servicio drop column if exists actividad_id;
