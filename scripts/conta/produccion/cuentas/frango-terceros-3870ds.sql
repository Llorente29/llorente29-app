-- scripts/conta/produccion/cuentas/frango-terceros-3870ds.sql
--
-- FRANGO 2026 · Siete pagos al tercero que es (0830) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1 a 8. El saldo de 2026 de las cuentas que cambian (debe menos haber).   9. Todas juntas: no se mueve, solo cambian entre ellas.
--   10. Los dos bancos: no se mueven.
with s as (
  -- quieta: los saldos de 2026 de estas cuentas hasta el 31/12; solo los mueve un asiento nuevo de Frango
  select a.code, sum(l.debit - l.credit) as x
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.entry_date between date '2026-01-01' and date '2026-12-31'
     and a.code in ('40000120', '40000159', '40000185', '41000035', '46500000', '41000018', '40000055', '41000001', '40000193', '41000015', '62600000', '57200001', '57200002')
   group by a.code
)
select clave, valor from (
  select code as o, 'saldo 2026 de la ' || code as clave, x::text as valor from s where code not like '57%'
  union all
  select '8', 'saldo 2026 de todas ellas juntas', coalesce(sum(x), 0)::text from s where code not like '57%'
  union all
  select '9', 'saldo 2026 de los dos bancos', coalesce(sum(x), 0)::text from s where code like '57%'
) z order by o;
