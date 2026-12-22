-- supabase/vuelta-atras/20261222T1500_cla1_parte_cobros.down.sql
-- CLA1 · Se va la función del parte de cobros de Clara. No guarda ningún dato.
drop function if exists public.conta_crm_agente_cobros_base(uuid);
