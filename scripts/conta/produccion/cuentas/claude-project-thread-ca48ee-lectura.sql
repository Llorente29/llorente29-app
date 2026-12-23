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
  select 4 o, 'todos saltado' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado')::text valor
  union all
  select 5 o, 'todos fallo' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo')::text valor
  union all
  select 6 o, 'a medias pendiente' clave, (select count(*) from public.conta_alta_bloque_item i where i.pasos ? '_antes' and i.estado = 'pendiente')::text valor
  union all
  select 7 o, 'a medias en_curso' clave, (select count(*) from public.conta_alta_bloque_item i where i.pasos ? '_antes' and i.estado = 'en_curso')::text valor
  union all
  select 8 o, 'a medias en_prueba' clave, (select count(*) from public.conta_alta_bloque_item i where i.pasos ? '_antes' and i.estado = 'en_prueba')::text valor
  union all
  select 9 o, 'a medias saltado' clave, (select count(*) from public.conta_alta_bloque_item i where i.pasos ? '_antes' and i.estado = 'saltado')::text valor
  union all
  select 10 o, 'a medias fallo' clave, (select count(*) from public.conta_alta_bloque_item i where i.pasos ? '_antes' and i.estado = 'fallo')::text valor
  union all
  select 11 o, 'lotes esperando' clave, (select count(*) from public.conta_alta_bloque where estado = 'esperando')::text valor
  union all
  select 12 o, 'lotes en_marcha' clave, (select count(*) from public.conta_alta_bloque where estado = 'en_marcha')::text valor
  union all
  select 13 o, 'lotes frenado' clave, (select count(*) from public.conta_alta_bloque where estado = 'frenado')::text valor
  union all
  select 14 o, 'lotes acabado' clave, (select count(*) from public.conta_alta_bloque where estado = 'acabado')::text valor
  union all
  select 15 o, 'tocados desde las 07:15' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01')::text valor
  union all
  select 16 o, 'desde 07:15 pendiente' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.estado = 'pendiente')::text valor
  union all
  select 17 o, 'desde 07:15 en_curso' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.estado = 'en_curso')::text valor
  union all
  select 18 o, 'desde 07:15 en_prueba' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.estado = 'en_prueba')::text valor
  union all
  select 19 o, 'desde 07:15 saltado' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.estado = 'saltado')::text valor
  union all
  select 20 o, 'desde 07:15 fallo' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.estado = 'fallo')::text valor
  union all
  select 21 o, 'desde 07:15 causa traer_recibidas_57014' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(traer_recibidas_57014)\$')::text valor
  union all
  select 22 o, 'desde 07:15 causa traer_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(traer_.*)\$')::text valor
  union all
  select 23 o, 'desde 07:15 causa erp10_5xx' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(erp10_5xx)\$')::text valor
  union all
  select 24 o, 'desde 07:15 causa erp10_tarde' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(erp10_tarde)\$')::text valor
  union all
  select 25 o, 'desde 07:15 causa erp10_claves' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(erp10_claves)\$')::text valor
  union all
  select 26 o, 'desde 07:15 causa cortada' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(cortada)\$')::text valor
  union all
  select 27 o, 'desde 07:15 causa territorio' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(territorio)\$')::text valor
  union all
  select 28 o, 'desde 07:15 causa propuesta_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(propuesta_.*)\$')::text valor
  union all
  select 29 o, 'desde 07:15 causa cambio_desde_ok' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(cambio_desde_ok)\$')::text valor
  union all
  select 30 o, 'pendiente con intentos' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.intentos > 0)::text valor
  union all
  select 31 o, 'fallos con empresa' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.company_id is not null)::text valor
  union all
  select 32 o, 'ultimo movimiento DDHHMM' clave, (select coalesce(to_char(max(actualizado_en) at time zone 'Europe/Madrid','DDHH24MI')::int, -1) from public.conta_alta_bloque_item)::text valor
  union all
  select 33 o, 'parada de hoy DDHHMM' clave, (select coalesce(to_char(max(parada_en) at time zone 'Europe/Madrid','DDHH24MI')::int, -1) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01')::text valor
) t order by o;
