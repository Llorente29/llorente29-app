-- scripts/conta/produccion/cuentas/crm-cobranza-sin-responsable.sql
--
-- CRMCSR · Cobranza sin responsable (1015) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no cambia datos al aplicarse: no tiene que moverse nada. Por cuenta (regla 9) y con un corte fijo (el 18/12/2026
-- a las 00:00 de Madrid): las tareas de cobranza (conta_crm_cobranza_mes) y las notas de las fichas; y los totales de toda
-- la base, que salen aunque el CRM esté vacío. La columna sin_responsable no existe antes: no se cuenta aquí.
select clave, valor from (
  select 1 o, 'cuenta ' || m.account_id || ' · tareas de cobranza' clave, count(*)::text valor
    from public.conta_crm_cobranza_mes m where m.creado_at < timestamptz '2026-12-18 00:00:00+01'
   group by m.account_id
  union all
  select 2, 'cuenta ' || n.account_id || ' · notas y llamadas de fichas', count(*)::text
    from public.conta_crm_cliente_nota n where n.creado_at < timestamptz '2026-12-18 00:00:00+01'
   group by n.account_id
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 3, 'todas las cuentas · tareas de cobranza', count(*)::text from public.conta_crm_cobranza_mes where creado_at < timestamptz '2026-12-18 00:00:00+01'
  union all
  select 4, 'todas las cuentas · notas y llamadas de fichas', count(*)::text from public.conta_crm_cliente_nota where creado_at < timestamptz '2026-12-18 00:00:00+01'
) x order by o, clave;
