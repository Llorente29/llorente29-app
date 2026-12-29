-- scripts/conta/produccion/cuentas/pdf-de-lo-emitido-del-mes.sql
--
-- El PDF de lo emitido del mes (20261229T1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo números (T11).
select clave, valor from (
  -- quieta: el catálogo; con la tanda pasa de 0 a 1
  select 1 o, 'conta_facturas_sin_pdf lleva las de «Facturar el mes»' clave, (position('guardada' in prosrc) > 0)::int::text valor from pg_proc where oid = 'public.conta_facturas_sin_pdf(integer)'::regprocedure
  union all
  -- quieta: lista fija; la tanda no envía ninguna
  select 2, 'De las 55 de lo cobrado sin factura, enviadas', (select count(*)::text from public.conta_factura_envio e where e.invoice_id in (select r.invoice_id from public.conta_respaldo_lfbg0u_cobrado r))
) x order by o;
