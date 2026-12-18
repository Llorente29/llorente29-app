-- supabase/vuelta-atras/20261218T1830_cbv4_promesa_anade.down.sql
--
-- CBV4 · Vuelta atrás de la 1830: quita conta_crm_cobranza_promesa_guardar, el índice y las dos columnas nuevas. Se pierden los
-- importes prometidos y la marca de «incumplida» (solo marcas del CRM; las tareas creadas se quedan: son tareas normales).
-- Va DESPUÉS de la vuelta atrás de la 1900. Los cobros (cuenta A) no se tocaron.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_cobranza_promesa_guardar(uuid, uuid, date, bigint, text);
drop index if exists public.conta_crm_cobranza_gestion_incumplida_idx;
alter table public.conta_crm_cobranza_gestion drop column if exists tarea_incumplida_id;
alter table public.conta_crm_cobranza_gestion drop column if exists importe_prometido_cent;
