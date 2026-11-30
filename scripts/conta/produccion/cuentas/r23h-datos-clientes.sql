-- scripts/conta/produccion/cuentas/r23h-datos-clientes.sql
--
-- R23h · «Datos de los clientes» (20261130T0700, 0701 y 0702) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- SOLO NÚMEROS (T11): ni un nombre, ni un NIF, ni una dirección. Por cuenta y por empresa (regla 9). Corte fijo (W06):
-- clientes creados antes del 30/11/2026 a las 08:00 de Madrid. La tanda no cambia ninguna ficha: antes y después tienen
-- que dar lo mismo.
--   1. Por cuenta: clientes con datos fiscales; con nombre fiscal, NIF, calle, código postal, ciudad, provincia, correo y
--      teléfono.
--   2. Por cuenta: avisos de choque con Bitrix24 sin revisar.
--   3. Por empresa: clientes de cobro y con código de Cegid; clientes leídos de Cegid.
with cli as (
  select p.account_id, p.tax_id, f.legal_name, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province, f.email, f.phone
    from public.party p join public.customer_fiscal f on f.party_id = p.id
   where p.created_at < timestamptz '2026-11-30 08:00:00+01'
)
select clave, valor from (
  select 1 o, 'cuenta ' || account_id || ' · clientes con datos fiscales' clave, count(*)::text valor from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con nombre fiscal', count(*) filter (where nullif(btrim(legal_name), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con NIF', count(*) filter (where nullif(btrim(tax_id), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con calle', count(*) filter (where nullif(btrim(fiscal_street), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con código postal', count(*) filter (where nullif(btrim(fiscal_postal_code), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con ciudad', count(*) filter (where nullif(btrim(fiscal_city), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con provincia', count(*) filter (where nullif(btrim(fiscal_province), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con correo', count(*) filter (where nullif(btrim(email), '') is not null)::text from cli group by account_id
  union all select 1, 'cuenta ' || account_id || ' · con teléfono', count(*) filter (where nullif(btrim(phone), '') is not null)::text from cli group by account_id
  union all select 2, 'cuenta ' || account_id || ' · avisos de choque con Bitrix24 sin revisar', count(*)::text from public.conta_gestoria_diferencia
   where tipo = 'bitrix_cambiado' and vigente and created_at < timestamptz '2026-11-30 08:00:00+01' group by account_id
  union all select 3, 'empresa ' || company_id || ' · clientes de cobro', count(*)::text from public.conta_cobro_cliente group by company_id
  union all select 3, 'empresa ' || company_id || ' · con código de Cegid', count(codigo_cliente)::text from public.conta_cobro_cliente group by company_id
  union all select 3, 'empresa ' || company_id || ' · clientes leídos de Cegid', count(*)::text from public.conta_cegid_cliente
   where leido_at < timestamptz '2026-11-30 08:00:00+01' group by company_id
) x order by o, clave;
