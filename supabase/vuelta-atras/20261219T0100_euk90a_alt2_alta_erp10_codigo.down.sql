-- supabase/vuelta-atras/20261219T0100_euk90a_alt2_alta_erp10_codigo.down.sql
-- ALT2 · vuelta atrás: fuera la función añadida (nada más se tocó). Las empresas dadas de alta con ella no se borran aquí.
drop function if exists public.conta_alta_erp10_codigo(uuid, jsonb, uuid);
