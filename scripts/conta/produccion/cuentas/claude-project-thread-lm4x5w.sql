-- scripts/conta/produccion/cuentas/claude-project-thread-lm4x5w.sql
--
-- ABO3 · Lo que Pagos da por pendiente en las empresas con abonos traídos en positivo, antes y después. SOLO LEE. Solo sumas (T11). La tanda no toca
-- filas: lo único que cambia es que los abonos pasan de sumar a restar, y nada más.
with r as materialized (
  select s.id, s.company_id, s.doc_kind = 'credit_note' and s.grand_total > 0 as abono, p.pendiente, p.estado
    from public.supplier_invoice s join public.conta_recibida_pago p on p.invoice_id = s.id
   where s.created_at < timestamptz '2026-12-27 00:00+00'
), e as (select distinct company_id from r where abono)
select clave, valor from (
  select 1 o, 'empresas con abonos en positivo' clave, count(*)::text valor from e
  union all select 2, 'sus facturas, por pagar', sum(pendiente)::text from r where not abono and company_id in (select company_id from e)
  union all select 3, 'sus abonos', count(*) || ' · ' || sum(pendiente) || ' · ' || string_agg(distinct estado, ', ') from r where abono
  union all select 4, 'total por pagar de esas empresas', sum(pendiente)::text from r where company_id in (select company_id from e)
  union all select 5, 'por pagar de las demás, que no cambia', sum(pendiente)::text from r where company_id is null or company_id not in (select company_id from e)
) t order by o;
