-- scripts/conta/produccion/cuentas/b31-conciliacion-no-se-corta.sql
--
-- B31 · La conciliación no se corta (1708) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1708 no cambia ninguna fila: cambia cómo calcula la vista conta_factura_cobro y las políticas de lectura de
-- customer_invoice y customer_invoice_payment. Se mide que lo que DICE la vista no se mueve: por cuenta (regla 9) y por
-- estado, cuántas facturas, cuánto pendiente y cuántas de plataforma. Corte fijo: lo creado antes del 10/12/2026 a las
-- 00:00 de Madrid (los vencimientos sí dependen del día: antes y después van en el mismo run, el mismo día).
select clave, valor from (
  select 1 o, 'cuenta ' || v.account_id || ' · ' || v.estado || ' · facturas / pendiente / de plataforma' clave,
         count(*) || ' / ' || sum(v.pendiente) || ' / ' || count(*) filter (where v.de_plataforma) valor
    from public.conta_factura_cobro v join public.customer_invoice ci on ci.id = v.invoice_id
   where ci.created_at < timestamptz '2026-12-10 00:00:00+01'
   group by v.account_id, v.estado
  union all
  select 2, 'cuenta ' || p.account_id || ' · cobros de facturas emitidas', count(*)::text
    from public.customer_invoice_payment p where p.created_at < timestamptz '2026-12-10 00:00:00+01' group by p.account_id
) t order by o, clave;
