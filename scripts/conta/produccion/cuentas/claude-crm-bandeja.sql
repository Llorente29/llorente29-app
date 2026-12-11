-- scripts/conta/produccion/cuentas/claude-crm-bandeja.sql
--
-- CW6 · La bandeja buena del CRM (1850) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1850 solo añade (tres columnas que admiten nulos en conta_crm_canal_mensaje, un índice y funciones nuevas): no
-- tiene que moverse nada. Se mide, por cuenta (regla 9), conversaciones y mensajes del canal, con un corte fijo (el
-- 11/12/2026 a las 19:00 de Madrid: el canal recibe correo a mitad del ensayo), y unos totales de toda la base, que
-- salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · conversaciones ' || c.canal || ' · ' || c.estado clave, count(*)::text valor
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-11 19:00:00+01'
   group by c.account_id, c.canal, c.estado
  union all
  select 2, 'cuenta ' || m.account_id || ' · mensajes ' || m.direccion, count(*)::text
    from public.conta_crm_canal_mensaje m where m.momento_at < timestamptz '2026-12-11 19:00:00+01' group by m.account_id, m.direccion
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 3, 'todas las cuentas · conversaciones del canal', count(*)::text from public.conta_crm_canal_conversacion
   where creado_at < timestamptz '2026-12-11 19:00:00+01'
  union all
  select 4, 'todas las cuentas · mensajes del canal', count(*)::text from public.conta_crm_canal_mensaje
   where momento_at < timestamptz '2026-12-11 19:00:00+01'
) x order by o, clave;
