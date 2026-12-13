-- REC1 · vuelta atrás de 20261213T1305: quita la función de traer de ERP10, el cargo del banco de las guardadas y la tabla
-- de lo traído. Lo que ya se trajo (las facturas, sus grupos guardados y los otros gastos) se queda en Sumied: deja de
-- saberse que vino de ERP10, y traerlo otra vez lo casaría con lo que ya está (las facturas) o chocaría por el número (los
-- otros gastos). Va DESPUÉS de la de la 1306 (que deja de escribir la columna).
drop function if exists public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, jsonb, boolean, text);
drop function if exists public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, boolean, text);
drop function if exists public._conta_rec1_contar(jsonb, text, text);
drop index if exists public.conta_estimacion_grupo_un_cargo;
alter table public.conta_estimacion_grupo drop column if exists cobro_movimiento_id;
drop table if exists public.conta_estimacion_erp10;
