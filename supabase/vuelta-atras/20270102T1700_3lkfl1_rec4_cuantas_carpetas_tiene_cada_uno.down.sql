-- supabase/vuelta-atras/20270102T1700_3lkfl1_rec4_cuantas_carpetas_tiene_cada_uno.down.sql
-- REC4 · quita la búsqueda de carpetas y lo que apuntó. En Drive no hay nada que deshacer: solo miraba. Con las funciones fuera, conta-drive-gastos sigue como antes.
set local lock_timeout = '5s';
drop function if exists public._conta_drive_mirada_numeros(uuid);
drop function if exists public._conta_drive_mirada_vistas(uuid, jsonb);
drop function if exists public._conta_drive_mirada_buscada(uuid, jsonb, jsonb, text);
drop function if exists public._conta_drive_mirada_tomar(integer);
drop table if exists public.conta_drive_vista;
drop table if exists public.conta_drive_mirada;
