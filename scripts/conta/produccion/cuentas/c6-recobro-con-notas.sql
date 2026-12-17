-- scripts/conta/produccion/cuentas/c6-recobro-con-notas.sql
--
-- C6 · El recobro de una nota de cargo devuelta (0700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0700 no cambia filas que existan: cambia una función que solo lee y añade un disparador para lo que se inserte
-- después. Se mide que las notas y las facturas atadas a cobros no se mueven: por cuenta (regla 9; también las que tienen
-- cero).
-- quieta: un recibo solo lo crea «Preparar el cobro» (lo pulsa una persona), nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · recibos (notas de cargo)' as clave, count(r.id)::text as valor
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id
 group by c.id
union all
-- quieta: las notas facturadas solo cambian con un cobro (lectura de GoCardless o «Facturar el mes»), que lo pulsa una persona.
select 'cuenta ' || c.id || ' · notas facturadas', count(r.id)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.estado = 'facturado' and r.updated_at < timestamptz '2026-12-17 07:00:00+01'
 group by c.id
union all
-- quieta: las facturas atadas a cobros las escribe «Facturar el mes» o la nota; se cuentan las de antes de la tanda.
select 'cuenta ' || c.id || ' · facturas atadas a cobros', count(k.gc_id)::text
  from public.accounts c
  left join public.conta_gc_cobro_factura k on k.account_id = c.id and k.creado_en < timestamptz '2026-12-17 07:00:00+01'
 group by c.id
 order by 1;
