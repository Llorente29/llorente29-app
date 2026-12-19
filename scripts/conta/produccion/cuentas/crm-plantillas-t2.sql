-- scripts/conta/produccion/cuentas/crm-plantillas-t2.sql
--
-- T2 · Versiones de plantillas (2330) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2330 solo añade (una tabla, columnas nulas y funciones): no se mueve nada de lo que había. Se mide, por cuenta
-- (regla 9) y con un corte fijo (18/12/2026 a las 23:00 de Madrid), las plantillas de tareas, las tareas que nacieron de
-- una plantilla y las abiertas de ellas; y el total de tareas de toda la base, que sale aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || p.account_id || ' · plantillas de tareas' clave, count(*)::text valor
    from public.conta_crm_tarea_plantilla p where p.creado_at < timestamptz '2026-12-18 23:00:00+01' group by p.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas nacidas de una plantilla', count(*)::text
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-18 23:00:00+01' and t.plantilla_id is not null group by t.account_id
  union all
  select 3, 'cuenta ' || t.account_id || ' · de ellas, abiertas', count(*)::text
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-18 23:00:00+01' and t.plantilla_id is not null
     and t.hecha_at is null and t.archivado_at is null group by t.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre, también con el CRM vacío (staging).
  select 4, 'todas las cuentas · tareas del CRM', count(*)::text from public.conta_crm_tarea where creado_at < timestamptz '2026-12-18 23:00:00+01'
) x order by o, clave;
