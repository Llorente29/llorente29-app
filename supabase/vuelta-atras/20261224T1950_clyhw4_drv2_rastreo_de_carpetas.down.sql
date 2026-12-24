-- supabase/vuelta-atras/20261224T1950_clyhw4_drv2_rastreo_de_carpetas.down.sql
drop function if exists public._conta_drive_rastreo_acabar(uuid, jsonb, jsonb, text);
drop function if exists public._conta_drive_rastreo_tomar();
drop table if exists public.conta_drive_candidata;
drop table if exists public.conta_drive_rastreo;
