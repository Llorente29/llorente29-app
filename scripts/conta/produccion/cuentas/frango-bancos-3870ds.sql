-- scripts/conta/produccion/cuentas/frango-bancos-3870ds.sql
--
-- FRANGO 2026 · Los dos extractos en Bancos (0610) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1 a 3. Los movimientos cargados, los que tienen su asiento y los que no.   4. Los meses (12 de cada banco) con el saldo del banco igual que el del libro.
--   5. El libro de los dos bancos en 2026: no se mueve.
with m as (
  -- quieta: los movimientos del banco de una empresa que no tenía ninguno; solo los carga esta tanda (hasta el 22/12)
  select b.id, b.status, exists (select 1 from public.bank_match k where k.movement_id = b.id and k.status = 'vivo' and k.journal_entry_id is not null and k.amount = b.amount) as con
    from public.bank_movement b where b.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and b.op_date <= date '2026-12-22'
), e as (
  select public._bank_mes_estado(t.id, g::date) as x from public.treasury_account t, generate_series(timestamp '2026-01-01', timestamp '2026-12-01', interval '1 month') g
   where t.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and t.kind = 'bank'
)
select clave, valor from (
  select 1 o, 'movimientos en Bancos' clave, count(*)::text valor from m
  union all
  select 2, 'conciliados con su asiento', count(*) filter (where status = 'casado' and con)::text from m
  union all
  select 3, 'sin conciliar', count(*) filter (where status <> 'casado' or not con)::text from m
  union all
  select 4, 'meses con el banco igual que el libro', count(*) filter (where (x ->> 'diferencia')::numeric = 0 and (x ->> 'sueltos')::int = 0)::text from e
  union all
  -- quieta: los apuntes de los dos bancos de una empresa hasta el 22/12, que ya están todos
  select 5, 'apuntes de los dos bancos · debe · haber', count(*) || ' · ' || coalesce(sum(l.debit), 0) || ' · ' || coalesce(sum(l.credit), 0)
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and a.code in ('57200001', '57200002') and j.entry_date between date '2026-01-01' and date '2026-12-22'
) z order by o;
