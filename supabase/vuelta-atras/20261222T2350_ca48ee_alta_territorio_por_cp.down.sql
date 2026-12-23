-- supabase/vuelta-atras/20261222T2350_ca48ee_alta_territorio_por_cp.down.sql
-- El alta la llama y, si no está, pide el territorio a mano como antes.
drop function if exists public.conta_alta_erp10_codigos_postales(uuid, text, text);
