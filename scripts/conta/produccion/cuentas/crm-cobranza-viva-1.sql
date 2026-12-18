-- scripts/conta/produccion/cuentas/crm-cobranza-viva-1.sql
--
-- CBV1 · Cobranza viva (0030) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0030 solo añade y no cambia datos al aplicarse: no tiene que moverse nada. Por cuenta (regla 9) y con un corte fijo
-- (el 18/12/2026 a las 00:00 de Madrid): las tareas del CRM y las plantillas de tareas de cada cuenta; y los totales de
-- toda la base, que salen aunque el CRM esté vacío. Las tablas nuevas no existen antes: no se cuentan aquí.
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · tareas del CRM' clave, count(*)::text valor
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-18 00:00:00+01'
   group by t.account_id
  union all
  select 2, 'cuenta ' || p.account_id || ' · plantillas de tareas', count(*)::text
    from public.conta_crm_tarea_plantilla p where p.creado_at < timestamptz '2026-12-18 00:00:00+01'
   group by p.account_id
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 3, 'todas las cuentas · tareas del CRM', count(*)::text from public.conta_crm_tarea where creado_at < timestamptz '2026-12-18 00:00:00+01'
  union all
  select 4, 'todas las cuentas · plantillas de tareas', count(*)::text from public.conta_crm_tarea_plantilla where creado_at < timestamptz '2026-12-18 00:00:00+01'
) x order by o, clave;
