-- scripts/conta/produccion/cuentas/crm06-chats-bitrix.sql
--
-- CRM06 · Las conversaciones de Bitrix24 en la bandeja (1705) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade una función: no cambia ninguna fila. Se mide que la bandeja no se mueve, en toda la base
-- (etiquetado así, regla 9) y por cuenta. Corte fijo: lo creado antes del 12/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · conversaciones y mensajes de la bandeja' clave,
         (select count(*) from public.conta_crm_canal_conversacion where creado_at < timestamptz '2026-12-12 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_canal_mensaje where momento_at < timestamptz '2026-12-12 00:00:00+01') valor
  union all
  select 1, 'cuenta ' || c.account_id || ' · conversaciones de la bandeja', count(*)::text
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-12 00:00:00+01' group by c.account_id
) t order by o, clave;
