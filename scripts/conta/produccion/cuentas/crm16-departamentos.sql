-- scripts/conta/produccion/cuentas/crm16-departamentos.sql
--
-- CRM16 · Los departamentos (0905) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade dos tablas,
-- una columna que admite nulos en conta_crm_persona y funciones: no cambia ninguna fila. Se mide que las personas del
-- equipo y las tareas con responsable no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte
-- fijo: lo creado antes del 13/12/2026 a las 10:00 de Madrid (las altas y las tareas nuevas entran a todas horas).
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · personas del equipo' clave,
         (select count(*) from public.conta_crm_persona where creado_at < timestamptz '2026-12-13 10:00:00+01')::text valor
  union all
  select 1, 'toda la base (todas las cuentas) · tareas con responsable', count(*)::text
    from public.conta_crm_tarea where responsable_id is not null and creado_at < timestamptz '2026-12-13 10:00:00+01'
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas con responsable', count(*)::text
    from public.conta_crm_tarea t where t.responsable_id is not null and t.creado_at < timestamptz '2026-12-13 10:00:00+01' group by t.account_id
) t order by o, clave;
