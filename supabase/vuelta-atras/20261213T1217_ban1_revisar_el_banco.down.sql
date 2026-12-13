-- BAN1 · vuelta atrás de 20261213T1217: quita las funciones y las tres tablas que añade. Lo que se aprobó desde el banco
-- sigue en el libro (los otros gastos / ingresos y las recibidas guardadas son de las tablas de siempre); se pierde la
-- revisión de cada movimiento, las reglas del banco de estimación y los correos preparados.
drop function if exists public.conta_banco_est_contador(uuid, date, date);
drop function if exists public.conta_banco_est_regla_cambiar(uuid, uuid, text, numeric);
drop function if exists public.conta_banco_est_regla_guardar(uuid, jsonb, text);
drop function if exists public.conta_banco_est_deshacer(uuid, uuid, uuid[]);
drop function if exists public.conta_banco_est_procesar(uuid, jsonb, jsonb, text);
drop function if exists public.conta_banco_est_pasada(uuid, date, date);
drop function if exists public._conta_banco_est_texto_regla(public.conta_banco_regla_est);
drop function if exists public._conta_banco_est_regla_de(public.bank_movement);
drop function if exists public._conta_banco_est_en_margen(public.conta_banco_regla_est, numeric);
drop function if exists public._conta_banco_est_al_libro(uuid, public.bank_movement, text, text, uuid, text, text, text);
drop function if exists public._conta_banco_est_cuenta(uuid);
drop function if exists public._conta_banco_est_eur(numeric);
drop table if exists public.conta_banco_revision;
drop table if exists public.conta_banco_peticion;
drop table if exists public.conta_banco_regla_est;
