-- supabase/vuelta-atras/20261222T1800_alm1_parte_clientes.down.sql
-- ALM1 · Se va la función del parte de clientes de Alma. No guarda ningún dato.
drop function if exists public.conta_crm_agente_clientes_base(uuid);
