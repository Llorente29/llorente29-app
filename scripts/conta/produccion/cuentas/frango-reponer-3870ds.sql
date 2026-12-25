-- scripts/conta/produccion/cuentas/frango-reponer-3870ds.sql
--
-- FRANGO 2026 · Reponer en Cegid 24 asientos de julio (2230) y soltar los 28 que esperaban (2240) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1. Los asientos de Frango traídos de Cegid que salen (o ya han salido) otra vez: 0 antes y 24 con la tanda, también cuando la cola ya los va metiendo.
--   2. Lo traído de Cegid en otras empresas que cogería la cola: siempre 0.   3. Los asientos validados de Frango hasta septiembre: no se mueven.
--   4. Los envíos de Frango en duda: 28 antes y 0 con la tanda.
with j as (
  -- quieta: lo traído de Cegid no crece (la importación se hizo el 23/12 y no se repite) y sus envíos solo los abre esta tanda
 select public.conta_erp10_por_salir('bd73d3ae-2a43-4896-a70a-73f92b62c065', date '2026-07-01') as v)
select clave, valor from (
  select 1 as o, 'de Frango, traidos de Cegid, que salen o ya han salido' as clave,
         (select count(*)::text from (
            select (p ->> 'entry_id')::uuid as id from j, jsonb_array_elements(j.v -> 'partidas') p where p ->> 'origen' = 'migrated' and (p ->> 'sale')::boolean
            union
            select e.id from public.conta_erp10_envio v join public.journal_entry e on e.id = v.entry_id
             where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.source_type = 'migrated') t) as valor
  union all
  -- quieta: es 0 y sigue en 0: la cola solo coge lo traído si está en conta_erp10_reponer, que es de esta tanda
  select 2, 'en la cola, traidos de Cegid de otras empresas',
         (select count(*)::text from public.conta_erp10_cola(50) c join public.journal_entry e on e.id = c.entry_id
           where e.source_type = 'migrated' and e.company_id <> 'bd73d3ae-2a43-4896-a70a-73f92b62c065')
  union all
  -- quieta: los asientos de Frango hasta el 30/09 solo los cambia una persona o una tanda
  select 3, 'debe de Frango hasta septiembre',
         (select sum(l.debit)::text from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
           where e.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and e.entry_date between date '2026-01-01' and date '2026-09-30')
  union all
  -- quieta: a Frango solo lo toca este hilo; una duda nueva habría que mirarla
  select 4, 'envíos de Frango en duda', (select count(*)::text from public.conta_erp10_envio where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and estado = 'duda')
) z order by o;
