-- scripts/conta/produccion/cuentas/claude-crm-wa-alta.sql
--
-- CW7 · El alta guiada de WhatsApp (0955) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0955 solo añade (columnas que admiten nulos en conta_crm_canal_wa y funciones nuevas): no tiene que moverse nada.
-- Se mide, por cuenta (regla 9), números de WhatsApp por estado y mensajes de WhatsApp, con un corte fijo (el
-- 12/12/2026 a las 10:00 de Madrid), y unos totales de toda la base, que salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || w.account_id || ' · números de WhatsApp · ' || w.estado clave, count(*)::text valor
    from public.conta_crm_canal_wa w where w.creado_at < timestamptz '2026-12-12 10:00:00+01' group by w.account_id, w.estado
  union all
  select 2, 'cuenta ' || m.account_id || ' · mensajes de WhatsApp ' || m.direccion, count(*)::text
    from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id
   where c.canal = 'whatsapp' and m.momento_at < timestamptz '2026-12-12 10:00:00+01' group by m.account_id, m.direccion
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 3, 'todas las cuentas · números de WhatsApp', count(*)::text from public.conta_crm_canal_wa where creado_at < timestamptz '2026-12-12 10:00:00+01'
  union all
  select 4, 'todas las cuentas · conversaciones del canal', count(*)::text from public.conta_crm_canal_conversacion
   where creado_at < timestamptz '2026-12-12 10:00:00+01'
) x order by o, clave;
