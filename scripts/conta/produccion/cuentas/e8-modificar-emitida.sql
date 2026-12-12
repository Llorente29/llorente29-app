-- scripts/conta/produccion/cuentas/e8-modificar-emitida.sql
--
-- E8 · Modificar una factura emitida (1530) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1530 no cambia una factura ni un asiento al aplicarse (añade cinco funciones). Se mide que no se mueven: por cuenta
-- (regla 9), cuántas emitidas y su suma, cuántos asientos validados de emitidas, cuántos eventos de factura «modificada»
-- (ninguno antes) y cuántas empresas tienen la cadena de huellas rota.
-- Corte fijo: lo creado antes del 11/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || i.account_id || ' · emitidas (número y suma)' clave, count(*) || ' · ' || sum(i.total)::text valor
    from public.customer_invoice i where i.status <> 'borrador' and i.created_at < timestamptz '2026-12-11 00:00:00+01'
   group by i.account_id
  union all
  select 2, 'cuenta ' || e.account_id || ' · asientos validados de emitidas', count(*)::text
    from public.journal_entry e
   where e.status = 'validado' and e.source_type = 'customer_invoice' and e.created_at < timestamptz '2026-12-11 00:00:00+01'
   group by e.account_id
  union all
  select 3, 'cuenta ' || v.account_id || ' · emitidas modificadas (E8)', count(*)::text
    from public.customer_invoice_event v where v.kind = 'modificada' and v.at < timestamptz '2026-12-11 00:00:00+01' group by v.account_id
  union all
  select 4, 'todas las cuentas · empresas con la cadena de huellas rota', count(*)::text
    from public.company c where c.created_at < timestamptz '2026-12-11 00:00:00+01' and public._conta_cadena_rota(c.id) <> 0
) t order by o, clave;
