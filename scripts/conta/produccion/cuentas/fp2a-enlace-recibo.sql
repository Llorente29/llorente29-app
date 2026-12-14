-- scripts/conta/produccion/cuentas/fp2a-enlace-recibo.sql
--
-- FP2a · Enlace de pago de un recibo (1100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1100 no cambia filas: añade columnas que admiten nulos y funciones, y cambia tres funciones del enlace (ver, datos y
-- el cobro). Se mide que lo de los cobros no se mueve: por cuenta (regla 9), los TPV guardados, las altas de Stripe, los
-- enlaces de pago (de factura) y los recibos del control; y, de toda la base (etiquetado), los intentos de pago con el TPV.
-- Corte fijo: lo creado antes del 14/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · TPV del banco guardados' clave, count(*)::text valor
    from public.conta_cobro_redsys r where r.created_at < timestamptz '2026-12-14 00:00:00+01' group by r.account_id
  union all
  select 2, 'cuenta ' || s.account_id || ' · altas de Stripe', count(*)::text
    from public.conta_cobro_stripe s where s.created_at < timestamptz '2026-12-14 00:00:00+01' group by s.account_id
  union all
  select 3, 'cuenta ' || e.account_id || ' · enlaces de pago', count(*)::text
    from public.conta_enlace_pago e where e.created_at < timestamptz '2026-12-14 00:00:00+01' group by e.account_id
  union all
  select 4, 'toda la base · intentos de pago con el TPV', count(*)::text
    from public.conta_enlace_pago_intento i where i.created_at < timestamptz '2026-12-14 00:00:00+01'
  union all
  select 5, 'cuenta ' || q.account_id || ' · recibos del control', count(*)::text
    from public.conta_recibo_control q where q.igualado_at < timestamptz '2026-12-14 00:00:00+01' group by q.account_id
) t order by o, clave;
