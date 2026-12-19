-- supabase/vuelta-atras/20261219T2230_crmorg5b_fundir.down.sql
--
-- CRMORG5 B · Vuelta atrás de fundir: quita las dos funciones nuevas. Va DESPUÉS de la de la 2231 (que deja casar y
-- unir_usuarios sin llamarla). Las fichas ya fundidas se quedan de baja.
-- sin prueba con datos: solo borra funciones nuevas.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_persona_unir(uuid, uuid, text);
drop function if exists public._conta_crm_persona_fundir(uuid, uuid, uuid);
