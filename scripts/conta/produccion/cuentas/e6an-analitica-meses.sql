-- scripts/conta/produccion/cuentas/e6an-analitica-meses.sql
--
-- E6an · La analítica mes a mes · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0410 añade una función que solo
-- lee: cambia que exista (antes 0, después 1; deshecha, 0). No cambia nada del libro: los apuntes (debe y haber de todas
-- las cuentas). Corte fijo: lo creado antes del 08/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'función de la analítica mes a mes (antes 0, después 1)' clave,
         (to_regprocedure('public.conta_analitica_meses(uuid,date)') is not null)::int::text valor
  union all
  select 2, 'todas las cuentas · apuntes del libro: filas · debe · haber (no se mueve)',
         count(*) || ' · ' || coalesce(sum(l.debit), 0) || ' · ' || coalesce(sum(l.credit), 0)
    from public.journal_line l where l.created_at < timestamptz '2026-12-08 00:00:00+01'
) t order by o;
