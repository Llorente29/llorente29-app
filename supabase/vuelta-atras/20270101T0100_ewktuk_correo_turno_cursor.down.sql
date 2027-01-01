-- Vuelta atrás de 20270101T0100_ewktuk_correo_turno_cursor.sql: quita lo que añadió (ninguna otra cosa usa estas columnas ni estas funciones,
-- salvo la edge function nueva: si se vuelve atrás, PRIMERO la edge function anterior y DESPUÉS esta base; al revés, el repaso deja de leer los buzones).
set local lock_timeout = '10s';
drop function if exists public.conta_crm_canal_buzon_turno(uuid, integer);
drop function if exists public.conta_crm_canal_buzon_soltar(uuid, timestamptz);
alter table public.conta_crm_canal_buzon drop column if exists sincro_turno_hasta;
alter table public.conta_crm_canal_buzon drop column if exists sincro_hasta;
alter table public.conta_crm_canal_buzon drop column if exists sincro_cursor;
