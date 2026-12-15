-- scripts/conta/produccion/cuentas/sus2-pedir-motivo.sql
--
-- SUS2 · Pedir motivo con un cliente suspendido (2141 y 2142) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La
-- tanda añade columnas que admiten nulos y funciones, amplía un CHECK y pone un disparador en conta_cliente_suspension: no
-- cambia ninguna fila (la pausa de tareas va apagada de serie). Se mide que las tareas del CRM, la línea de tiempo de las
-- suspensiones y los ajustes de antes no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo:
-- lo creado antes del 14/12/2026 a las 21:41 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · tareas del CRM por estado: ' || coalesce(estado, '(de antes)') clave, count(*)::text valor
    from public.conta_crm_tarea where creado_at < timestamptz '2026-12-14 21:41:00+01' group by estado
  union all
  select 2, 'cuenta ' || account_id || ' · tareas del CRM abiertas', count(*)::text
    from public.conta_crm_tarea where creado_at < timestamptz '2026-12-14 21:41:00+01' and hecha_at is null and archivado_at is null group by account_id
  union all
  select 3, 'toda la base (todas las cuentas) · tareas del CRM esperando con motivo', count(*)::text
    from public.conta_crm_tarea where creado_at < timestamptz '2026-12-14 21:41:00+01' and esperando_motivo is not null
  union all
  select 4, 'toda la base (todas las cuentas) · línea de tiempo de suspensiones por tipo: ' || tipo, count(*)::text
    from public.conta_cliente_suspension_evento where cuando < timestamptz '2026-12-14 21:41:00+01' group by tipo
  union all
  select 5, 'toda la base (todas las cuentas) · suspensiones vivas', count(*)::text
    from public.conta_cliente_suspension where desde_at < timestamptz '2026-12-14 21:41:00+01' and levantada_at is null
  union all
  select 6, 'toda la base (todas las cuentas) · ajustes de cliente suspendido', count(*)::text
    from public.conta_recobro_suspension_ajuste where cambiado_at < timestamptz '2026-12-14 21:41:00+01'
) t order by o, clave;
