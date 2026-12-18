-- supabase/vuelta-atras/20261218T1030_cbv2_cobranza_gestion.down.sql
--
-- CBV2 · Vuelta atrás de la 1030: quita las dos funciones y la tabla de gestiones de la cobranza viva.
-- sin prueba con datos: solo quita lo que la 1030 añade (nada de lo que existía cambia). Las llamadas que se guardaron en la
-- ficha de un cliente (conta_crm_cliente_nota) se quedan: son notas normales del CRM. Los cobros (cuenta A) no se tocaron.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_cobranza_gestiones(uuid);
drop function if exists public.conta_crm_cobranza_gestion_guardar(uuid, uuid, text, date, uuid, text);
drop table if exists public.conta_crm_cobranza_gestion;
