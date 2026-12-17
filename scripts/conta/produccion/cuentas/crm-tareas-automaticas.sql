-- scripts/conta/produccion/cuentas/crm-tareas-automaticas.sql
--
-- TAUTO · Tareas automáticas (1945) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1945 añade la cola y columnas nulas en conta_crm_tarea, y un disparador AFTER en los mensajes y las conversaciones:
-- no se mueve nada de lo que había. Sin retroactivo: aplicarla no crea ninguna tarea ni encola nada viejo. Se mide, por
-- cuenta (regla 9) y con un corte fijo (17/12/2026 a las 20:00 de Madrid), las tareas, las tareas sin responsable abiertas
-- y los mensajes de la bandeja; y el total de tareas de toda la base, que sale aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · tareas del CRM' clave, count(*)::text valor
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-17 20:00:00+01' group by t.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas abiertas sin responsable', count(*)::text
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-17 20:00:00+01' and t.responsable_id is null
     and t.hecha_at is null and t.archivado_at is null group by t.account_id
  union all
  select 3, 'cuenta ' || m.account_id || ' · mensajes de la bandeja', count(*)::text
    from public.conta_crm_canal_mensaje m where m.momento_at < timestamptz '2026-12-17 20:00:00+01' group by m.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre, también con el CRM vacío (staging).
  select 4, 'todas las cuentas · tareas del CRM', count(*)::text from public.conta_crm_tarea where creado_at < timestamptz '2026-12-17 20:00:00+01'
) x order by o, clave;
