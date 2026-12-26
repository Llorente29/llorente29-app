-- Vuelta atrás de la 20261226T1720 (WAPL). Las plantillas ya creadas siguen en Meta; las conversaciones y los mensajes se quedan.
drop function if exists public.conta_crm_canal_wa_plantillas_estado(uuid,jsonb);
drop function if exists public.conta_crm_canal_wa_plantillas_apuntar(uuid,text,jsonb,boolean);
drop function if exists public.conta_crm_wa_escribir(jsonb);
drop function if exists public.conta_crm_wa_plantilla_archivar(uuid,uuid,boolean);
drop function if exists public.conta_crm_wa_plantilla_guardar(uuid,jsonb);
drop function if exists public.conta_crm_wa_plantillas(uuid);
drop function if exists public._conta_crm_wa_numero(uuid);
drop table if exists public.conta_crm_canal_wa_plantilla;
