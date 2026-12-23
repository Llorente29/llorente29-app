-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee-lectura.sql
--
-- LECTURA del alta en bloque de ERP10. SOLO LEE. Solo recuentos y horas; provisional, no va a main.
select clave, valor from (
  -- quieta: lectura provisional
  select 1 o, 'todos pendiente' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente')::text valor
  union all
  select 2 o, 'todos en_curso' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_curso')::text valor
  union all
  select 3 o, 'todos en_prueba' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba')::text valor
  union all
  select 4 o, 'todos en_salida' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_salida')::text valor
  union all
  select 5 o, 'todos saltado' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado')::text valor
  union all
  select 6 o, 'todos fallo' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo')::text valor
  union all
  select 7 o, 'todos anulado' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'anulado')::text valor
  union all
  select 8 o, 'lotes esperando' clave, (select count(*) from public.conta_alta_bloque where estado = 'esperando')::text valor
  union all
  select 9 o, 'lotes en_marcha' clave, (select count(*) from public.conta_alta_bloque where estado = 'en_marcha')::text valor
  union all
  select 10 o, 'lotes frenado' clave, (select count(*) from public.conta_alta_bloque where estado = 'frenado')::text valor
  union all
  select 11 o, 'lotes acabado' clave, (select count(*) from public.conta_alta_bloque where estado = 'acabado')::text valor
  union all
  select 12 o, 'en prueba cuadra' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'cuadra')::text valor
  union all
  select 13 o, 'en prueba cuadra con 0 dif' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'cuadra' and coalesce(i.cuadre_diferencias, 0) = 0)::text valor
  union all
  select 14 o, 'en prueba no cuadra' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'no_cuadra')::text valor
  union all
  select 15 o, 'en prueba otro estado' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado not in ('cuadra', 'no_cuadra'))::text valor
  union all
  select 16 o, 'en prueba sin cuadrar' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado is null)::text valor
  union all
  select 17 o, 'sin cuadrar, su noche era hoy o antes' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado is null and i.noche_cuadre <= date '2026-12-23')::text valor
  union all
  select 18 o, 'sin cuadrar, su noche es la proxima' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado is null and i.noche_cuadre > date '2026-12-23')::text valor
  union all
  select 19 o, 'sin cuadrar, sin noche' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado is null and i.noche_cuadre is null)::text valor
  union all
  select 20 o, 'no cuadra con 1-5 dif' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'no_cuadra' and i.cuadre_diferencias between 1 and 5)::text valor
  union all
  select 21 o, 'no cuadra con 6-20 dif' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'no_cuadra' and i.cuadre_diferencias between 6 and 20)::text valor
  union all
  select 22 o, 'no cuadra con 21-100 dif' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'no_cuadra' and i.cuadre_diferencias between 21 and 100)::text valor
  union all
  select 23 o, 'no cuadra con 101-99999 dif' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'no_cuadra' and i.cuadre_diferencias between 101 and 99999)::text valor
  union all
  select 24 o, 'causa cuadre_casillas' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.causa ~ '^(cuadre_casillas)$')::text valor
  union all
  select 25 o, 'causa cuadre_recibida' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.causa ~ '^(cuadre_recibida)$')::text valor
  union all
  select 26 o, 'causa cuadre_emitida' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.causa ~ '^(cuadre_emitida)$')::text valor
  union all
  select 27 o, 'causa cuadre_sin_hacer' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.causa ~ '^(cuadre_sin_hacer)$')::text valor
  union all
  select 28 o, 'causa cuadre_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.causa ~ '^(cuadre_.*)$')::text valor
  union all
  select 29 o, 'cuadres de esta noche' clave, (select count(*) from public.conta_erp10_cuadre where origen = 'noche' and noche = date '2026-12-23')::text valor
  union all
  select 30 o, 'ultimo movimiento DDHHMM' clave, (select coalesce(to_char(max(actualizado_en) at time zone 'Europe/Madrid','DDHH24MI')::int, -1) from public.conta_alta_bloque_item)::text valor
  union all
  select 31 o, 'a medias vueltos a la cola' clave, (select count(*) from public.conta_alta_bloque_item i where i.pasos ? '_antes')::text valor
  union all
  select 32 o, 'a medias ya en prueba' clave, (select count(*) from public.conta_alta_bloque_item i where i.pasos ? '_antes' and i.estado = 'en_prueba')::text valor
) t order by o;
