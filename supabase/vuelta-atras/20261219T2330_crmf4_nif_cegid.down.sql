-- supabase/vuelta-atras/20261219T2330_crmf4_nif_cegid.down.sql
-- Quita las tres funciones de la 2330 (solo leen; nada depende de ellas en la base).
drop function if exists public.conta_cegid_clientes_por_nif(uuid, text);
drop function if exists public.conta_cegid_facturas_por_nif(uuid, text);
drop function if exists public.conta_nif_normal(text);
