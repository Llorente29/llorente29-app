-- scripts/conta/produccion/cuentas/facturas-del-despacho-que-faltan.sql
--
-- El PDF de lo emitido del mes (20261229T1500) y tres del despacho, una a una (20261229T1510) y las cuotas que pagan los ingresos ya facturados (20261229T1520) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo números (T11).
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
  union all
  -- quieta: 9 ingresos fijos; de 7 a 20 (en staging, 0). Si la pasada del banco de QBO corre antes, sale de menos de 7
  select 5, 'Cuotas devueltas que pagan los 9 ingresos facturados', (select count(*)::text from public.conta_banco_cobro_recibo r where r.movement_id in ('6c07f440-6147-4b6d-8049-83e0d9a1b950',
    '3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92', '078b3632-c19c-4b5c-8f78-9a4e2717419f', '9239742e-3dd6-4280-bdcc-68a97c3642ae', 'a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3', '431d68f9-4635-4ff3-80fa-1ac41ee19861',
    '78f0223e-dc07-4e4f-a81f-96efd16440ad', 'b6d4bd3b-f722-4e42-9162-1d4f4f15e398', 'adaab203-0c81-492c-aae4-bbcc54fad86a'))
) x order by o;
