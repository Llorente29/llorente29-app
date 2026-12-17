-- Vuelta atrás de 20261217T1150_crmp1_leido_bandeja: quita lo que añadió (dos funciones y dos tablas). Se pierde lo
-- leído de cada persona (la bandeja vuelve a la negrita de «sin contestar»). No toca nada más.
drop function if exists public.conta_crm_canal_marcar_leido(uuid, uuid[], boolean);
drop function if exists public.conta_crm_canal_leidos(uuid);
drop table if exists public.conta_crm_canal_leido;
drop table if exists public.conta_crm_canal_leido_desde;
