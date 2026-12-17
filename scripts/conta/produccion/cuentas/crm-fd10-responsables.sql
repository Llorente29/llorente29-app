-- scripts/conta/produccion/cuentas/crm-fd10-responsables.sql
--
-- FD10 · Responsables por área (1530) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1530 solo añade (tablas y funciones nuevas, y propuestas en sus tablas nuevas): no tiene que moverse nada de lo que
-- había. Se mide, por cuenta (regla 9), las fichas del CRM con cliente y con responsable, con un corte fijo (el 17/12/2026 a
-- las 16:00 de Madrid), y el total de fichas de toda la base, que sale aunque el CRM esté vacío. La copia de Bitrix24
-- (conta_crm_bitrix_crudo, conta_crm_fuente) no se mide: se reescribe cada 10 minutos y no tiene fecha de alta fija.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · fichas del CRM con cliente y responsable' clave, count(*)::text valor
    from public.conta_crm_registro r where r.party_id is not null and r.responsable_id is not null and r.creado_at < timestamptz '2026-12-17 16:00:00+01'
   group by r.account_id
  union all
  select 2, 'cuenta ' || r.account_id || ' · fichas del CRM con cliente', count(*)::text
    from public.conta_crm_registro r where r.party_id is not null and r.creado_at < timestamptz '2026-12-17 16:00:00+01'
   group by r.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre, también con el CRM vacío (staging).
  select 3, 'todas las cuentas · fichas del CRM', count(*)::text from public.conta_crm_registro where creado_at < timestamptz '2026-12-17 16:00:00+01'
) x order by o, clave;
