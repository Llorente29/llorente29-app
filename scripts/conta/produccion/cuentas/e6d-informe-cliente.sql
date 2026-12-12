-- scripts/conta/produccion/cuentas/e6d-informe-cliente.sql
--
-- E6d · Los datos del informe para el cliente · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0300 añade cuatro
-- funciones que solo leen: cambia que existan (antes 0, después 4; deshecha, 0). No cambia nada del libro: los apuntes,
-- el debe y el haber de todas las cuentas juntas. Corte fijo: lo creado antes del 08/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'funciones del informe para el cliente (antes 0, después 4)' clave,
         ((to_regprocedure('public._conta_informe_apuntes(uuid,date,date)') is not null)::int
        + (to_regprocedure('public._conta_informe_linea(uuid,text,text,text,numeric)') is not null)::int
        + (to_regprocedure('public._conta_informe_estado(text,text,jsonb)') is not null)::int
        + (to_regprocedure('public.conta_informe_cliente(uuid,date,text)') is not null)::int)::text valor
  union all
  select 2, 'todas las cuentas · apuntes del libro: filas · debe · haber (no se mueve)',
         count(*) || ' · ' || coalesce(sum(l.debit), 0) || ' · ' || coalesce(sum(l.credit), 0)
    from public.journal_line l where l.created_at < timestamptz '2026-12-08 00:00:00+01'
) t order by o;
