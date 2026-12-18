-- scripts/conta/produccion/cuentas/crm-cobranza-viva-4.sql
--
-- CBV4 · Cobranza viva, promesas (1900 y 1901) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no cambia datos al aplicarse: no tiene que moverse nada. Por cuenta (regla 9) y con un corte fijo (el 18/12/2026
-- a las 00:00 de Madrid): las gestiones de la cobranza (por tipo, y cuántas son promesas con importe), las tareas «Promesa
-- incumplida» (que hoy no hay ninguna: la cobranza está apagada) y la cobranza encendida por cuenta; y los totales de toda la
-- base, que salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || g.account_id || ' · gestiones de cobranza · ' || g.tipo clave, count(*)::text valor
    from public.conta_crm_cobranza_gestion g where g.creado_at < timestamptz '2026-12-18 00:00:00+01'
   group by g.account_id, g.tipo
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas «Promesa incumplida»', count(*)::text
    from public.conta_crm_tarea t where t.titulo like 'Promesa incumplida:%' and t.creado_at < timestamptz '2026-12-18 00:00:00+01'
   group by t.account_id
  union all
  select 3, 'cuenta ' || a.account_id || ' · cobranza encendida', a.encendida::text
    from public.conta_crm_cobranza_ajuste a where a.cambiado_at < timestamptz '2026-12-18 00:00:00+01'
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 4, 'todas las cuentas · gestiones de cobranza', count(*)::text from public.conta_crm_cobranza_gestion where creado_at < timestamptz '2026-12-18 00:00:00+01'
  union all
  select 5, 'todas las cuentas · tareas «Promesa incumplida»', count(*)::text from public.conta_crm_tarea where titulo like 'Promesa incumplida:%' and creado_at < timestamptz '2026-12-18 00:00:00+01'
  union all
  select 6, 'todas las cuentas · cobranzas encendidas', count(*)::text from public.conta_crm_cobranza_ajuste where encendida and cambiado_at < timestamptz '2026-12-18 00:00:00+01'
) x order by o, clave;
