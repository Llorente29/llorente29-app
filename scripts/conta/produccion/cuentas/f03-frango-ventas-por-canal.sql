-- scripts/conta/produccion/cuentas/f03-frango-ventas-por-canal.sql
--
-- F03 · FRANGO, las ventas de cada canal a su 705 y octubre rehecho · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambian: las subcuentas de FRANGO (tres 705 nuevas), sus cuentas de canal y el saldo de las 700/705 (las ventas de
-- octubre pasan de la 70000000 a la 705 de su canal). No cambian: los asientos, el debe y el haber de FRANGO, el saldo de
-- los grupos 43, 47 y 57, ni el total del grupo 70; y la cadena de huellas de FRANGO, íntegra. Corte fijo: lo creado
-- antes del 08/12/2026 a las 00:00 de Madrid (las subcuentas y las cuentas de canal, sin corte: es lo que la tanda crea).
select clave, valor from (
  select 1 o, 'FRANGO · subcuentas 705' clave, string_agg(code, ' · ' order by code) valor from public.company_account -- quieta: es lo que la tanda crea (sin corte a propósito); FRANGO solo la toca quien da de alta cuentas, y en el ensayo nadie
   where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and code like '705%'
  union all
  select 2, 'FRANGO · cuentas de canal', coalesce((select string_agg(k.canal || ' ' || a.code, ' · ' order by k.canal)
    from public.conta_tpv_canal_cuenta k join public.company_account a on a.id = k.company_account_id -- quieta: lo que la tanda crea (sin corte a propósito), solo de FRANGO
   where to_regclass('public.conta_tpv_canal_cuenta') is not null and k.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065'), '—')
  union all
  select 3, 'FRANGO · asientos validados', count(*)::text from public.journal_entry
   where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and status = 'validado' and created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 4, 'FRANGO · debe y haber', sum(l.debit) || ' · ' || sum(l.credit) from public.journal_line l
   join public.journal_entry e on e.id = l.entry_id
   where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 5, 'FRANGO · saldo del grupo ' || left(c.code, 2), sum(l.debit - l.credit)::text from public.journal_line l
   join public.journal_entry e on e.id = l.entry_id join public.company_account c on c.id = l.company_account_id
   where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.created_at < timestamptz '2026-12-08 00:00:00+01'
   group by left(c.code, 2)
  union all
  select 6, 'FRANGO · octubre, ventas en la ' || c.code, sum(l.credit - l.debit)::text from public.journal_line l
   join public.journal_entry e on e.id = l.entry_id join public.company_account c on c.id = l.company_account_id
   where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.source_type = 'sales_day' and c.code like '7%'
     and e.entry_date between date '2026-10-01' and date '2026-10-31' and e.created_at < timestamptz '2026-12-08 00:00:00+01'
   group by c.code
  union all
  select 7, 'FRANGO · eslabones de la cadena que no cuadran', public._conta_cadena_rota('bd73d3ae-2a43-4896-a70a-73f92b62c065')::text
) t order by o, clave;
