-- AUT1b · vuelta atrás de 20261213T1016: quita las dos funciones y las columnas que añade. Los números y los cobros
-- guardados se pierden; las facturas guardadas siguen guardadas (con su grupo y su actividad, como en el AUT1).
drop function if exists public.conta_estimacion_quitar_varias(uuid, text, uuid[]);
drop function if exists public.conta_estimacion_guardar_varias(uuid, text, jsonb, text);
drop function if exists public.conta_otro_guardar_entero(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, date, text, text);
drop function if exists public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text);
alter table public.conta_otro_movimiento drop column if exists cobro_datos;
alter table public.conta_otro_movimiento drop column if exists cobro_vence;
alter table public.conta_estimacion_grupo drop column if exists cobro_importe;
alter table public.conta_estimacion_grupo drop column if exists cobro_datos;
alter table public.conta_estimacion_grupo drop column if exists cobro_medio;
alter table public.conta_estimacion_grupo drop column if exists cobro_fecha;
alter table public.conta_estimacion_grupo drop column if exists cobro_vence;
alter table public.conta_estimacion_grupo drop column if exists numero;
