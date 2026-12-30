-- scripts/conta/produccion/cuentas/cuatro-del-despacho-nqf35m.sql
--
-- LO QUE CUENTA LA TANDA (1820), antes y después. SOLO LEE. Al aplicarse no apunta nada: lo hacen los procesos de siempre, después. Sin nombres ni N.I.F.
with f(n, id) as (values ('2026/1/2519 · 834', 'e1d8af61-c58c-43ce-8e83-05f796e1247f'::uuid), ('2026/2/37 · 1201', '28420eb5-4071-4393-8410-e3b715ee7ba9'), ('2026/1/2746 · 1044', 'e6fc3f08-d677-4012-b91b-d118730c3fd9')),
dicho as (
  select f.n, case f.n when '2026/1/2519 · 834' then public._conta_del_despacho_segura(f.id) when '2026/2/37 · 1201' then public._conta_estimacion_recibida_segura(f.id) else public._conta_factura_segura(f.id) end r from f
)
select clave, valor from (
  select 1 o, 'La ' || n clave, case when coalesce((r->>'seguro')::boolean, (r->>'segura')::boolean, false) then concat_ws(' ', 'se apunta sola:', r->>'gasto', r->>'grupo', r->>'sup_cta', r->>'suplidos', r->>'proveedor') else 'no: ' || (r->>'motivo') end valor from dicho
  union all
  -- El PDF de la 2729 (código 1429): cuántas líneas se le dejan dichas y si suma.
  select 2, 'La 2026/1/2729 · 1429 espera su PDF con el modelo', count(*)::text from public.conta_facturas_sin_pdf(20) q where q.id = 'bf7bb3fb-53e7-4b8a-8dfe-6ae19bcd50e8'
  union all
  -- quieta: corte fijo por la fecha de la factura y el día en que entró
  select 3, 'Facturas del despacho en los libros de sus clientes, de las entregadas hasta el 29/12', count(*)::text from public.conta_emitida_a_cliente e join public.supplier_invoice v on v.id = e.recibida_id
   where e.creado_en < timestamptz '2026-12-29 00:00:00+00' and v.invoice_date >= date '2026-10-01' and v.status in ('aprobada', 'pagada')
) x order by o, clave;
