-- supabase/vuelta-atras/20261218T1400_cbv3_cobranza_carta_tipo.down.sql
--
-- CBV3 · Vuelta atrás de la 1400: quita la restricción de cinco tipos. Va DESPUÉS de la vuelta atrás de la 1401 (que ya
-- borró las «carta» y repuso la de cuatro tipos de la 1030).
-- sin prueba con datos: solo quita lo que la 1400 añade (la restricción y la función de lectura nueva).
set local lock_timeout = '20s';
alter table public.conta_crm_cobranza_gestion drop constraint if exists conta_crm_cobranza_gestion_tipo_ck;
drop function if exists public.conta_crm_cobranza_ajuste_leer(uuid);
