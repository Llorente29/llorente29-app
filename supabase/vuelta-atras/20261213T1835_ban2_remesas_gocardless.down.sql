-- supabase/vuelta-atras/20261213T1835_ban2_remesas_gocardless.down.sql
--
-- Vuelta atrás de la 20261213T1835 (BAN2): fuera las funciones, la tabla de comisiones y la columna del payout. Lo que una
-- comisión aprobada metió en el libro (un otro gasto) se queda: es un gasto aprobado por una persona.
drop function if exists public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]);
drop function if exists public.conta_banco_est_comision_procesar(uuid, jsonb, jsonb, jsonb);
drop function if exists public.conta_banco_est_remesas_casar(uuid, jsonb);
drop table if exists public.conta_banco_comision;
drop index if exists public.conta_banco_revision_payout;
alter table public.conta_banco_revision drop column if exists gc_payout_id;
