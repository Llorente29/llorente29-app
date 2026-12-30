-- GDP1 · la vuelta atrás: fuera lo que añadió la 2200 (solo tablas y funciones nuevas; ninguna fila de otra tabla cambió).
drop function if exists public.conta_drive_remitentes(uuid);
drop function if exists public.conta_drive_remitente_guardar(uuid, uuid, text, date, boolean, text, text);
drop function if exists public.conta_drive_remitente_quitar(uuid, uuid);
drop function if exists public._conta_drive_remitentes_activos(uuid);
drop function if exists public._conta_drive_proveedor_buzones(uuid);
drop function if exists public._conta_drive_proveedor_vistos(uuid, text[]);
drop function if exists public._conta_drive_proveedor_hecho(uuid, uuid, text, text, integer, integer, text, text, uuid[]);
drop function if exists public._conta_drive_proveedor_forzadas(uuid, text[]);
drop function if exists public.conta_drive_proveedor_a_revisar(uuid);
drop function if exists public.conta_drive_proveedor_asignar(uuid, uuid, text, uuid);
drop table if exists public.conta_drive_proveedor_correo;
drop table if exists public.conta_drive_remitente;
