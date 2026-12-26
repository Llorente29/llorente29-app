-- scripts/conta/produccion/cuentas/gre1-grupos-de-empresas.sql
--
-- GRE1 · los grupos de empresas · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, solo números (el registro es público).
-- La tanda solo añade: las tres medidas son iguales a los dos lados. Con corte fijo, el 26/12 a las 06:00.
--   1. Empresas dadas de alta: la tanda no toca ninguna.
--   2. Asientos validados: un informe no apunta nada.
--   3. El debe de esos asientos: ni un céntimo distinto.
select clave, valor from (
  -- quieta: corte fijo por el día en que se dieron de alta
  select 1 o, 'Empresas' clave, (select count(*) from public.company c where c.created_at < timestamptz '2026-12-26 06:00:00+00')::text valor
  union all
  -- quieta: corte fijo por el día en que se crearon
  select 2, 'Asientos validados', (select count(*) from public.journal_entry e where e.status = 'validado' and e.created_at < timestamptz '2026-12-26 06:00:00+00')::text
  union all
  -- quieta: corte fijo por el día en que se crearon
  select 3, 'Debe de esos asientos', (select coalesce(sum(l.debit), 0) from public.journal_line l join public.journal_entry e on e.id = l.entry_id
    where e.status = 'validado' and e.created_at < timestamptz '2026-12-26 06:00:00+00')::text
) t order by o;
