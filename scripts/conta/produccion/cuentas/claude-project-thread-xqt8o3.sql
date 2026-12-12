-- scripts/conta/produccion/cuentas/claude-project-thread-xqt8o3.sql
--
-- CW1 · El canal de WhatsApp del CRM (1830) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1830 solo añade (cuatro tablas nuevas, sus funciones y un repaso de cada minuto): no cambia ninguna fila de lo
-- que existe. Se mide que el canal nace vacío y que los avisos de Folvy por WhatsApp (customer_notification, por
-- cuenta, regla 9) no se mueven. Corte fijo: lo creado antes del 10/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || n.account_id || ' · avisos de WhatsApp de Folvy' clave, count(*)::text valor
    from public.customer_notification n
   where n.channel = 'whatsapp' and n.created_at < timestamptz '2026-12-10 00:00:00+01'
   group by n.account_id
  union all
  select 2, 'todas las cuentas · tablas del canal del CRM que existen', count(*)::text
    from pg_class where relnamespace = 'public'::regnamespace and relname like 'conta\_crm\_canal\_%' and relkind = 'r'
) t order by o, clave;
