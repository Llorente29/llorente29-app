-- scripts/conta/produccion/cuentas/crm05-tareas.sql
--
-- CRM05 · Las tareas y los comentarios del CRM (2010) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda añade columnas a conta_crm_tarea y conta_crm_aviso sin reescribir ninguna fila, y cambia las políticas y
-- los disparadores de conta_crm_tarea: se mide que las tareas, su historial en la ficha y los avisos no se mueven, por
-- cuenta (regla 9). Corte fijo: lo creado antes del 11/12/2026 a las 00:00 de Madrid. Además, los totales de toda la
-- base (etiquetados así, regla 9): el CRM puede estar casi vacío en producción, y sin filas no hay medida que comparar.
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · tareas, abiertas, historial de tareas y avisos del CRM' clave,
         (select count(*) from public.conta_crm_tarea where creado_at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_tarea where creado_at < timestamptz '2026-12-11 00:00:00+01' and hecha_at is null and archivado_at is null) || ' · ' ||
         (select count(*) from public.conta_crm_actividad where tipo = 'tarea' and at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_aviso where creado_at < timestamptz '2026-12-11 00:00:00+01') valor
  union all
  select 1 o, 'cuenta ' || t.account_id || ' · tareas del CRM (abiertas)' clave,
         count(*) || ' (' || count(*) filter (where t.hecha_at is null and t.archivado_at is null) || ')' valor
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-11 00:00:00+01' group by t.account_id
  union all
  select 2, 'cuenta ' || a.account_id || ' · historial de tareas en la ficha', count(*)::text
    from public.conta_crm_actividad a where a.tipo = 'tarea' and a.at < timestamptz '2026-12-11 00:00:00+01' group by a.account_id
  union all
  select 3, 'cuenta ' || v.account_id || ' · avisos del CRM', count(*)::text
    from public.conta_crm_aviso v where v.creado_at < timestamptz '2026-12-11 00:00:00+01' group by v.account_id
) t order by o, clave;
