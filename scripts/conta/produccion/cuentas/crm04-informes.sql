-- scripts/conta/produccion/cuentas/crm04-informes.sql
--
-- CRM04 · Los informes del CRM (1440) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade tablas y funciones conta_crm_inf_* nuevas y del CRM solo lee: no cambia ninguna fila que exista.
-- Se mide que lo que lee no se mueve, por cuenta (regla 9): las fichas, su historial y sus tareas.
-- Corte fijo: lo creado antes del 11/12/2026 a las 00:00 de Madrid. Además, los totales de toda la base (etiquetados
-- así, regla 9): el CRM puede estar vacío en producción, y sin filas no hay medida que comparar.
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · fichas, historial y tareas del CRM' clave,
         (select count(*) from public.conta_crm_registro where creado_at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_actividad where at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_tarea where creado_at < timestamptz '2026-12-11 00:00:00+01') valor
  union all
  select 1 o, 'cuenta ' || r.account_id || ' · fichas del CRM' clave, count(*)::text valor
    from public.conta_crm_registro r where r.creado_at < timestamptz '2026-12-11 00:00:00+01' group by r.account_id
  union all
  select 2, 'cuenta ' || a.account_id || ' · historial del CRM', count(*)::text
    from public.conta_crm_actividad a where a.at < timestamptz '2026-12-11 00:00:00+01' group by a.account_id
  union all
  select 3, 'cuenta ' || t.account_id || ' · tareas del CRM', count(*)::text
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-11 00:00:00+01' group by t.account_id
) t order by o, clave;
