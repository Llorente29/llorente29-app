-- supabase/vuelta-atras/20261211T1810_e8c_copiar_emitida.down.sql
-- Vuelta atrás de la 1810 (E8c · Copiar): quita la función. Los borradores ya copiados se quedan.
drop function if exists public.conta_venta_copiar(uuid, text);
drop function if exists public.conta_venta_suplidos_poner(uuid, jsonb);
