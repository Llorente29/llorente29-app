-- scripts/conta/produccion/cuentas/sus1-cliente-suspendido.sql
--
-- SUS1 · Cliente suspendido (1912 y 1913) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade tablas y
-- funciones y pone un disparador nuevo en conta_recobro_suspension y otro en conta_recibo_control: no cambia ninguna fila.
-- Se mide que las suspensiones, los avisos de impagado, los chats y los avisos del CRM de antes no se mueven, en toda la base (etiquetado así, regla 9) y
-- por cuenta. Corte fijo: lo creado antes del 14/12/2026 a las 19:12 de Madrid. Los recibos no se cuentan: no tienen
-- fecha de alta y la lectura de GoCardless los rehace cada noche.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · suspensiones de recibo por estado: ' || estado clave, count(*)::text valor
    from public.conta_recobro_suspension where creado_at < timestamptz '2026-12-14 19:12:00+01' group by estado
  union all
  select 2, 'toda la base (todas las cuentas) · avisos de impagado por estado: ' || estado, count(*)::text
    from public.conta_recobro_aviso where creado_at < timestamptz '2026-12-14 19:12:00+01' group by estado
  union all
  select 3, 'cuenta ' || a.account_id || ' · avisos de impagado', count(*)::text
    from public.conta_recobro_aviso a where a.creado_at < timestamptz '2026-12-14 19:12:00+01' group by a.account_id
  union all
  select 4, 'toda la base (todas las cuentas) · chats del CRM por tipo: ' || tipo, count(*)::text
    from public.conta_crm_chat where creado_at < timestamptz '2026-12-14 19:12:00+01' group by tipo
  union all
  select 5, 'toda la base (todas las cuentas) · avisos del CRM', count(*)::text
    from public.conta_crm_aviso where creado_at < timestamptz '2026-12-14 19:12:00+01'
) t order by o, clave;
