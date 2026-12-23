-- scripts/conta/produccion/cuentas/frango-bloque3-3870ds.sql
--
-- FRANGO 2026 · Bloque 3 (0530) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1 y 2. Lo que separa a los libros del extracto de cada banco el 22/12: después, 0.   3. El gasto de la nómina de octubre.
--   4. Sus facturas recibidas pagadas.   5. Lo traído de ERP10 en 2026: no se mueve.
-- En staging no está la empresa: los dos primeros dicen el saldo del extracto, antes y después.
with l as (
  -- quieta: los apuntes validados de una empresa; en estas cuentas y estas fechas solo entra esta tanda
  select j.id, j.entry_date dia, j.source_type tipo, a.code, l.debit, l.credit
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.status = 'validado'
)
select clave, valor from (
  select 1 o, 'Sabadell, libros menos extracto' clave, (coalesce(sum(debit - credit), 0) + 12640.27)::numeric(14,2)::text valor from l where code = '57200002' and dia <= date '2026-12-22'
  union all
  select 2, 'CaixaBank, libros menos extracto', (coalesce(sum(debit - credit), 0) - 0.37)::numeric(14,2)::text from l where code = '57200001' and dia <= date '2026-12-22'
  union all
  select 3, 'nómina de octubre', coalesce(sum(debit - credit), 0)::numeric(14,2)::text from l where code in ('64000000', '64200000') and dia between date '2026-10-01' and date '2026-10-31'
  union all
  -- quieta: las recibidas pagadas de una empresa que nunca ha tenido ninguna; solo las marca pagadas quien apunta su banco, y es esta tanda
  select 4, 'facturas recibidas pagadas', count(*)::text from public.supplier_invoice where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and status = 'pagada'
  union all
  select 5, 'lo traído de ERP10 en 2026 · cuántos · debe', count(distinct id) || ' · ' || coalesce(sum(debit), 0) from l where tipo = 'migrated' and dia >= date '2026-01-01'
) z order by o;
