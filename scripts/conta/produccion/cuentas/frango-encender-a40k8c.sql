-- scripts/conta/produccion/cuentas/frango-encender-a40k8c.sql
--
-- Frango · Encender la salida a ERP10 (0400) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1. La salida de esa empresa: de apagada a encendida, con el mismo código y la misma fecha.
--   2. Lo traído de ERP10 en esa empresa: no se mueve. (Lo que espera no se cuenta aquí: en cuanto se enciende, la cola empieza a sacarlo.)
select clave, valor from (
  -- quieta: la salida de una sola empresa, que solo cambia con esta tanda o si una persona la toca en Ajustes
  select 1 o, 'salida de Frango a ERP10' clave, (case when z.encendida then 'encendida' else 'apagada' end) || ' · ' || coalesce(z.codigo_erp10, 'sin código') || ' · desde ' || z.desde valor
    from public.conta_erp10_salida_empresa z where z.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065'
  union all
  select 2, 'asientos de Frango traídos de ERP10, de antes del 01/10/2026', count(*)::text
    from public.journal_entry j where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.status = 'validado' and j.entry_date < date '2026-10-01' and j.source_type = 'migrated'
) x order by o;
