-- scripts/conta/produccion/cuentas/r23u-serie3-y-revision.sql
--
-- R23u · 0610 y 0615 · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo códigos y
-- números (T11).
--   1. Las revisiones de noviembre de QBO de la serie 3: vivas «bien» · vivas al decidir · sustituidas, y la huella de las vivas.
--      La 0615 escribe las al decidir; la vuelta atrás las quita.
--   2. Las líneas mandadas de noviembre (vivas): no cambian.
--   3. Las revisiones de la serie 1 de noviembre: no cambian (la huella de las vivas).
select clave, valor from (
  -- quieta: fuera de la tanda (la 0615 escribe las revisadas al decidir de la serie 3 y la vuelta atrás las quita), solo escriben
  -- aquí «Está bien» y las decisiones de una persona en «Facturar el mes», que nadie pulsa durante el ensayo (minutos)
  select 1 o, 'Revisiones de la serie 3 de noviembre de QBO · bien vivas · al decidir vivas · sustituidas · huella de las vivas' clave,
    (select count(*) filter (where sustituido_at is null and estado = 'bien') || ' · ' || count(*) filter (where sustituido_at is null and por_decision is not null)
            || ' · ' || count(*) filter (where sustituido_at is not null)
            || ' · ' || coalesce(md5(string_agg(serie || '/' || cliente || ':' || total || ':' || estado, '|' order by serie, cliente) filter (where sustituido_at is null)), '-')
       from public.conta_factura_revision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = '2026-11-01' and serie = '3') valor
  union all
  -- quieta: como la 1 (la 0612 quita las marcas sin decisión de una persona de todas las series; su vuelta atrás las devuelve)
  select 4, 'Revisiones vivas al decidir de noviembre de QBO, todas las series · cuántas · cuáles',
    (select count(*) || ' · ' || coalesce(string_agg(serie || '/' || cliente || '@' || coalesce(to_char(decision_at, 'YYYY-MM-DD"T"HH24:MI'), '-'), ' ' order by serie, cliente), '-')
       from public.conta_factura_revision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = '2026-11-01' and sustituido_at is null and por_decision is not null)
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 2, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada'))
  union all
  -- quieta: la tanda no escribe en la serie 1; solo «Está bien» y las decisiones de una persona, que nadie pulsa durante el ensayo
  select 3, 'Revisiones vivas de la serie 1 de noviembre de QBO · cuántas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(cliente || ':' || total || ':' || estado, '|' order by cliente)), '-')
       from public.conta_factura_revision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = '2026-11-01' and serie = '1' and sustituido_at is null)
) q order by o, clave;
