-- scripts/conta/produccion/cuentas/claude-project-thread-lm4x5w.sql
--
-- ABO2 · Lo que resta en el 390 un abono con tramos de los dos signos, antes y después. SOLO LEE. Solo sumas (T11). La tanda no toca filas: lo único
-- que cambia es lo que da la función para esos abonos de 2026, que tiene que quedar en su base y su cuota de la factura.
with ab as materialized (
  select s.id, s.company_id, s.tax_base_total, s.tax_total from public.supplier_invoice s
   where s.doc_kind = 'credit_note' and s.invoice_date between date '2026-01-01' and date '2026-12-26'
     and s.id in (select t.supplier_invoice_id from public.supplier_invoice_tax t where t.vat_pct <> 0 group by 1 having min(t.base) < 0 and max(t.base) > 0)
), li as materialized (
  select l.* from (select distinct company_id from ab) c cross join lateral public._conta_390_lineas(c.company_id, 2026, null, false, null) l
   where l.doc in (select id from ab)
)
select clave, valor from (
  select 1 o, 'abonos de 2026 con tramos de los dos signos' clave, count(*)::text valor from ab
  union all select 2, 'su base y su cuota en la factura', sum(-abs(tax_base_total))::numeric(14,2) || ' / ' || sum(-abs(tax_total))::numeric(14,2) from ab
  union all select 3, 'su base y su cuota en el 390', sum(base)::numeric(14,2) || ' / ' || sum(cuota)::numeric(14,2) from li
  union all
  select 4, '390 guardados', count(*)::text
    from public.tax_return -- quieta: solo la cambian los botones del 390 de una persona, no durante el ensayo
   where form_code = '390'
) t order by o;
