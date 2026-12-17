-- scripts/conta/produccion/cuentas/crm-fd14-documentos.sql
--
-- FD14 · Documentos de la ficha (2113) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2113 añade tablas, columnas nulas en conta_crm_archivo y funciones: no se mueve nada de lo que había. Aplicarla no
-- crea tareas ni archivos (la siembra solo escribe en la tabla nueva de requeridos, que antes no existe). Se mide, por
-- cuenta (regla 9) y con un corte fijo (17/12/2026 a las 21:00 de Madrid), los archivos del CRM y las tareas; y los
-- totales de toda la base, que salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || a.account_id || ' · archivos del CRM' clave, count(*)::text valor
    from public.conta_crm_archivo a where a.creado_at < timestamptz '2026-12-17 21:00:00+01' group by a.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas del CRM', count(*)::text
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-17 21:00:00+01' group by t.account_id
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 3, 'todas las cuentas · archivos del CRM', count(*)::text from public.conta_crm_archivo where creado_at < timestamptz '2026-12-17 21:00:00+01'
  union all
  select 4, 'todas las cuentas · tareas del CRM', count(*)::text from public.conta_crm_tarea where creado_at < timestamptz '2026-12-17 21:00:00+01'
) x order by o, clave;
