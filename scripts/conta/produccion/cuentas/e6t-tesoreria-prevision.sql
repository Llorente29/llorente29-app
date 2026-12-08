-- scripts/conta/produccion/cuentas/e6t-tesoreria-prevision.sql
--
-- E6t · La tesorería de Análisis · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0310 añade una función que
-- solo lee: cambia que exista (antes 0, después 1; deshecha, 0). No cambia nada del libro ni de los bancos: los apuntes
-- (debe y haber de todas las cuentas) y los extractos. Corte fijo: lo creado antes del 08/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'función de la tesorería de Análisis (antes 0, después 1)' clave,
         (to_regprocedure('public.conta_tesoreria_prevision(uuid,date)') is not null)::int::text valor
  union all
  select 2, 'todas las cuentas · apuntes del libro: filas · debe · haber (no se mueve)',
         count(*) || ' · ' || coalesce(sum(l.debit), 0) || ' · ' || coalesce(sum(l.credit), 0)
    from public.journal_line l where l.created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 3, 'extractos de banco: filas · saldo de cierre (no se mueve)',
         count(*) || ' · ' || coalesce(sum(s.closing_balance), 0)
    from public.bank_statement s where s.imported_at < timestamptz '2026-12-08 00:00:00+01'
) t order by o;
