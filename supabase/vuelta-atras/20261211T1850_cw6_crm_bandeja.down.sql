-- Vuelta atrás de 20261211T1850_cw6_crm_bandeja: quita lo que añadió (funciones, índice y columnas). No toca nada más.
drop function if exists public.conta_crm_canal_bandeja(uuid);
drop function if exists public.conta_crm_canal_personas(uuid);
drop function if exists public.conta_crm_canal_correo_detalles(uuid, jsonb);
drop index if exists public.conta_crm_canal_mensaje_conversacion_momento;
alter table public.conta_crm_canal_mensaje drop column if exists adjuntos;
alter table public.conta_crm_canal_mensaje drop column if exists etiquetas;
alter table public.conta_crm_canal_mensaje drop column if exists gmail_id;
