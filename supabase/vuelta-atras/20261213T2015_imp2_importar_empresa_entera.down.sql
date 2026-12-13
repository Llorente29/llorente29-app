-- IMP2 · vuelta atrás de 20261213T2015: fuera las tres funciones nuevas y la tabla de las emitidas traídas; el CHECK de
-- conta_estimacion_erp10.tipo vuelve a recibida y otro_gasto. Antes, se quitan de conta_estimacion_erp10 las filas de los dos
-- tipos nuevos (si no, el CHECK de antes no entra). Lo traído como otro ingreso (conta_otro_movimiento) se queda en Sumied,
-- sin saberse que vino de ERP10; las emitidas traídas se van con su tabla.
drop function if exists public.conta_importar_empresa_erp10_comprobar(uuid);
drop function if exists public.conta_estimacion_traer_erp10_ingresos(uuid, jsonb, jsonb, jsonb, boolean, text);
drop function if exists public.conta_importar_empresa_erp10_actividades(uuid, jsonb);
delete from public.conta_estimacion_erp10 where tipo in ('emitida', 'otro_ingreso');
alter table public.conta_estimacion_erp10 drop constraint if exists conta_estimacion_erp10_tipo_check;
alter table public.conta_estimacion_erp10 add constraint conta_estimacion_erp10_tipo_check check (tipo in ('recibida', 'otro_gasto'));
drop table if exists public.conta_estimacion_emitida;
