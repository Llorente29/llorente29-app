-- scripts/conta/produccion/cuentas/f01-frango-subcuentas-erp10.sql
--
-- F01 · FRANGO, sus subcuentas con el número de ERP10 (0200 y 0201) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0201 solo cambia el número (y el nombre) de 29 subcuentas de FRANGO: los apuntes, los asientos y sus importes no se
-- mueven. Se mide, de FRANGO: cuántas subcuentas, asientos validados y apuntes hay, la suma del debe y del haber, el saldo
-- de cada grupo de 2 cifras (no cambia aunque cambien los números) y si su cadena de huellas está íntegra; y de todas las
-- empresas, cuántas tienen la cadena rota. Corte fijo: lo creado antes del 08/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'FRANGO · subcuentas' clave, count(*)::text valor from public.company_account
   where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 2, 'FRANGO · asientos validados', count(*)::text from public.journal_entry
   where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and status = 'validado' and created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 3, 'FRANGO · apuntes, debe y haber', count(*) || ' · ' || sum(l.debit) || ' · ' || sum(l.credit) from public.journal_line l
   join public.journal_entry e on e.id = l.entry_id
   where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 4, 'FRANGO · saldo del grupo ' || left(c.code, 2), sum(l.debit - l.credit)::text from public.journal_line l
   join public.journal_entry e on e.id = l.entry_id join public.company_account c on c.id = l.company_account_id
   where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.created_at < timestamptz '2026-12-08 00:00:00+01'
   group by left(c.code, 2)
  union all
  select 5, 'FRANGO · eslabones de la cadena que no cuadran', public._conta_cadena_rota('bd73d3ae-2a43-4896-a70a-73f92b62c065')::text
  union all
  select 6, 'todas las cuentas · empresas con la cadena de huellas rota', count(*)::text
    from public.company c where c.created_at < timestamptz '2026-12-08 00:00:00+01' and public._conta_cadena_rota(c.id) <> 0
) t order by o, clave;
