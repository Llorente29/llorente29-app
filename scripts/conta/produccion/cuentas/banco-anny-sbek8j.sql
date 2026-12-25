-- scripts/conta/produccion/cuentas/banco-anny-sbek8j.sql
--
-- El banco de la autónoma, noviembre y diciembre (20261225T1700 y T1710) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene esa empresa, todo da 0 antes y después.
--   1. Las remesas de GoCardless de noviembre y diciembre que siguen sin casar: de 5 a 0.
--   2. Los cobros que pagan una factura y siguen sin casar con ella: de 2 a 0.
--   3. Las comisiones de noviembre por aprobar, estando ya su factura en el libro (contarían dos veces): de 3 a 0.
--   4. Los apuntes de los libros: ni uno más ni uno menos.
with e as (select id from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
select clave, valor from (
  select 1 o, 'remesas de GoCardless sin casar' clave, count(*)::text valor
    from public.conta_gc_payout p join e on e.id = p.company_id
   where p.estado = 'paid' and p.llegada between date '2026-11-01' and date '2026-12-24' and not exists (select 1 from public.conta_banco_revision v where v.company_id = p.company_id and v.gc_payout_id = p.gc_id and v.estado = 'casado')
  union all
  select 2, 'cobros sin casar con su factura, de 2', count(*)::text from public.bank_movement b join e on e.id = b.company_id
   where b.id in ('ac072a9c-69ff-45eb-9f3b-e501d71979c8', '316c623e-57e2-4e22-b795-38c760b1a909') and not exists (select 1 from public.conta_banco_revision v where v.movement_id = b.id and v.estado = 'casado')
  union all
  select 3, 'comisiones de noviembre por aprobar', count(*)::text from public.conta_banco_comision c join e on e.id = c.company_id
   where c.fecha between date '2026-11-01' and date '2026-11-30' and c.estado = 'por_aprobar'
  union all
  -- quieta: los libros de una sola empresa; solo se mueven si alguien guarda una factura mientras se aplica
  select 4, 'apuntes de los libros hasta el 24/12', (select count(*) from public.conta_estimacion_grupo g join e on e.id = g.company_id where g.cambiado_en < timestamptz '2026-12-25 13:00+00') || ' · '
         || (select count(*) from public.conta_otro_movimiento o join e on e.id = o.company_id) || ' · ' || (select count(*) from public.conta_estimacion_emitida x join e on e.id = x.company_id)
) z order by o;
