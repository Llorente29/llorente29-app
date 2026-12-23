-- supabase/vuelta-atras/20261222T1700_jus1_parte_fiscal.down.sql
-- JUS1 · Se va la función del parte de trámites de Gil. No guarda ningún dato.
drop function if exists public.conta_crm_agente_fiscal_base(uuid);
