-- Vuelta atrás de 20261226T1430_2p2w2a_hoy2_responsabilidades: fuera las dos funciones y las dos columnas, como estaba.
-- sin prueba con datos: solo se pierde lo que se haya marcado en Equipo desde la tanda (dirección, atención, cobros y cuál es la principal), que se
-- vuelve a marcar en un minuto. Las áreas están en conta_crm_persona_area y no se tocan.
drop function if exists public.conta_crm_hoy_papeles_guardar(uuid, text, jsonb);
drop function if exists public.conta_crm_hoy_papeles(uuid);
alter table public.conta_crm_persona drop column if exists hoy_principal, drop column if exists hoy_extra;
