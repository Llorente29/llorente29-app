-- scripts/conta/produccion/cuentas/crm15-personas.sql
--
-- CRM15 · Las personas del equipo (0815) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade una
-- tabla, funciones y una política: no cambia ninguna fila. Se mide que los papeles del CRM (sin cambiar desde el corte) y las tareas con
-- responsable no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado antes del
-- 13/12/2026 a las 00:00 de Madrid (las tareas nuevas entran a todas horas).
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · papeles del CRM' clave, (select count(*) from public.conta_crm_rol where cambiado_at < timestamptz '2026-12-13 00:00:00+01')::text valor
  union all
  select 1, 'toda la base (todas las cuentas) · tareas con responsable', count(*)::text
    from public.conta_crm_tarea where responsable_id is not null and creado_at < timestamptz '2026-12-13 00:00:00+01'
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas con responsable', count(*)::text
    from public.conta_crm_tarea t where t.responsable_id is not null and t.creado_at < timestamptz '2026-12-13 00:00:00+01' group by t.account_id
) t order by o, clave;
