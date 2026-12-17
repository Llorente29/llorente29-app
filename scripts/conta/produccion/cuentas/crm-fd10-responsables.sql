-- scripts/conta/produccion/cuentas/crm-fd10-responsables.sql
--
-- FD10 · Responsables por área (1530) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1530 solo añade (tablas y funciones nuevas, y propuestas en sus tablas nuevas): no tiene que moverse nada de lo que
-- había. Se mide, por cuenta (regla 9), las fichas del CRM con cliente y responsable, las empresas de Bitrix24 unidas a un
-- cliente y las empresas de la copia de Bitrix24, con un corte fijo (el 17/12/2026 a las 16:00 de Madrid), y unos totales de
-- toda la base, que salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · fichas del CRM con cliente y responsable' clave, count(*)::text valor
    from public.conta_crm_registro r where r.party_id is not null and r.responsable_id is not null and r.creado_at < timestamptz '2026-12-17 16:00:00+01'
   group by r.account_id
  union all
  select 2, 'cuenta ' || f.account_id || ' · empresas de Bitrix24 unidas a un cliente', count(*)::text
    from public.conta_crm_fuente f where f.tipo = 'company' and f.party_id is not null group by f.account_id
  union all
  select 3, 'cuenta ' || c.account_id || ' · empresas en la copia de Bitrix24', count(*)::text
    from public.conta_crm_bitrix_crudo c where c.tipo = 'company' group by c.account_id
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 4, 'todas las cuentas · fichas del CRM', count(*)::text from public.conta_crm_registro where creado_at < timestamptz '2026-12-17 16:00:00+01'
  union all
  select 5, 'todas las cuentas · fuentes del CRM', count(*)::text from public.conta_crm_fuente
) x order by o, clave;
