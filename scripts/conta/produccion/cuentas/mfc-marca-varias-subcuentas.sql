-- scripts/conta/produccion/cuentas/mfc-marca-varias-subcuentas.sql
--
-- MFC · Una marca con varias subcuentas de ventas (1130 y 1131) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no toca ningún apunte: lo que cambia es la LECTURA. Se mide, en la empresa medida (por id, regla 9), octubre
-- de 2026 en la analítica por marca del informe (conta_informe_cliente): los ingresos de la marca de la 70000011 y los
-- de «sin marca» (Sin asignar). Antes 12231.10 y 44911.80; después 17745.82 y 39397.08 (la 70000012, 5.594,59, y la
-- 70800012, −79,87, pasan a la marca). Y que los apuntes no se mueven: cuántos apuntes de la empresa hay sin marca y
-- cuántos validados, con corte fijo (lo creado antes del 08/12/2026 a las 00:00 de Madrid).
-- Sin la empresa (staging), el informe no se pide (diría «No ves esa empresa»): las dos cifras salen 0.
with inf as (
  select case when exists (select 1 from public.company where id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and created_at < timestamptz '2026-12-08 00:00:00+01')
              then public.conta_informe_cliente('658728c0-fcd7-46ef-a860-d4e5e6eb21d9', date '2026-10-01') -> 'analitica' -> 'por_marca'
              else '[]'::jsonb end as m
)
select clave, valor from (
  select 1 o, 'empresa 658728c0 · octubre 2026 · ingresos de la marca 99dff23e' clave,
         coalesce((select f ->> 'ingresos' from inf, jsonb_array_elements(inf.m) f where f ->> 'id' = '99dff23e-98a8-46ab-af54-0cc19d036b72'), '0') valor
  union all
  select 2, 'empresa 658728c0 · octubre 2026 · ingresos sin marca',
         coalesce((select f ->> 'ingresos' from inf, jsonb_array_elements(inf.m) f where f ->> 'tipo' = 'sin_asignar'), '0')
  union all
  select 3, 'empresa 658728c0 · apuntes sin marca (corte 08/12)', count(*)::text
    from public.journal_line l where l.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and l.brand_id is null
     and l.created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 4, 'empresa 658728c0 · asientos validados (corte 08/12)', count(*)::text
    from public.journal_entry e where e.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and e.status = 'validado'
     and e.created_at < timestamptz '2026-12-08 00:00:00+01'
) t order by o, clave;
