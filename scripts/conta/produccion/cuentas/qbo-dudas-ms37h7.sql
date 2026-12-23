-- scripts/conta/produccion/cuentas/qbo-dudas-ms37h7.sql
--
-- QBO · Los cobros en duda que se confundieron con otro de Sumied (1400) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11).
--   1. En duda por un asiento que es de otro envío de Sumied: pasa a 0.
--   2. En duda por un asiento que no es de Sumied: no se mueve (se queda para una persona).
--   3. Números de ERP10 apuntados en dos asientos de Sumied: 0, y sigue en 0.
with e as (
  select * from public.conta_erp10_envio where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
     and creado_en < timestamptz '2026-12-22 23:00+00'   -- corte fijo: lo que la cola coja después no cuenta
), d as (
  select e.*, exists (select 1 from e o where o.id <> e.id and o.estado = 'en_erp10' and o.erp10_ejercicio = e.duda->>'ejercicio' and o.erp10_serie = e.duda->>'serie'
                        and o.erp10_documento::text = e.duda->>'documento') as nuestro
    from e where e.estado = 'duda'
)
select clave, valor from (
  select 1 o, 'en duda por un asiento de otro envío de Sumied' clave, count(*)::text valor from d where nuestro
  union all
  select 2, 'en duda por un asiento que no es de Sumied', count(*)::text from d where not nuestro
  union all
  select 3, 'números de ERP10 en dos asientos de Sumied', count(*)::text
    from (select 1 from e where estado = 'en_erp10' group by erp10_ejercicio, erp10_serie, erp10_documento having count(*) > 1) r
) z order by o;
