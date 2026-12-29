-- scripts/conta/produccion/cuentas/facturas-del-despacho-que-faltan.sql
--
-- El PDF de lo emitido del mes (20261229T1500) y tres del despacho, una a una (20261229T1510) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo números (T11).
select clave, valor from (
  -- quieta: el catálogo; con la tanda pasa de 0 a 1
  select 1 o, 'conta_facturas_sin_pdf lleva las de «Facturar el mes»' clave, (position('guardada' in prosrc) > 0)::int::text valor from pg_proc where oid = 'public.conta_facturas_sin_pdf(integer)'::regprocedure
  union all
  -- quieta: las emitidas a esa hora (corte fijo); la tanda no envía ninguna
  select 2, 'De las 55 de lo cobrado sin factura, enviadas', (select count(*)::text from public.conta_factura_envio e join public.customer_invoice i on i.id = e.invoice_id
    where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.issued_at between '2026-12-29 13:20:00+00' and '2026-12-29 13:21:00+00')
  union all
  -- quieta: fila fija; de 0 a 1 (en staging, 0)
  select 3, 'La ficha vieja del 1057, unida a su código', (select count(*)::text from public.conta_union_codigo_mano u where u.party_ahora = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea' and u.deshecho_en is null)
  union all
  -- quieta: fila fija; de 0 a 1 (en staging, 0)
  select 4, 'La 2026/3/150, dicho que no es repetida', (select count(*)::text from public.supplier_invoice v where v.id = '87f9d101-64a8-4d5c-bc31-b261382e647b' and v.not_duplicate_confirmed_at is not null)
) x order by o;
