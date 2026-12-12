-- scripts/conta/produccion/cuentas/crm09-chats-recientes.sql
--
-- CRM09 · Las conversaciones copiadas de Bitrix24, bien en la bandeja (1920) · LO QUE CUENTA LA TANDA, antes y después.
-- SOLO LEE. La tanda añade tres columnas que admiten nulos y cambia una función: no cambia ninguna fila. Se mide que
-- las conversaciones de la bandeja no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte fijo:
-- lo creado antes del 12/12/2026 a las 00:00 de Madrid (la copia crea conversaciones nuevas en cada pasada).
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · conversaciones de la bandeja' clave,
         (select count(*) from public.conta_crm_canal_conversacion where creado_at < timestamptz '2026-12-12 00:00:00+01')::text valor
  union all
  select 1, 'cuenta ' || c.account_id || ' · conversaciones de la bandeja', count(*)::text
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-12 00:00:00+01' group by c.account_id
) t order by o, clave;
