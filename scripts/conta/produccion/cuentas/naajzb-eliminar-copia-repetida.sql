-- scripts/conta/produccion/cuentas/naajzb-eliminar-copia-repetida.sql
--
-- (2130) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Las empresas van por su identificador (T11), sin nombres.
with e(que, id) as (values
  ('La copia', '64cf9874-e138-4a78-bf58-a5c8ee492896'::uuid),
  ('La buena', 'bd73d3ae-2a43-4896-a70a-73f92b62c065'),
  ('La otra importada', 'dc93ec05-b688-4859-91d7-5e0197ed97b6'))
select clave, valor from (
  -- corte: asientos creados antes del 23/12 a las 09:00
  select e.que || ' · asientos' clave, (select count(*) from public.journal_entry j where j.company_id = e.id and j.created_at < timestamptz '2026-12-23 09:00:00+01')::text valor from e
  union all
  -- corte: apuntes de esos mismos asientos
  select e.que || ' · apuntes', (select count(*) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
     where j.company_id = e.id and j.created_at < timestamptz '2026-12-23 09:00:00+01')::text from e
  union all
  -- quieta: la ficha de la empresa solo la quita quien la elimina
  select e.que || ' · fichas de empresa', (select count(*) from public.company c where c.id = e.id)::text from e
  union all
  -- quieta: solo la escribe conta_empresa_eliminar, y aquí se mira una empresa
  select 'La copia · registros de eliminación', count(*)::text from public.conta_empresa_eliminada
   where company_id = '64cf9874-e138-4a78-bf58-a5c8ee492896' and estado = 'eliminada'
) t order by clave;
