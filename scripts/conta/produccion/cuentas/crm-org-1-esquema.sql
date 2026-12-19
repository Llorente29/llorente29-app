-- scripts/conta/produccion/cuentas/crm-org-1-esquema.sql
--
-- CRMORG1 · Organigrama PR 1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade tablas y columnas nulas: no tiene que moverse nada. Por cuenta (regla 9): personas, responsables
-- por cliente y área y tareas abiertas; los mismos números antes y después.
select clave, valor from (
  select 1 o, 'cuenta ' || p.account_id || ' · personas' clave, count(*)::text valor from public.conta_crm_persona p group by p.account_id
  union all
  select 2, 'cuenta ' || r.account_id || ' · responsables por cliente y área', count(*)::text
    from public.conta_crm_cliente_responsable r group by r.account_id
  union all
  select 3, 'cuenta ' || t.account_id || ' · tareas abiertas', count(*)::text
    from public.conta_crm_tarea t where t.hecha_at is null and t.archivado_at is null group by t.account_id
) x order by o, clave;
