-- scripts/conta/produccion/cuentas/a17c-revision-54-serie-3.sql
--
-- A17c (0600) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, códigos y números (T11).
--   1. Revisiones vivas de noviembre por serie y estado: cuántas · céntimos. Medido el 03/12: serie 1 bien 204 · 2599181;
--      serie 3 bien 11 · 50820. Con la tanda: serie 3 bien 10 · 48400; la serie 1, igual.
--   2. La serie 3 del 54: revisiones vivas (cuántas · estado) · sustituidas por la A17c (1 → 0 vivas, 1 sustituida).
--   3. Correcciones de noviembre (cuántas · huella), lo mandado a Cegid de noviembre y los vistos buenos: no cambian.
select clave, valor from (
  -- quieta: solo la escriben la tanda y «Revisar las facturas», que nadie pulsa durante el ensayo ni el real
  select 1 o, 'Revisiones vivas de noviembre · serie/estado: cuántas · céntimos' clave,
    coalesce((select string_agg(serie || '/' || estado || ': ' || n || ' · ' || c, '; ' order by serie, estado)
       from (select serie, estado, count(*) n, sum(round(total * 100))::bigint c from public.conta_factura_revision
              where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01' and sustituido_at is null group by 1, 2) x), 'ninguna') valor
  union all
  -- quieta: como la 1
  select 2, 'Serie 3 del 54 · vivas (cuántas · estado) · sustituidas por la A17c',
    (select count(*) filter (where sustituido_at is null) || ' · ' || coalesce(string_agg(estado, ',') filter (where sustituido_at is null), '-') || ' · '
            || count(*) filter (where sustituido_por like '%(tanda A17c)')
       from public.conta_factura_revision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01' and serie = '3' and cliente = 54)
  union all
  -- quieta: solo las escriben la pantalla y las tandas, que nadie pulsa en el ensayo
  select 3, 'Correcciones de noviembre · cuántas · huella',
    (select count(*) || ' · ' || coalesce(md5(string_agg(id::text || '=' || coalesce(deshecho_at::text, '-'), '|' order by id)), '-')
       from public.conta_factura_correccion where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01')
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 4, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada'))
  union all
  -- quieta: solo los escribe «Todo correcto», que nadie pulsa durante el ensayo ni el real
  select 5, 'Vistos buenos vivos de noviembre · serie: facturas · total',
    coalesce((select string_agg(serie || ': ' || facturas || ' · ' || total, '; ' order by serie) from public.conta_factura_visto_bueno
               where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01' and sustituido_at is null), 'ninguno')
) q order by o;
