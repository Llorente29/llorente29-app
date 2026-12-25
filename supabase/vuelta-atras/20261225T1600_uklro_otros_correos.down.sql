-- Vuelta atrás de 20261225T1600_uklro_otros_correos. Borra los «otros correos» puestos a mano (dato informativo).
drop function if exists public.conta_crm_persona_correo_quitar(uuid, uuid, text);
drop function if exists public.conta_crm_persona_correo_poner(uuid, uuid, jsonb, text);
drop function if exists public.conta_crm_personas_correos(uuid);
drop table if exists public.conta_crm_persona_correo;
