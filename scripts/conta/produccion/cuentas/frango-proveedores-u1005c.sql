-- scripts/conta/produccion/cuentas/frango-proveedores-u1005c.sql
--
-- FRANGO 2026 · Proveedores y retenciones (0730) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   Saldo de 2026 (debe menos haber) de cada cuenta que se mueve; y lo que no se mueve: bancos, cuentas con las otras empresas, alquiler y 2025.
with s as (
  -- quieta: los saldos de 2026 de estas cuentas; solo los mueve un asiento nuevo de Frango
  select a.code, j.entry_date, l.debit - l.credit as x
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.entry_date between date '2025-01-01' and date '2026-12-31'
     and a.code ~ '^(40|41|475|555|552|551|572|621)'
)
select clave, valor from (
  select c.code as o, 'saldo de la ' || c.code as clave, (select coalesce(sum(x), 0)::numeric(14,2) from s where s.code = c.code and s.entry_date >= date '2026-01-01')::text as valor
    from (values ('40000000'), ('40000119'), ('40000127'), ('40000163'), ('40000167'), ('40000174'), ('40000183'), ('40000187'), ('40000192'), ('40000195'), ('41000002'),
                 ('47510000'), ('47510001'), ('47510015'), ('47510019'), ('55500000')) c(code)
  union all
  select '91', 'saldo de los dos bancos', coalesce(sum(x), 0)::text from s where code like '572%' and entry_date >= date '2026-01-01'
  union all
  select '92', 'cuentas con las otras dos empresas', coalesce(sum(x), 0)::text from s where (code like '55%' and code not like '555%' or code = '40000104') and entry_date >= date '2026-01-01'
  union all
  select '93', 'alquiler, gasto y arrendadores', coalesce(sum(x), 0)::text from s where (code like '621%' or code = '41000018') and entry_date >= date '2026-01-01'
  union all
  select '94', 'todo lo de 2025 en estas cuentas', coalesce(sum(x), 0)::text from s where entry_date < date '2026-01-01'
) z order by o;
