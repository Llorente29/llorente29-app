-- scripts/conta/produccion/cuentas/crm17-roles.sql
--
-- CRM17 · Roles y permisos (1035) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade la tabla de
-- roles del despacho y funciones, cambia la comprobación de conta_crm_rol.rol (solo amplía) y vuelve a escribir
-- políticas y funciones de permisos: no cambia ninguna fila. Se mide que las fichas, las tareas con responsable y los
-- roles puestos no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado antes
-- del 13/12/2026 a las 11:00 de Madrid (las fichas y las tareas nuevas entran a todas horas).
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · roles del CRM puestos' clave,
         (select count(*) from public.conta_crm_rol)::text valor
  union all
  select 1, 'toda la base (todas las cuentas) · fichas', count(*)::text
    from public.conta_crm_registro where creado_at < timestamptz '2026-12-13 11:00:00+01'
  union all
  select 2, 'toda la base (todas las cuentas) · tareas con responsable', count(*)::text
    from public.conta_crm_tarea where responsable_id is not null and creado_at < timestamptz '2026-12-13 11:00:00+01'
  union all
  select 3, 'cuenta ' || t.account_id || ' · tareas con responsable', count(*)::text
    from public.conta_crm_tarea t where t.responsable_id is not null and t.creado_at < timestamptz '2026-12-13 11:00:00+01' group by t.account_id
) t order by o, clave;
