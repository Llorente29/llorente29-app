-- scripts/conta/produccion/cuentas/crm-tareas-recuperar-15h.sql
--
-- TAUTO2 · Recuperación de las 15 h · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La migración solo añade filas pendientes a la cola de análisis (marcadas con origen). Se mide, por cuenta (regla 9),
-- lo marcado, lo que no, y el total de la cola, con un corte fijo (17/12/2026, 22:30 de Madrid).
select clave, valor from (
  select 1 o, 'cuenta ' || a.account_id || ' · cola, filas recuperadas (origen)' clave, count(*)::text valor
    from public.conta_crm_mensaje_analisis a where a.creado_at < timestamptz '2026-12-17 22:30:00+01' and to_jsonb(a) ->> 'origen' = 'recuperar_15h_20261217' group by a.account_id
  union all
  select 2, 'cuenta ' || a.account_id || ' · cola, resto', count(*)::text
    from public.conta_crm_mensaje_analisis a where a.creado_at < timestamptz '2026-12-17 22:30:00+01' and to_jsonb(a) ->> 'origen' is distinct from 'recuperar_15h_20261217' group by a.account_id
  union all
  select 3, 'todas las cuentas · cola', count(*)::text from public.conta_crm_mensaje_analisis where creado_at < timestamptz '2026-12-17 22:30:00+01'
) x order by o, clave;
