-- scripts/conta/produccion/cuentas/claude-project-thread-fkssnv.sql
--
-- FRC1 · Lo que toca la tanda y lo que no puede mover. SOLO LEE. Solo recuentos y sumas (T11), siempre las mismas filas.
--   1. La fianza de Frango (2/462): parada antes; sale (o ya ha salido) con la tanda.   2. La factura con retención (2/440), suelta o ya fuera.
--   3. Las facturas sin su registro de I.V.A. que saldrían como asiento en las demás empresas con la salida encendida: 0 siempre.
--   4. Los asientos validados de octubre de Frango: no se mueven.
with frango as (select 'bd73d3ae-2a43-4896-a70a-73f92b62c065'::uuid as id),
-- En staging no está Frango: sin su empresa no se pregunta (la función pararía) y todo sale 0.
j as (select public.conta_erp10_por_salir(c.id, date '2026-10-01') as v from public.company c where c.id = (select id from frango))
select clave, valor from (
  -- quieta: la fianza de octubre es una y solo la suelta esta tanda
  select 1 as o, 'la fianza de Frango sale o ya ha salido' as clave,
         (select (exists (select 1 from j, jsonb_array_elements(j.v -> 'partidas') p where p ->> 'entry_id' = 'e3400a6c-3fd1-4af3-9598-2b44a11d8f4f' and (p ->> 'sale')::boolean)
                  or exists (select 1 from public.conta_erp10_envio v where v.id = '01b03ecb-bdcc-40cd-b889-c5ba5e6f8e7a' and v.estado = 'en_erp10'))::int::text) as valor
  union all
  -- quieta: esa factura solo la suelta esta tanda
  select 2, 'la factura con retencion de Frango, suelta o ya fuera',
         coalesce((select (v.estado = 'en_erp10' or v.estado = 'enviando' or v.intentos < 3)::int::text from public.conta_erp10_envio v where v.id = '50ae030c-a8a5-46b7-bfbd-9b5876b8733a'), '0')
  union all
  -- quieta: es 0 y sigue en 0; una fianza nueva de otra empresa habría que mirarla antes
  select 3, 'facturas de proveedor solo con terceros y fianzas, en otras empresas con la salida encendida',
         (select count(*)::text from (
            select e.id from public.journal_entry e join public.conta_erp10_salida_empresa z on z.company_id = e.company_id and z.encendida
              join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
             where e.source_type = 'supplier_invoice' and e.status = 'validado' and e.entry_date >= z.desde and e.company_id <> (select id from frango)
             group by e.id having bool_and(a.code ~ '^(40|41|43|44|26|56)') and bool_or(a.code ~ '^(26|56)')) t)
  union all
  -- quieta: los asientos de octubre de Frango solo los cambia una persona o una tanda
  select 4, 'debe de Frango en octubre',
         (select coalesce(sum(l.debit), 0)::text from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
           where e.company_id = (select id from frango) and e.entry_date between date '2026-10-01' and date '2026-10-31')
) z order by o;
