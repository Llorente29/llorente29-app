-- Vuelta atrás de 20261217T1900_crmp4_correo_copias: quita la función nueva, su ayudante y las dos columnas (se
-- pierden las copias apuntadas en los correos ya enviados; los correos no). No toca nada más.
drop function if exists public.conta_crm_mandar_correo_copias(uuid, text, text[], text[]);
drop function if exists public._conta_crm_correos_limpios(text[], text);
alter table public.conta_crm_canal_mensaje drop column if exists cco;
alter table public.conta_crm_canal_mensaje drop column if exists cc;
