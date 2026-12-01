-- scripts/conta/produccion/cuentas/r23r-revisada-al-decidir.sql
--
-- R23r · 2340 y 2345 · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo códigos y
-- números (T11).
--   1. Las revisiones de noviembre de QBO: vivas «bien» · vivas al decidir · con error · sustituidas, y la huella de las
--      vivas (cliente:total:estado). La 2345 escribe las al decidir (y sustituye las de antes); la vuelta atrás las devuelve.
--   2. Las facturas de noviembre (líneas vivas por serie y cliente) que faltan por revisar: sin revisión viva o revisada con
--      otro total, y sus códigos.
--   3. Las líneas mandadas de noviembre (vivas): no cambian.
select clave, valor from (
  -- quieta: fuera de la tanda (la 2345 escribe las revisadas al decidir y la vuelta atrás las quita), solo escriben aquí «Está
  -- bien» y las decisiones de una persona en «Facturar el mes» (disparadores de la 2340), que nadie pulsa durante el ensayo (minutos)
  select 1 o, 'Revisiones de noviembre de QBO · bien vivas · al decidir vivas · error vivas · sustituidas · huella de las vivas' clave,
    (select count(*) filter (where sustituido_at is null and estado = 'bien') || ' · ' || count(*) filter (where sustituido_at is null and to_jsonb(conta_factura_revision)->>'por_decision' is not null)
            || ' · ' || count(*) filter (where sustituido_at is null and estado = 'error') || ' · ' || count(*) filter (where sustituido_at is not null)
            || ' · ' || coalesce(md5(string_agg(serie || '/' || cliente || ':' || total || ':' || estado, '|' order by serie, cliente) filter (where sustituido_at is null)), '-')
       from public.conta_factura_revision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = '2026-11-01') valor
  union all
  -- quieta: como la 1; y las líneas mandadas solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa
  -- durante el ensayo
  select 2, 'Facturas de noviembre que faltan por revisar · cuántas · cuáles',
    (select count(*) || ' · ' || coalesce(string_agg(f.serie || '/' || f.cliente, ' ' order by f.serie, f.cliente), '-')
       from (select i.serie, i.cliente, sum(i.total) total from public.conta_cegid_incidencia i
              where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada')
              group by 1, 2) f
       left join public.conta_factura_revision r on r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-11-01' and r.serie = f.serie
            and r.cliente = f.cliente and r.sustituido_at is null
      where r.id is null or (r.estado = 'bien' and r.total <> f.total))
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 3, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada'))
) q order by o, clave;
