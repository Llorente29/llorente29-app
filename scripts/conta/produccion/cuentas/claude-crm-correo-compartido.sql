-- scripts/conta/produccion/cuentas/claude-crm-correo-compartido.sql
--
-- CW4 · El correo configurable (1015) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1015 cambia el «uno por persona» del buzón por un índice equivalente para los personales, añade columnas que
-- admiten nulos, una tabla y funciones, y reemplaza cuatro funciones de la CW2 con la misma firma: no cambia ninguna
-- fila de lo que existe. Se mide que los buzones (por cuenta y estado), las conversaciones y los mensajes del canal no
-- se mueven (regla 9). Corte fijo: lo creado antes del 11/12/2026 a las 10:00 de Madrid (el canal puede recibir
-- correos y WhatsApp a mitad del ensayo).
select clave, valor from (
  select 1 o, 'cuenta ' || b.account_id || ' · buzones ' || b.estado clave, count(*)::text valor
    from public.conta_crm_canal_buzon b where b.creado_at < timestamptz '2026-12-11 10:00:00+01' group by b.account_id, b.estado
  union all
  select 2, 'cuenta ' || c.account_id || ' · conversaciones ' || c.canal, count(*)::text
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-11 10:00:00+01' group by c.account_id, c.canal
  union all
  select 3, 'cuenta ' || m.account_id || ' · mensajes ' || m.direccion, count(*)::text
    from public.conta_crm_canal_mensaje m where m.momento_at < timestamptz '2026-12-11 10:00:00+01' group by m.account_id, m.direccion
  union all
  select 4, 'todas las cuentas · tablas del canal del CRM que existen', count(*)::text
    from pg_class where relnamespace = 'public'::regnamespace and relname like 'conta\_crm\_canal\_%' and relkind = 'r'
) t order by o, clave;
