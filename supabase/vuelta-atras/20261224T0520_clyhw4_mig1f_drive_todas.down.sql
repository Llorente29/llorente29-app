-- supabase/vuelta-atras/20261224T0520_clyhw4_mig1f_drive_todas.down.sql
--
-- MIG1f · Vuelve el tope de tres empresas.
alter table public.conta_drive_conexion alter column leer_solo set default 3;
update public.conta_drive_conexion set leer_solo = 3 where leer_solo is null;
