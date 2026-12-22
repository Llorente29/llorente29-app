-- supabase/vuelta-atras/20261221T2200_mit2px_fc3_datos_cliente_gocardless.down.sql
-- Vuelta atrás de la 2200 (FC3): fuera la tabla. La lectura de GoCardless sigue: si no puede guardar aquí, lo deja en el registro y termina.
drop table if exists public.conta_gc_cliente_datos;
