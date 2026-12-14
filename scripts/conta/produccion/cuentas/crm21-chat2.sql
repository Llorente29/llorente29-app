-- scripts/conta/produccion/cuentas/crm21-chat2.sql
--
-- CRM21 · Chat interno, fase 2 (1605 y 1606) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade
-- tablas y funciones, cambia una función con la misma firma y programa un pg_cron: no cambia ninguna fila. Se mide que
-- los chats, sus mensajes y los avisos de antes no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta.
-- Corte fijo: lo creado antes del 14/12/2026 a las 16:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · comentarios por objeto: ' || objeto clave, count(*)::text valor
    from public.conta_crm_comentario where creado_at < timestamptz '2026-12-14 16:00:00+01' group by objeto
  union all
  select 2, 'toda la base (todas las cuentas) · avisos', count(*)::text
    from public.conta_crm_aviso where creado_at < timestamptz '2026-12-14 16:00:00+01'
  union all
  select 3, 'toda la base (todas las cuentas) · chats por tipo: ' || tipo, count(*)::text
    from public.conta_crm_chat where creado_at < timestamptz '2026-12-14 16:00:00+01' group by tipo
  union all
  select 4, 'cuenta ' || c.account_id || ' · comentarios', count(*)::text
    from public.conta_crm_comentario c where c.creado_at < timestamptz '2026-12-14 16:00:00+01' group by c.account_id
) t order by o, clave;
