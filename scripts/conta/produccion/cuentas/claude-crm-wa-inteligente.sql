-- scripts/conta/produccion/cuentas/claude-crm-wa-inteligente.sql
--
-- CW8 · El número inteligente de WhatsApp (1805) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1805 añade (tablas, columnas que admiten nulos, funciones) y pone disparadores que no hacen nada sin ajustes:
-- no tiene que moverse nada. Se mide, por cuenta (regla 9), conversaciones de WhatsApp por estado y con responsable,
-- y mensajes de WhatsApp, con un corte fijo (el 12/12/2026 a las 18:00 de Madrid), y unos totales de toda la base,
-- que salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · conversaciones de WhatsApp · ' || c.estado clave, count(*)::text valor
    from public.conta_crm_canal_conversacion c where c.canal = 'whatsapp' and c.creado_at < timestamptz '2026-12-12 18:00:00+01'
   group by c.account_id, c.estado
  union all
  select 2, 'cuenta ' || c.account_id || ' · conversaciones de WhatsApp con responsable', count(*)::text
    from public.conta_crm_canal_conversacion c where c.canal = 'whatsapp' and c.responsable is not null and c.creado_at < timestamptz '2026-12-12 18:00:00+01'
   group by c.account_id
  union all
  select 3, 'cuenta ' || m.account_id || ' · mensajes de WhatsApp ' || m.direccion, count(*)::text
    from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id
   where c.canal = 'whatsapp' and m.momento_at < timestamptz '2026-12-12 18:00:00+01' group by m.account_id, m.direccion
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 4, 'todas las cuentas · conversaciones del canal', count(*)::text from public.conta_crm_canal_conversacion
   where creado_at < timestamptz '2026-12-12 18:00:00+01'
  union all
  select 5, 'todas las cuentas · mensajes del canal', count(*)::text from public.conta_crm_canal_mensaje
   where momento_at < timestamptz '2026-12-12 18:00:00+01'
) x order by o, clave;
