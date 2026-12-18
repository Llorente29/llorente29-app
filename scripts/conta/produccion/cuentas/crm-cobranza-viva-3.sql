-- scripts/conta/produccion/cuentas/crm-cobranza-viva-3.sql
--
-- CBV3 · Cobranza viva, «carta» (1400 y 1401) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no cambia datos al aplicarse: no tiene que moverse nada. Por cuenta (regla 9) y con un corte fijo (el 18/12/2026
-- a las 00:00 de Madrid): las gestiones de la cobranza por tipo y los avisos de impagado enviados (conta_recobro_aviso,
-- cuenta A, que la tanda no toca); y los totales de toda la base, que salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || g.account_id || ' · gestiones de cobranza · ' || g.tipo clave, count(*)::text valor
    from public.conta_crm_cobranza_gestion g where g.creado_at < timestamptz '2026-12-18 00:00:00+01'
   group by g.account_id, g.tipo
  union all
  select 2, 'cuenta ' || a.account_id || ' · avisos de impagado enviados', count(*)::text
    from public.conta_recobro_aviso a where a.creado_at < timestamptz '2026-12-18 00:00:00+01' and a.estado = 'enviado'
   group by a.account_id
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 3, 'todas las cuentas · gestiones de cobranza', count(*)::text from public.conta_crm_cobranza_gestion where creado_at < timestamptz '2026-12-18 00:00:00+01'
  union all
  select 4, 'todas las cuentas · avisos de impagado enviados', count(*)::text from public.conta_recobro_aviso where creado_at < timestamptz '2026-12-18 00:00:00+01' and estado = 'enviado'
) x order by o, clave;
