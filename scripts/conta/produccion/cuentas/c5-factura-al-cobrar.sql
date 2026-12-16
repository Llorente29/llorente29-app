-- scripts/conta/produccion/cuentas/c5-factura-al-cobrar.sql
--
-- C5 · La factura de la nota de cargo al cobrarse (2230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2230 no cambia filas que existan: una columna que nace vacía, funciones y un disparador. Se mide que los recibos, los
-- ya facturados y las facturas atadas a cobros de GoCardless no se mueven: por cuenta (regla 9; también las que tienen cero).
-- quieta: un recibo solo lo crea «Preparar el cobro» (lo pulsa una persona), nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · recibos (notas de cargo)' as clave, count(r.id)::text as valor
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id
 group by c.id
union all
-- quieta: un recibo solo se factura al seguir el cobro tras una lectura, y hoy ningún recibo de verdad tiene cargo.
select 'cuenta ' || c.id || ' · recibos facturados', count(r.id)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.invoice_id is not null
 group by c.id
union all
-- quieta: una factura solo se ata a su cobro al emitir en «Facturar el mes», nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · facturas atadas a cobros de GoCardless', count(k.gc_id)::text
  from public.accounts c
  left join public.conta_gc_cobro_factura k on k.account_id = c.id and k.creado_en < timestamptz '2026-12-16 23:00:00+01'
 group by c.id
 order by 1;
