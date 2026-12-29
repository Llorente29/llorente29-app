-- scripts/conta/produccion/cuentas/emc13-del-despacho-a-cegid.sql
--
-- EMC13 (0800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Al aplicarse no abre ninguna sociedad: no sube nada a Cegid.
-- Sin nombres ni N.I.F.: solo cuentas.
with de as materialized (
  select a.company_id, a.entry_id, v.grand_total total
    from public.supplier_invoice_auto a join public.supplier_invoice v on v.id = a.invoice_id
   where a.regla = 'del_despacho' and a.at < timestamptz '2026-12-29 06:00:00+00'
)
select clave, valor from (
  -- quieta: corte fijo por la hora en que se apuntaron
  select 1 o, 'Facturas del despacho apuntadas en sociedades' clave, count(*)::text || ' · ' || coalesce(sum(total), 0)::text || ' · ' || count(distinct company_id)::text || ' sociedades' valor from de
  union all
  -- quieta: al aplicarse no sube ninguna
  select 2, 'De ellas, enviadas a ERP10', count(*)::text from de where exists (select 1 from public.conta_erp10_envio e where e.entry_id = de.entry_id)
) x order by o, clave;
