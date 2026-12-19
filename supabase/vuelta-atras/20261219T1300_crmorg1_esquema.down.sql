-- supabase/vuelta-atras/20261219T1300_crmorg1_esquema.down.sql
--
-- CRMORG1 · Vuelta atrás del esquema del organigrama (PR 1). Va antes de cualquier PR posterior del organigrama.
-- sin prueba con datos: las tablas y columnas son nuevas y nada las llena todavía.
set local lock_timeout = '20s';
drop table if exists public.conta_crm_traspaso_linea;
drop table if exists public.conta_crm_traspaso;
drop table if exists public.conta_crm_persona_area;
alter table public.conta_crm_cliente_responsable
  drop column if exists descartada_por, drop column if exists aceptada_por, drop column if exists aceptada_at,
  drop column if exists motivo, drop column if exists persona_id;
alter table public.conta_crm_persona drop column if exists suplente_id;
alter table public.conta_crm_tarea drop column if exists para_persona_id, drop column if exists area;
alter table public.conta_crm_canal_buzon drop column if exists area;
alter table public.conta_crm_departamento drop column if exists area;
