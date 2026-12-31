-- TE4 · El visto bueno que llega tarde · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 24/12/2026 a las 21:00 de Madrid. La tanda cambia una función y añade dos, solo internas: no mueve ninguna fila.
select clave, valor from (
  -- quieta: corte fijo por el día en que se apuntaron
  select 1 o, 'cargos extra (todas las cuentas)' clave, count(*)::text valor from public.conta_cargo_extra where creado_at < timestamptz '2026-12-24 21:00:00+01'
  union all
  -- quieta: corte fijo por el día en que se prepararon
  select 2, 'notas de cargo (todas las cuentas)', count(*)::text from public.conta_recibo where preparado_at < timestamptz '2026-12-24 21:00:00+01'
) x order by o;
