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
  select 21 o, 'desde 07:15 causa traer_recibidas_57014' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(traer_recibidas_57014)$')::text valor
  union all
  select 22 o, 'desde 07:15 causa traer_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(traer_.*)$')::text valor
  union all
  select 23 o, 'desde 07:15 causa erp10_5xx' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(erp10_5xx)$')::text valor
  union all
  select 24 o, 'desde 07:15 causa erp10_tarde' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(erp10_tarde)$')::text valor
  union all
  select 25 o, 'desde 07:15 causa erp10_claves' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(erp10_claves)$')::text valor
  union all
  select 26 o, 'desde 07:15 causa cortada' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(cortada)$')::text valor
  union all
  select 27 o, 'desde 07:15 causa territorio' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(territorio)$')::text valor
  union all
  select 28 o, 'desde 07:15 causa propuesta_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(propuesta_.*)$')::text valor
  union all
  select 29 o, 'desde 07:15 causa cambio_desde_ok' clave, (select count(*) from public.conta_alta_bloque_item i where i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and i.causa ~ '^(cambio_desde_ok)$')::text valor
  union all
  select 30 o, 'pendiente con intentos' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.intentos > 0)::text valor
  union all
  select 31 o, 'fallos con empresa' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.company_id is not null)::text valor
  union all
  select 32 o, 'ultimo movimiento DDHHMM' clave, (select coalesce(to_char(max(actualizado_en) at time zone 'Europe/Madrid','DDHH24MI')::int, -1) from public.conta_alta_bloque_item)::text valor
  union all
  select 33 o, 'parada de hoy DDHHMM' clave, (select coalesce(to_char(max(parada_en) at time zone 'Europe/Madrid','DDHH24MI')::int, -1) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01')::text valor
  union all
  select 34 o, 'motivo conex' clave, (select count(*) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01' and parada_motivo ~* '(conex)')::text valor
  union all
  select 35 o, 'motivo lent/tarda/ms' clave, (select count(*) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01' and parada_motivo ~* '(lent|tarda|ms)')::text valor
  union all
  select 36 o, 'motivo cierre/esper' clave, (select count(*) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01' and parada_motivo ~* '(cierre|esper)')::text valor
  union all
  select 37 o, 'motivo ERP10/erp10/fall' clave, (select count(*) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01' and parada_motivo ~* '(ERP10|erp10|fall)')::text valor
  union all
  select 38 o, 'motivo pasajer' clave, (select count(*) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01' and parada_motivo ~* '(pasajer)')::text valor
  union all
  select 39 o, 'primer numero del motivo' clave, (select coalesce(max((regexp_match(parada_motivo, '[0-9]+'))[1]::int), -1) from public.conta_alta_bloque_prueba_dia where parada_en > timestamptz '2026-12-23 07:00:00+01')::text valor
  union all
  select 40 o, 'pendiente hoy sin recibidas' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and coalesce(i.pasos #>> '{recibidas,ok}', 'false') <> 'true')::text valor
  union all
  select 41 o, 'pendiente hoy sqlstate recibidas (base36)' clave, (select coalesce(max((select sum((strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', substr(upper(z.s), g, 1)) - 1) * (36 ^ (5 - g))::bigint)::bigint from generate_series(1, 5) g)), -1) from (select i.pasos #>> '{recibidas,sqlstate}' s from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01') z where length(z.s) = 5)::text valor
  union all
  select 42 o, 'pendiente hoy http recibidas' clave, (select coalesce(max((i.pasos #>> '{recibidas,http}')::int), -1) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01')::text valor
  union all
  select 43 o, 'pendiente hoy sin ingresos' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and coalesce(i.pasos #>> '{ingresos,ok}', 'false') <> 'true')::text valor
  union all
  select 44 o, 'pendiente hoy sqlstate ingresos (base36)' clave, (select coalesce(max((select sum((strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', substr(upper(z.s), g, 1)) - 1) * (36 ^ (5 - g))::bigint)::bigint from generate_series(1, 5) g)), -1) from (select i.pasos #>> '{ingresos,sqlstate}' s from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01') z where length(z.s) = 5)::text valor
  union all
  select 45 o, 'pendiente hoy http ingresos' clave, (select coalesce(max((i.pasos #>> '{ingresos,http}')::int), -1) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01')::text valor
  union all
  select 46 o, 'pendiente hoy sin bienes' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and coalesce(i.pasos #>> '{bienes,ok}', 'false') <> 'true')::text valor
  union all
  select 47 o, 'pendiente hoy sqlstate bienes (base36)' clave, (select coalesce(max((select sum((strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', substr(upper(z.s), g, 1)) - 1) * (36 ^ (5 - g))::bigint)::bigint from generate_series(1, 5) g)), -1) from (select i.pasos #>> '{bienes,sqlstate}' s from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01') z where length(z.s) = 5)::text valor
  union all
  select 48 o, 'pendiente hoy http bienes' clave, (select coalesce(max((i.pasos #>> '{bienes,http}')::int), -1) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01')::text valor
  union all
  select 49 o, 'fallo hoy sin recibidas' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and coalesce(i.pasos #>> '{recibidas,ok}', 'false') <> 'true')::text valor
  union all
  select 50 o, 'fallo hoy sqlstate recibidas (base36)' clave, (select coalesce(max((select sum((strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', substr(upper(z.s), g, 1)) - 1) * (36 ^ (5 - g))::bigint)::bigint from generate_series(1, 5) g)), -1) from (select i.pasos #>> '{recibidas,sqlstate}' s from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01') z where length(z.s) = 5)::text valor
  union all
  select 51 o, 'fallo hoy http recibidas' clave, (select coalesce(max((i.pasos #>> '{recibidas,http}')::int), -1) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01')::text valor
  union all
  select 52 o, 'fallo hoy sin ingresos' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and coalesce(i.pasos #>> '{ingresos,ok}', 'false') <> 'true')::text valor
  union all
  select 53 o, 'fallo hoy sqlstate ingresos (base36)' clave, (select coalesce(max((select sum((strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', substr(upper(z.s), g, 1)) - 1) * (36 ^ (5 - g))::bigint)::bigint from generate_series(1, 5) g)), -1) from (select i.pasos #>> '{ingresos,sqlstate}' s from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01') z where length(z.s) = 5)::text valor
  union all
  select 54 o, 'fallo hoy http ingresos' clave, (select coalesce(max((i.pasos #>> '{ingresos,http}')::int), -1) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01')::text valor
  union all
  select 55 o, 'fallo hoy sin bienes' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01' and coalesce(i.pasos #>> '{bienes,ok}', 'false') <> 'true')::text valor
  union all
  select 56 o, 'fallo hoy sqlstate bienes (base36)' clave, (select coalesce(max((select sum((strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', substr(upper(z.s), g, 1)) - 1) * (36 ^ (5 - g))::bigint)::bigint from generate_series(1, 5) g)), -1) from (select i.pasos #>> '{bienes,sqlstate}' s from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01') z where length(z.s) = 5)::text valor
  union all
  select 57 o, 'fallo hoy http bienes' clave, (select coalesce(max((i.pasos #>> '{bienes,http}')::int), -1) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.actualizado_en > timestamptz '2026-12-23 07:15:00+01')::text valor
) t order by o;
