-- scripts/conta/produccion/cuentas/crm-reparto-responsables.sql
--
-- CRMREP · Reparto de responsables (2230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2230 no cambia datos al aplicarse (lo hacen los botones de la pantalla, cuando alguien los pulsa): no tiene que
-- moverse nada. Por cuenta (regla 9) y con un corte fijo (el 17/12/2026 a las 22:00 de Madrid): las tareas abiertas con y
-- sin responsable y las fichas del CRM con responsable; y el total de tareas de toda la base, que sale aunque el CRM esté
-- vacío. La copia de Bitrix24 no se mide: se reescribe cada 5 minutos.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · tareas abiertas sin responsable' clave, count(*)::text valor
    from public.conta_crm_tarea t
   where t.responsable_id is null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-17 22:00:00+01'
   group by t.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas abiertas con responsable', count(*)::text
    from public.conta_crm_tarea t
   where t.responsable_id is not null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-17 22:00:00+01'
   group by t.account_id
  union all
  select 3, 'cuenta ' || r.account_id || ' · fichas del CRM con responsable', count(*)::text
    from public.conta_crm_registro r where r.responsable_id is not null and r.creado_at < timestamptz '2026-12-17 22:00:00+01'
   group by r.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre, también con el CRM vacío (staging).
  select 4, 'todas las cuentas · tareas del CRM', count(*)::text from public.conta_crm_tarea where creado_at < timestamptz '2026-12-17 22:00:00+01'
) x order by o, clave;
