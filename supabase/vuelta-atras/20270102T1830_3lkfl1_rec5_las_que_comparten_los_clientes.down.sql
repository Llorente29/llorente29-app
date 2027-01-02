-- supabase/vuelta-atras/20270102T1830_3lkfl1_rec5_las_que_comparten_los_clientes.down.sql
-- REC5 · quita la búsqueda y lo que apuntó. En Drive no hay nada que deshacer: solo miraba. Con las funciones fuera, conta-drive-gastos sigue como antes.
set local lock_timeout = '5s';
drop function if exists public._conta_drive_compartidas_numeros(uuid);
drop function if exists public._conta_drive_compartidas_vistas(uuid, jsonb);
drop function if exists public._conta_drive_compartidas_fallo(uuid, text);
drop function if exists public._conta_drive_compartidas_guardar(uuid, boolean, jsonb);
drop function if exists public._conta_drive_compartidas_tomar(integer);
drop table if exists public.conta_drive_compartida;
drop table if exists public.conta_drive_compartida_busca;
