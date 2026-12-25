-- scripts/conta/produccion/cuentas/banco-anny-sbek8j.sql
--
-- El banco de la autónoma, noviembre y diciembre (20261225T1700, T1710 y T1720) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene esa empresa, todo da 0 antes y después.
--   1. Las remesas de GoCardless de noviembre y diciembre que siguen sin casar: de 5 a 0.
--   2. Los cobros que pagan una factura y siguen sin casar con ella: de 2 a 0.
--   3. Las comisiones de noviembre por aprobar, estando ya su factura en el libro (contarían dos veces): de 3 a 0.
--   4. Los apuntes de los libros: ni uno más ni uno menos.
--   5. En su sociedad, los traspasos del 05/11 a la autónoma sin asiento: de 2 a 0. Y el resto de la 55100001 hasta el 30/11, que no se mueve.
with e as (select id from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
select clave, valor from (
  select 1 o, 'remesas de GoCardless sin casar' clave, count(*)::text valor
    from public.conta_gc_payout p join e on e.id = p.company_id
   where p.estado = 'paid' and p.llegada between date '2026-11-01' and date '2026-12-24' and not exists (select 1 from public.conta_banco_revision v where v.company_id = p.company_id and v.gc_payout_id = p.gc_id and v.estado = 'casado')
  union all
  -- quieta: dos movimientos fijos, por su id
  select 2, 'cobros sin casar con su factura, de 2', count(*)::text from public.bank_movement b join e on e.id = b.company_id
   where b.id in ('ac072a9c-69ff-45eb-9f3b-e501d71979c8', '316c623e-57e2-4e22-b795-38c760b1a909') and not exists (select 1 from public.conta_banco_revision v where v.movement_id = b.id and v.estado = 'casado')
  union all
  select 3, 'comisiones de noviembre por aprobar', count(*)::text from public.conta_banco_comision c join e on e.id = c.company_id
   where c.fecha between date '2026-11-01' and date '2026-11-30' and c.estado = 'por_aprobar'
  union all
  -- quieta: los libros de una sola empresa; solo se mueven si alguien guarda una factura mientras se aplica
  select 4, 'apuntes de los libros hasta el 24/12', (select count(*) from public.conta_estimacion_grupo g join e on e.id = g.company_id where g.cambiado_en < timestamptz '2026-12-25 13:00+00') || ' · '
         || (select count(*) from public.conta_otro_movimiento o join e on e.id = o.company_id) || ' · ' || (select count(*) from public.conta_estimacion_emitida x join e on e.id = x.company_id)
  union all
  -- quieta: dos movimientos fijos, por su id
  select 5, 'traspasos sin su asiento, de 2', count(*)::text from public.bank_movement b
   where b.id in ('29a62d92-0e46-49f2-b323-fc41f9ecb444', '74b631d1-d588-4383-8dcb-789ebcd3ac71')
     and not exists (select 1 from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado' where x.movement_id = b.id and x.status = 'vivo')
  union all
  select 6, 'lo demás de la 55100001 hasta el 30/11/2026', coalesce(sum(l.debit - l.credit), 0)::numeric(14,2)::text
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and a.code = '55100001' and j.entry_date <= date '2026-11-30'
     and j.source_id is distinct from '29a62d92-0e46-49f2-b323-fc41f9ecb444' and j.source_id is distinct from '74b631d1-d588-4383-8dcb-789ebcd3ac71'
) z order by o;
