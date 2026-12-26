-- scripts/conta/produccion/cuentas/anny-octubre-a-cegid.sql
--
-- Anny · LO QUE CUENTA LA TANDA 1200 (sus compras de octubre también suben a Cegid), antes y después. SOLO LEE. Sin Anny (staging), 0.
--   1. Su salida a Cegid empieza el 01/10 (medido 25/12: 0 → 1).
--   2. Sus facturas emitidas de octubre, que con esa fecha también saldrían (medido 25/12: 0).
select clave, valor from (
  -- quieta: la fecha de la salida solo la cambia una persona o una tanda
  select 1 o, 'Anny: su salida a Cegid empieza el 01/10' clave, count(*)::text valor
    from public.conta_erp10_salida_empresa where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and encendida and desde = date '2026-10-01'
  union all
  -- quieta: Sumied no emite ya nada con fecha de octubre
  select 2, 'Anny: facturas emitidas de octubre en Sumied', count(*)::text
    from public.customer_invoice where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and issue_date >= date '2026-10-01' and issue_date < date '2026-11-01'
) x order by o;
