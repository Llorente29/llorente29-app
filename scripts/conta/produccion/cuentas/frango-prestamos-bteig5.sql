-- scripts/conta/produccion/cuentas/frango-prestamos-bteig5.sql
--
-- FRANGO 2026 · Los préstamos (0530) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   Saldo (debe menos haber) de cada cuenta de préstamos, intereses y reservas; los dos bancos, que no se mueven; y el gasto de enero a septiembre, que tampoco.
with s as (
  -- quieta: los saldos hasta el 31/12/2026 de estas cuentas; solo los mueve un asiento nuevo de préstamos de Frango
  select a.code, j.entry_date, l.debit - l.credit as x
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.entry_date between date '2025-01-01' and date '2026-12-31'
     and a.code in ('11300000', '17000000', '17000001', '17000002', '17000004', '52000000', '52000004', '66200000', '66230000', '66900000', '57200001', '57200002')
)
select clave, valor from (
  select c.code as o, 'saldo de la ' || c.code as clave, (select coalesce(sum(x), 0)::numeric(14,2) from s where s.code = c.code)::text as valor
    from (values ('11300000'), ('17000000'), ('17000001'), ('17000002'), ('17000004'), ('52000000'), ('52000004'), ('66200000'), ('66230000'), ('66900000')) c(code)
  union all
  select '8', 'deuda con los bancos, los tres préstamos', coalesce(sum(x), 0)::text from s where code like '17%' or code like '52%'
  union all
  select '9', 'saldo de los dos bancos', coalesce(sum(x), 0)::text from s where code like '57%'
  union all
  select '99', 'intereses de enero a septiembre de 2026 en gasto', coalesce(sum(x), 0)::text from s where code like '66%' and entry_date between date '2026-01-01' and date '2026-09-30'
) z order by o;
