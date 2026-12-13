-- scripts/conta/produccion/cuentas/fp1-formas-de-pago.sql
--
-- FP1 · Pagos y TPV (0805 y 0806) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Ninguna cambia filas al aplicarse: la 0805 añade una tabla vacía, una columna que admite nulos y funciones; la 0806
-- cambia cómo se numera el pedido del TPV a partir de ahora. Se mide que lo de los cobros no se mueve: por cuenta
-- (regla 9), los TPV guardados, las altas de Stripe, los enlaces de pago y sus intentos; y, de toda la base (etiquetado),
-- cuántas empresas hay (la tabla nueva nace vacía).
-- Corte fijo: lo creado antes del 13/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · TPV del banco guardados' clave, count(*)::text valor
    from public.conta_cobro_redsys r where r.created_at < timestamptz '2026-12-13 00:00:00+01' group by r.account_id
  union all
  select 2, 'cuenta ' || s.account_id || ' · altas de Stripe', count(*)::text
    from public.conta_cobro_stripe s where s.created_at < timestamptz '2026-12-13 00:00:00+01' group by s.account_id
  union all
  select 3, 'cuenta ' || e.account_id || ' · enlaces de pago', count(*)::text
    from public.conta_enlace_pago e where e.created_at < timestamptz '2026-12-13 00:00:00+01' group by e.account_id
  union all
  select 4, 'toda la base · intentos de pago con el TPV', count(*)::text
    from public.conta_enlace_pago_intento i where i.created_at < timestamptz '2026-12-13 00:00:00+01'
  union all
  select 5, 'toda la base · empresas', count(*)::text from public.company c where c.created_at < timestamptz '2026-12-13 00:00:00+01'
) t order by o, clave;
