-- scripts/conta/produccion/cuentas/banco-octubre-1kw71x.sql
--
-- El banco de la autónoma, octubre de 2026 (20261225T1900 y T1910) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene esa empresa, todo da 0 antes y después.
--   1. Los movimientos de octubre del banco: 95, y no se mueven.
--   2. Los de octubre casados con su factura: de 0 a 11.
--   3. Los de octubre apartados (no son ni gasto ni ingreso): de 0 a 5.
--   4. Las comisiones de octubre dentro de la factura mensual de GoCardless: de 0 a 6.
--   5. Los apuntes de los libros: ni uno más ni uno menos.
with e as (select id from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'),
o as (select b.id, v.estado from public.bank_movement b join e on e.id = b.company_id left join public.conta_banco_revision v on v.movement_id = b.id where b.op_date between date '2026-10-01' and date '2026-10-31')
select clave, valor from (
  select 1 o, 'movimientos de octubre' clave, count(*)::text valor from o
  union all
  select 2, 'casados con su factura', count(*)::text from o where estado = 'casado'
  union all
  select 3, 'apartados', count(*)::text from o where estado = 'apartado'
  union all
  select 4, 'comisiones de octubre en la factura de GoCardless', count(*)::text from public.conta_banco_comision c join e on e.id = c.company_id
   where c.fecha between date '2026-10-01' and date '2026-10-31' and c.estado = 'en_factura'
  union all
  -- quieta: los libros de una sola empresa; solo se mueven si alguien guarda una factura mientras se aplica
  select 5, 'apuntes de los libros', (select count(*) from public.conta_estimacion_grupo g join e on e.id = g.company_id where g.cambiado_en < timestamptz '2026-12-25 15:00+00') || ' · '
         || (select count(*) from public.conta_otro_movimiento m join e on e.id = m.company_id) || ' · ' || (select count(*) from public.conta_estimacion_emitida x join e on e.id = x.company_id)
) z order by o;
