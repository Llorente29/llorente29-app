-- scripts/conta/produccion/cuentas/frango-dias-parados-wloerj.sql
--
-- FRANGO 2026 · Los días del TPV parados por la cuenta de un cliente (2130) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11).
--   1. Días parados por la cuenta de su cliente: pasa a 0.
--   2. Días del 01/11 al 24/12 contabilizados y su total: no se mueven.
--   3. Números de ERP10 apuntados en dos asientos de Frango: no se mueve.
with d as (
  select t.total, v.estado, v.como, v.motivo from public.conta_tpv_dia t left join public.conta_erp10_envio v on v.entry_id = t.entry_id
   where t.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and t.dia between date '2026-11-01' and date '2026-12-24' and t.estado = 'contabilizado'
)
select clave, valor from (
  select 1 o, 'días parados por la cuenta de su cliente' clave, count(*)::text valor from d where estado = 'no_pudo' and como = 'excel' and motivo like '%la cuenta de su cliente%'
  union all
  select 2, 'días contabilizados del 01/11 al 24/12 · total', count(*) || ' · ' || coalesce(sum(total), 0) from d
  union all
  -- quieta: es 0 y sigue en 0 aunque la cola meta más días; si subiera, habría que parar
  select 3, 'números de ERP10 en dos asientos', count(*)::text
    from (select 1 from public.conta_erp10_envio where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and estado = 'en_erp10' and dia is true
           group by clase, erp10_ejercicio, erp10_serie, erp10_documento having count(*) > 1) r
) z order by o;
