-- scripts/conta/produccion/cuentas/fec1-fechas-555-9lggu4.sql
--
-- FEC1 y suplidos a la 555 (20261229T2130 a 2150) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1. Funciones de cambiar la fecha (conta_erp10_fecha…): de 0 a 5.
--   2. Funciones con las que se busca la 555 de un cliente: de 0 a 2.
--   3. Lo traído de ERP10 a QBO hasta el 31/10/2026: no se mueve. En staging, que no tiene la empresa, 0.
select clave, valor from (
  -- quieta: solo las crea esta tanda
  select 1 o, 'funciones de cambiar la fecha' clave, (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like '%conta\_erp10\_fecha%')::text valor
  union all
  -- quieta: solo las crea esta tanda
  select 2, 'funciones que buscan la 555 de un cliente', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_conta_suplido_nombre', '_conta_qbo_cuentas_suplido_de'))::text
  union all
  select 3, 'lo traído de ERP10 a QBO hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;
