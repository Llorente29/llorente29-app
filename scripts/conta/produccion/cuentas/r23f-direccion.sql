-- scripts/conta/produccion/cuentas/r23f-direccion.sql
--
-- R23f · La dirección por partes (20261130T0550 y 0551) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO
-- NÚMEROS (T11): ni un nombre ni una dirección. Por cuenta y por empresa (regla 9). Corte fijo (W06): clientes creados
-- antes del 30/11/2026 a las 06:00 de Madrid. La tanda no cambia ninguna ficha: antes y después tienen que dar lo mismo.
--   1. Por cuenta: clientes que vinieron del CRM con datos fiscales; con calle, con código postal y con ciudad.
--   2. Por empresa, los clientes de las líneas de Cegid de noviembre (los que se facturan este mes): con la dirección
--      completa (calle, código postal y ciudad) y sin ciudad.
with cli as (
  select f.account_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city from public.customer_fiscal f
    join public.conta_gestoria_cliente g on g.party_id = f.party_id and g.account_id = f.account_id
    join public.party p on p.id = f.party_id
   where p.created_at < timestamptz '2026-11-30 06:00:00+01'
), nov as (
  select distinct i.company_id, c.party_id from public.conta_cegid_incidencia i
    join public.conta_cobro_cliente c on c.company_id = i.company_id and c.codigo_cliente = i.cliente
    join public.party p on p.id = c.party_id
   where i.mes = '2026-11' and p.created_at < timestamptz '2026-11-30 06:00:00+01'
), novf as (
  select n.company_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city from nov n left join public.customer_fiscal f on f.party_id = n.party_id
)
select clave, valor from (
  select 1 o, 'cuenta ' || account_id || ' · clientes del CRM con datos fiscales' clave, count(*)::text valor from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con calle', count(*) filter (where nullif(btrim(fiscal_street), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con código postal', count(*) filter (where nullif(btrim(fiscal_postal_code), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con ciudad', count(*) filter (where nullif(btrim(fiscal_city), '') is not null)::text from cli group by account_id
  union all select 2, 'empresa ' || company_id || ' · noviembre · clientes', count(*)::text from novf group by company_id
  union all select 2, 'empresa ' || company_id || ' · noviembre · con la dirección completa', count(*) filter (where nullif(btrim(fiscal_street), '') is not null
          and nullif(btrim(fiscal_postal_code), '') is not null and nullif(btrim(fiscal_city), '') is not null)::text from novf group by company_id
  union all select 2, 'empresa ' || company_id || ' · noviembre · sin ciudad', count(*) filter (where nullif(btrim(fiscal_city), '') is null)::text from novf group by company_id
) x order by o, clave;
