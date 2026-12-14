-- scripts/conta/produccion/cuentas/crm19-horarios.sql
--
-- CRM19 · Horarios y ausencias (1235 y 1236) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade tablas
-- y funciones y cambia cuatro funciones con la misma firma: no cambia ninguna fila. Se mide que las colas, su gente,
-- las conversaciones con responsable y las fichas no se mueven, en toda la base (etiquetado así, regla 9) y por
-- cuenta. Corte fijo: lo creado antes del 14/12/2026 a las 12:00 de Madrid (entran conversaciones y fichas a todas horas).
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · conversaciones' clave, count(*)::text valor
    from public.conta_crm_canal_conversacion where creado_at < timestamptz '2026-12-14 12:00:00+01'
  union all
  select 2, 'toda la base (todas las cuentas) · conversaciones con responsable', count(*)::text
    from public.conta_crm_canal_conversacion where responsable is not null and creado_at < timestamptz '2026-12-14 12:00:00+01'
  union all
  select 3, 'toda la base (todas las cuentas) · fichas', count(*)::text
    from public.conta_crm_registro where creado_at < timestamptz '2026-12-14 12:00:00+01'
  union all
  select 4, 'cuenta ' || c.account_id || ' · conversaciones', count(*)::text
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-14 12:00:00+01' group by c.account_id
) t order by o, clave;
