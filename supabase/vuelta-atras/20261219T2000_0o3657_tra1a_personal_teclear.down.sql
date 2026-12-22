-- supabase/vuelta-atras/20261219T2000_0o3657_tra1a_personal_teclear.down.sql
-- TRA1a · La vuelta atrás: quita las dos funciones nuevas (no hay datos ligados a ellas; las líneas tecleadas se quedan).
drop function if exists public.conta_estimacion_personal_guardar(uuid, jsonb);
drop function if exists public.conta_estimacion_personal_borrar(uuid, uuid);
