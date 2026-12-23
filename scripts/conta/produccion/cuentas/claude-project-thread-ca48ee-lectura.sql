-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee-lectura.sql
--
-- LECTURA del alta en bloque de ERP10. SOLO LEE. Solo recuentos y horas; provisional, no va a main.
select clave, valor from (
  -- quieta: lectura provisional
  select 1 o, 'lotes' clave, (select count(*) from public.conta_alta_bloque)::text valor
  union all
  select 2 o, 'lotes esperando' clave, (select count(*) from public.conta_alta_bloque where estado = 'esperando')::text valor
  union all
  select 3 o, 'lotes en_marcha' clave, (select count(*) from public.conta_alta_bloque where estado = 'en_marcha')::text valor
  union all
  select 4 o, 'lotes frenado' clave, (select count(*) from public.conta_alta_bloque where estado = 'frenado')::text valor
  union all
  select 5 o, 'lotes acabado' clave, (select count(*) from public.conta_alta_bloque where estado = 'acabado')::text valor
  union all
  select 6 o, 'lotes anulado' clave, (select count(*) from public.conta_alta_bloque where estado = 'anulado')::text valor
  union all
  select 7 o, 'todos pendiente' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente')::text valor
  union all
  select 8 o, 'todos en_curso' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_curso')::text valor
  union all
  select 9 o, 'todos en_prueba' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba')::text valor
  union all
  select 10 o, 'todos en_salida' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_salida')::text valor
  union all
  select 11 o, 'todos saltado' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado')::text valor
  union all
  select 12 o, 'todos fallo' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo')::text valor
  union all
  select 13 o, 'todos anulado' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'anulado')::text valor
  union all
  select 14 o, 'último lote pendiente' clave, (select count(*) from public.conta_alta_bloque_item i where i.lote_id = (select id from public.conta_alta_bloque order by creado_en desc limit 1) and i.estado = 'pendiente')::text valor
  union all
  select 15 o, 'último lote en_curso' clave, (select count(*) from public.conta_alta_bloque_item i where i.lote_id = (select id from public.conta_alta_bloque order by creado_en desc limit 1) and i.estado = 'en_curso')::text valor
  union all
  select 16 o, 'último lote en_prueba' clave, (select count(*) from public.conta_alta_bloque_item i where i.lote_id = (select id from public.conta_alta_bloque order by creado_en desc limit 1) and i.estado = 'en_prueba')::text valor
  union all
  select 17 o, 'último lote en_salida' clave, (select count(*) from public.conta_alta_bloque_item i where i.lote_id = (select id from public.conta_alta_bloque order by creado_en desc limit 1) and i.estado = 'en_salida')::text valor
  union all
  select 18 o, 'último lote saltado' clave, (select count(*) from public.conta_alta_bloque_item i where i.lote_id = (select id from public.conta_alta_bloque order by creado_en desc limit 1) and i.estado = 'saltado')::text valor
  union all
  select 19 o, 'último lote fallo' clave, (select count(*) from public.conta_alta_bloque_item i where i.lote_id = (select id from public.conta_alta_bloque order by creado_en desc limit 1) and i.estado = 'fallo')::text valor
  union all
  select 20 o, 'último lote anulado' clave, (select count(*) from public.conta_alta_bloque_item i where i.lote_id = (select id from public.conta_alta_bloque order by creado_en desc limit 1) and i.estado = 'anulado')::text valor
  union all
  select 21 o, 'fallo territorio' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(territorio)$')::text valor
  union all
  select 22 o, 'fallo ya_en_sumied' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(ya_en_sumied)$')::text valor
  union all
  select 23 o, 'fallo nif_en_cuenta' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(nif_en_cuenta)$')::text valor
  union all
  select 24 o, 'fallo modulos' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(modulos)$')::text valor
  union all
  select 25 o, 'fallo modalidad_600k' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(modalidad_600k)$')::text valor
  union all
  select 26 o, 'fallo cambio_desde_ok' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(cambio_desde_ok)$')::text valor
  union all
  select 27 o, 'fallo erp10_5xx' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(erp10_5xx)$')::text valor
  union all
  select 28 o, 'fallo erp10_tarde' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(erp10_tarde)$')::text valor
  union all
  select 29 o, 'fallo erp10_claves' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(erp10_claves)$')::text valor
  union all
  select 30 o, 'fallo erp10_repetidas' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(erp10_repetidas)$')::text valor
  union all
  select 31 o, 'fallo erp10_no_existe' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(erp10_no_existe)$')::text valor
  union all
  select 32 o, 'fallo cortada' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(cortada)$')::text valor
  union all
  select 33 o, 'fallo base_caida' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(base_caida)$')::text valor
  union all
  select 34 o, 'fallo propuesta_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(propuesta_.*)$')::text valor
  union all
  select 35 o, 'fallo alta_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(alta_.*)$')::text valor
  union all
  select 36 o, 'fallo traer_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(traer_.*)$')::text valor
  union all
  select 37 o, 'fallo cuadre_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.causa ~ '^(cuadre_.*)$')::text valor
  union all
  select 38 o, 'saltado territorio' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(territorio)$')::text valor
  union all
  select 39 o, 'saltado ya_en_sumied' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(ya_en_sumied)$')::text valor
  union all
  select 40 o, 'saltado nif_en_cuenta' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(nif_en_cuenta)$')::text valor
  union all
  select 41 o, 'saltado modulos' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(modulos)$')::text valor
  union all
  select 42 o, 'saltado modalidad_600k' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(modalidad_600k)$')::text valor
  union all
  select 43 o, 'saltado cambio_desde_ok' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(cambio_desde_ok)$')::text valor
  union all
  select 44 o, 'saltado erp10_5xx' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(erp10_5xx)$')::text valor
  union all
  select 45 o, 'saltado erp10_tarde' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(erp10_tarde)$')::text valor
  union all
  select 46 o, 'saltado erp10_claves' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(erp10_claves)$')::text valor
  union all
  select 47 o, 'saltado erp10_repetidas' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(erp10_repetidas)$')::text valor
  union all
  select 48 o, 'saltado erp10_no_existe' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(erp10_no_existe)$')::text valor
  union all
  select 49 o, 'saltado cortada' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(cortada)$')::text valor
  union all
  select 50 o, 'saltado base_caida' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(base_caida)$')::text valor
  union all
  select 51 o, 'saltado propuesta_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(propuesta_.*)$')::text valor
  union all
  select 52 o, 'saltado alta_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(alta_.*)$')::text valor
  union all
  select 53 o, 'saltado traer_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(traer_.*)$')::text valor
  union all
  select 54 o, 'saltado cuadre_.*' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'saltado' and i.causa ~ '^(cuadre_.*)$')::text valor
  union all
  select 55 o, 'último lote creado (DDHHMM)' clave, (select to_char(max(creado_en) at time zone 'Europe/Madrid','DDHH24MI')::int from public.conta_alta_bloque)::text valor
  union all
  select 56 o, 'último movimiento (DDHHMM)' clave, (select to_char(max(actualizado_en) at time zone 'Europe/Madrid','DDHH24MI')::int from public.conta_alta_bloque_item)::text valor
  union all
  select 57 o, 'último en prueba con alta (DDHHMM)' clave, (select to_char(max(alta_en) at time zone 'Europe/Madrid','DDHH24MI')::int from public.conta_alta_bloque_item)::text valor
  union all
  select 58 o, 'autónomos distintos subidos' clave, (select count(distinct i.codigo) from public.conta_alta_bloque_item i where i.estado in ('en_prueba','en_salida'))::text valor
  union all
  select 59 o, 'autónomos distintos nunca subidos con empresa a medias' clave, (select count(distinct i.codigo) from public.conta_alta_bloque_item i where i.estado = 'fallo' and i.company_id is not null and not exists (select 1 from public.conta_alta_bloque_item j where j.codigo = i.codigo and j.account_id = i.account_id and j.estado in ('en_prueba','en_salida')))::text valor
  union all
  select 60 o, 'distintos saltados sin subir' clave, (select count(distinct i.codigo) from public.conta_alta_bloque_item i where i.estado = 'saltado' and not exists (select 1 from public.conta_alta_bloque_item j where j.codigo = i.codigo and j.account_id = i.account_id and j.estado in ('en_prueba','en_salida','pendiente','en_curso')))::text valor
  union all
  select 61 o, 'distintos con fallo sin subir' clave, (select count(distinct i.codigo) from public.conta_alta_bloque_item i where i.estado = 'fallo' and not exists (select 1 from public.conta_alta_bloque_item j where j.codigo = i.codigo and j.account_id = i.account_id and j.estado in ('en_prueba','en_salida','pendiente','en_curso')))::text valor
  union all
  select 62 o, 'en prueba · cuadra' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'cuadra')::text valor
  union all
  select 63 o, 'en prueba · no cuadra' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado = 'no_cuadra')::text valor
  union all
  select 64 o, 'en prueba · otro resultado' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado is not null and i.cuadre_estado not in ('cuadra','no_cuadra'))::text valor
  union all
  select 65 o, 'en prueba · sin cuadrar aún' clave, (select count(*) from public.conta_alta_bloque_item i where i.estado = 'en_prueba' and i.cuadre_estado is null)::text valor
  union all
  select 66 o, 'freno del último lote frenado: es erp10_5xx' clave, (select count(*) from public.conta_alta_bloque where estado = 'frenado' and frenado_causa = 'erp10_5xx')::text valor
  union all
  select 67 o, 'freno: traer' clave, (select count(*) from public.conta_alta_bloque where estado = 'frenado' and frenado_causa ~ '^traer_')::text valor
  union all
  select 68 o, 'frenado en (DDHHMM)' clave, (select coalesce(to_char(max(frenado_en) at time zone 'Europe/Madrid','DDHH24MI')::int,-1) from public.conta_alta_bloque)::text valor
) t order by o;
