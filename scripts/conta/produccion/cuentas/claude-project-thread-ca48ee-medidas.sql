-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee-medidas.sql
--
-- PRUEBA DE DÍA DEL ALTA EN BLOQUE · POR QUÉ SE PARÓ (1600). SOLO LEE. Solo números: el registro los enseña por su posición, en este orden.
--   Lo que tocó la prueba (22/12, de 13:59 a 14:30). Quieta desde que se paró a las 14:09: el alta no corre hasta las 00:00.
with t as (
  select i.*, b.estado lote_estado from public.conta_alta_bloque_item i join public.conta_alta_bloque b on b.id = i.lote_id
   where i.creado_en < timestamptz '2026-12-22 13:00:00+01' and i.actualizado_en between timestamptz '2026-12-22 13:59:00+01' and timestamptz '2026-12-22 14:30:00+01'),
causas as (select * from unnest(array['erp10_tarde', 'erp10_5xx', 'erp10_claves', 'base_caida', 'cortada', 'erp10_repetidas', 'erp10_no_existe', 'cambio_desde_ok', 'ya_en_sumied', 'nif_en_cuenta']) with ordinality x(causa, n)),
estados as (select * from unnest(array['pendiente', 'en_curso', 'en_prueba', 'saltado', 'fallo']) with ordinality x(estado, n))
select clave, valor from (
  select 100 + e.n * 20 + c.n o, e.estado || ' · ' || c.causa clave, (select count(*) from t where t.estado = e.estado and t.causa = c.causa)::text valor from estados e cross join causas c
  union all
  select 300 + e.n, 'total ' || e.estado, (select count(*) from t where t.estado = e.estado)::text from estados e
  union all
  select 310, 'otra causa', (select count(*) from t where t.causa is not null and not exists (select 1 from causas c where c.causa = t.causa))::text
  union all
  -- quieta: un lote solo cambia de estado de noche, o a mano
  select 320, 'lotes frenados', (select count(*) from public.conta_alta_bloque where estado = 'frenado')::text
  union all
  -- quieta: un lote solo cambia de estado de noche, o a mano
  select 321, 'lotes en marcha', (select count(*) from public.conta_alta_bloque where estado in ('esperando', 'en_marcha'))::text
  union all
  select 330 + x.n, 'con causa ' || x.n || ' · ' || x.que, x.v from (
    select row_number() over (order by f.codigo, w.que) n, w.que, w.v from (select * from t where causa is not null and causa <> 'cambio_desde_ok' order by codigo limit 6) f
     cross join lateral (values ('a código', f.codigo), ('b movimientos', f.movimientos::text), ('c alta hecha', coalesce((f.pasos #>> '{alta,ok}')::boolean, false)::int::text),
       ('d recibidas hechas', coalesce((f.pasos #>> '{recibidas,ok}')::boolean, false)::int::text), ('e ingresos hechos', coalesce((f.pasos #>> '{ingresos,ok}')::boolean, false)::int::text),
       ('f intentos', f.intentos::text)) w(que, v)) x
) q order by o;
