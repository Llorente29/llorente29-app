-- scripts/conta/produccion/cuentas/r23h2-aplicar-segundo-plano.sql
--
-- R23h2 · «Aplicar los que se arreglan solos» en segundo plano (20261130T1700) · LO QUE CUENTA LA TANDA, antes y después.
-- SOLO LEE. SOLO NÚMEROS (T11). Al aplicarse no cambia ningún dato: cambia una función, añade una tabla, funciones y un
-- cron. Corte fijo (W06): antes del 30/11/2026 a las 17:00 de Madrid.
--   1. Por empresa: datos escritos en las fichas desde «Datos de los clientes» (conta_cliente_dato_cambio), por cómo.
--   2. Por cuenta: clientes con datos fiscales y, de ellos, con calle, código postal, ciudad, correo y teléfono.
with cli as (
  select p.account_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.email, f.phone
    from public.party p join public.customer_fiscal f on f.party_id = p.id
   where p.created_at < timestamptz '2026-11-30 17:00:00+01'
)
select clave, valor from (
  select 1 o, 'empresa ' || company_id || ' · datos escritos (' || como || ')' clave, count(*)::text valor from public.conta_cliente_dato_cambio
   where hecho_at < timestamptz '2026-11-30 17:00:00+01' group by company_id, como
  union all select 2, 'cuenta ' || account_id || ' · clientes con datos fiscales', count(*)::text from cli group by account_id
  union all select 2, 'cuenta ' || account_id || ' · con calle', count(*) filter (where nullif(btrim(fiscal_street), '') is not null)::text from cli group by account_id
  union all select 2, 'cuenta ' || account_id || ' · con código postal', count(*) filter (where nullif(btrim(fiscal_postal_code), '') is not null)::text from cli group by account_id
  union all select 2, 'cuenta ' || account_id || ' · con ciudad', count(*) filter (where nullif(btrim(fiscal_city), '') is not null)::text from cli group by account_id
  union all select 2, 'cuenta ' || account_id || ' · con correo', count(*) filter (where nullif(btrim(email), '') is not null)::text from cli group by account_id
  union all select 2, 'cuenta ' || account_id || ' · con teléfono', count(*) filter (where nullif(btrim(phone), '') is not null)::text from cli group by account_id
) x order by o, clave;
