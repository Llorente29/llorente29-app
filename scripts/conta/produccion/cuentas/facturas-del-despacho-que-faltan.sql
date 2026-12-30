-- scripts/conta/produccion/cuentas/facturas-del-despacho-que-faltan.sql
--
-- El PDF de lo emitido del mes (20261229T1500) y tres del despacho, una a una (20261229T1510) y las cuotas que pagan los ingresos ya facturados (20261229T1520), el IVA al gasto de este año (20261229T1830), las dos del despacho con el suyo (20261229T1930) y los ocho envíos de QBO (20261230T0045) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo números (T11).
select clave, valor from (
  -- quieta: el catálogo; con la tanda pasa de 0 a 1
  select 1 o, 'conta_facturas_sin_pdf lleva las de «Facturar el mes»' clave, (position('guardada' in prosrc) > 0)::int::text valor from pg_proc where oid = to_regprocedure('public.conta_facturas_sin_pdf(integer)')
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
  -- quieta: 7 ingresos fijos; de 5 a 18 (en staging, 0). Si la pasada del banco de QBO corre antes, sale de menos de 5
  select 5, 'Cuotas devueltas que pagan los 7 ingresos facturados', (select count(*)::text from public.conta_banco_cobro_recibo r where r.movement_id in ('6c07f440-6147-4b6d-8049-83e0d9a1b950',
    '3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92', '9239742e-3dd6-4280-bdcc-68a97c3642ae', 'a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3',
    '78f0223e-dc07-4e4f-a81f-96efd16440ad', 'b6d4bd3b-f722-4e42-9162-1d4f4f15e398', 'adaab203-0c81-492c-aae4-bbcc54fad86a'))
  union all
  -- quieta: el catálogo; con la 20261229T1830 pasa de 0 a 1
  select 6, 'Quién se deduce el IVA, por su año', (select (position('El que este año se lo deduce todo' in prosrc) > 0)::int::text from pg_proc where oid = to_regprocedure('public._conta_estimacion_recibida_segura(uuid)'))
  union all
  -- quieta: dos filas fijas; de 0 a 2 (en staging, 0)
  select 7, 'De las dos del despacho, con su IVA al gasto como en Cegid', (select count(*)::text from public.conta_estimacion_erp10 x join public.conta_estimacion_erp10_tipo t on t.company_id = x.company_id and t.ejercicio = x.ejercicio and t.actividad = x.actividad and t.numero = x.numero
    where x.tipo = 'recibida' and x.documento_id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8') and t.gasto = 72.60 and t.iva_gasto = 12.60)
  union all
  -- quieta: ocho envíos por su id, y la cola no coge los de tres intentos: solo los suelta esta tanda (de 8 a 0; en staging, 0)
  select 8, 'De los ocho envíos de QBO, parados tras tres intentos', (select count(*)::text from public.conta_erp10_envio v where v.estado = 'no_pudo' and v.intentos >= 3
    and v.id in ('e8c7752b-42b7-4080-943b-8631e711b9c8', '971f5ada-fbef-46d2-b74b-9a808966957f', 'a7a7b2b3-e179-4602-86d3-f5e06bbc764e', 'f05c3445-c1cc-4463-af91-b4478664061f',
                 '7c471953-29f1-4949-9dca-e7315e115e31', '6251b626-7f57-44e1-82d9-cd9b8796aff7', '0e7d637f-b508-4717-9b08-574552cce6c4', '99658099-0229-443a-81c5-6f9f485ec753'))
) x order by o;
