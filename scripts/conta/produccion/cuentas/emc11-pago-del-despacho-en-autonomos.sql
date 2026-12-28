-- scripts/conta/produccion/cuentas/emc11-pago-del-despacho-en-autonomos.sql
--
-- EMC11 (0330) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Añade una tabla, tres funciones y un cron; al aplicarse no pone ningún pago: lo hace el cron después.
-- Sin nombres ni N.I.F.: solo cuentas.
with de as materialized (
  select e.emitida_id, g.cobro_fecha, i.total
    from public.conta_emitida_a_cliente e
    join public.customer_invoice i on i.id = e.emitida_id
    join public.supplier_invoice v on v.id = e.recibida_id and v.company_id = e.company_id
    join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = v.id
   where e.creado_en < timestamptz '2026-12-28 22:00:00+00' and v.invoice_date >= date '2026-10-01' and v.discarded_at is null
), dicho as materialized (
  select d.*, case when to_regprocedure('public._conta_emitida_como_se_cobro(uuid)') is not null then
      convert_from(decode((xpath('//r/text()', query_to_xml(format('select encode(convert_to(coalesce(public._conta_emitida_como_se_cobro(%L::uuid)::text, ''{}''), ''UTF8''), ''hex'') as r', d.emitida_id), false, true, '')))[1]::text, 'hex'), 'UTF8')::jsonb end r
    from de d
)
select clave, valor from (
  -- quieta: corte fijo por el día en que se enlazaron
  select 1 o, 'Del despacho, en los libros de autónomos' clave, count(*)::text valor from de
  union all
  -- quieta: corte fijo por el día en que se enlazaron, y al aplicarse no se pone ninguno
  select 2, 'De ellas, con su pago puesto', count(*)::text from de where cobro_fecha is not null
  union all
  -- quieta: corte fijo por el día en que se enlazaron
  select 3, 'Pago que consta en el despacho · ' || case when r is null then 'sin la regla' when r = '{}'::jsonb then 'ninguno que sume el total' else coalesce(r->>'medio', 'cobrada, sin medio') end, count(*)::text || ' · ' || coalesce(sum(total) filter (where r <> '{}'::jsonb), 0)::text from dicho group by 2
) x order by o, clave;
