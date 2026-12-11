-- supabase/vuelta-atras/20261211T1850_e8d_suplidos_borrador.down.sql
-- Vuelta atrás de la 1850: quita la función. Los suplidos ya puestos se quedan.
drop function if exists public.conta_venta_suplidos_poner(uuid, jsonb);
