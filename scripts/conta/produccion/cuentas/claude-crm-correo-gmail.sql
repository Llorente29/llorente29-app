-- scripts/conta/produccion/cuentas/claude-crm-correo-gmail.sql
--
-- CW2 · El correo del CRM (0720) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0720 añade una tabla, columnas que admiten nulos y funciones, y reemplaza tres funciones de la CW1 con la misma
-- firma: no cambia ninguna fila de lo que existe. Se mide que el canal de la CW1 no se mueve (conversaciones y
-- mensajes por cuenta y canal, regla 9) y que los buzones nacen vacíos. Corte fijo: lo creado antes del 11/12/2026 a
-- las 00:00 de Madrid (el canal puede recibir WhatsApp a mitad del ensayo).
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · conversaciones ' || c.canal clave, count(*)::text valor
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-11 00:00:00+01' group by c.account_id, c.canal
  union all
  select 2, 'cuenta ' || m.account_id || ' · mensajes ' || m.direccion, count(*)::text
    from public.conta_crm_canal_mensaje m where m.momento_at < timestamptz '2026-12-11 00:00:00+01' group by m.account_id, m.direccion
  union all
  select 3, 'todas las cuentas · tablas del canal del CRM que existen', count(*)::text
    from pg_class where relnamespace = 'public'::regnamespace and relname like 'conta\_crm\_canal\_%' and relkind = 'r'
) t order by o, clave;
