-- scripts/conta/produccion/cuentas/f02-frango-proveedores-erp10.sql
--
-- F02 · FRANGO, sus proveedores con el número y el NIF de ERP10 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambian: las subcuentas de FRANGO (suben con las traídas de ERP10), los proveedores de la cuenta (suben con los nuevos),
-- los enlaces de FRANGO (principal y gasto). No cambian: los asientos, los apuntes ni sus importes, ni el saldo de cada
-- grupo; y la cadena de huellas de FRANGO, íntegra. Corte fijo: lo creado antes del 08/12/2026 a las 00:00 de Madrid
-- (lo que la tanda crea queda fuera del corte, así que «subcuentas» y «proveedores» se cuentan también sin corte).
select clave, valor from (
  select 1 o, 'FRANGO · subcuentas (todas)' clave, count(*)::text valor from public.company_account -- quieta: es lo que la tanda crea (sin corte a propósito); FRANGO solo la toca quien da de alta proveedores, y en el ensayo nadie
   where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065'
  union all
  select 2, 'FRANGO · enlaces de proveedor (principal · gasto)', count(*) filter (where role = 'principal') || ' · ' || count(*) filter (where role = 'gasto')
    from public.company_account_link -- quieta: lo que la tanda crea (sin corte a propósito), solo de FRANGO
   where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and entity = 'supplier'
  union all
  select 3, 'cuenta de FRANGO · proveedores (todos)', count(*)::text from public.supplier -- quieta: lo que la tanda crea (sin corte a propósito), solo de la cuenta de FRANGO
   where account_id = (select account_id from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065')
  union all
  select 4, 'FRANGO · asientos validados', count(*)::text from public.journal_entry
   where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and status = 'validado' and created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 5, 'FRANGO · apuntes, debe y haber', count(*) || ' · ' || sum(l.debit) || ' · ' || sum(l.credit) from public.journal_line l
   join public.journal_entry e on e.id = l.entry_id
   where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 6, 'FRANGO · saldo del grupo ' || left(c.code, 2), sum(l.debit - l.credit)::text from public.journal_line l
   join public.journal_entry e on e.id = l.entry_id join public.company_account c on c.id = l.company_account_id
   where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.created_at < timestamptz '2026-12-08 00:00:00+01'
   group by left(c.code, 2)
  union all
  select 7, 'FRANGO · eslabones de la cadena que no cuadran', public._conta_cadena_rota('bd73d3ae-2a43-4896-a70a-73f92b62c065')::text
) t order by o, clave;
