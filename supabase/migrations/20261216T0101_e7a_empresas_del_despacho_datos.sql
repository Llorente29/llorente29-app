-- supabase/migrations/20261216T0101_e7a_empresas_del_despacho_datos.sql
--
-- E7a · Rellena conta_despacho_empresa (0100) con lo que ya hay. SOLO INSERTA en la tabla nueva (on conflict do nothing):
-- no cambia ninguna fila que exista. Ningún NIF ni nombre en el fichero: se casa por ids y por NIF dentro de la base.
--
--   1. Las empresas de la propia cuenta de cada despacho (accounts.tax_advisor_since): una fila cada una, con su código de
--      ERP10 si lo tiene (conta_erp10_salida_empresa.codigo_erp10) y su ficha de cliente del despacho si hay UNA sola con
--      su mismo NIF. En QBO, medido: dos (las dos con código de ERP10).
--   2. Las empresas de OTRAS cuentas de Sumied cuyo NIF es el de UNA sola ficha de cliente del despacho, y que son la
--      única empresa de Sumied con ese NIF: «tiene su propia cuenta en Sumied», enlazada POR EMPRESA. En QBO, medido:
--      cuatro, de dos cuentas (una de ellas con tres sociedades; una con código de ERP10). Las de una cuenta de
--      demostración solo se enlazan con un despacho de demostración.
--   3. Lo que hoy dice conta_gestoria_cliente.cuenta_propia_account_id (por cuenta), cuando esa cuenta tiene UNA sola
--      empresa: la misma, ahora por empresa (hoy, solo la cuenta de demostración). Con varias, no se adivina.
--   El origen es 'erp10' si la empresa tiene código de ERP10; si no, 'sumied'.
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T0101_e7a_empresas_del_despacho_datos.down.sql (borra solo las filas que
-- esta tanda puso y nadie ha tocado después).

-- 1 · Las de la propia cuenta del despacho
insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id)
select c.account_id, s.codigo_erp10, case when s.codigo_erp10 is not null then 'erp10' else 'sumied' end, c.id,
       (select min(g.party_id::text)::uuid from public.conta_gestoria_cliente g join public.party p on p.id = g.party_id
         where g.account_id = c.account_id and upper(regexp_replace(p.tax_id, '[\s.\-]', '', 'g')) = upper(regexp_replace(c.tax_id, '[\s.\-]', '', 'g'))
        having count(*) = 1)
  from public.company c
  join public.accounts a on a.id = c.account_id and a.tax_advisor_since is not null and a.deleted_at is null
  left join public.conta_erp10_salida_empresa s on s.company_id = c.id and s.codigo_erp10 ~ '^[0-9A-Za-z]{1,10}$'
on conflict do nothing;

-- 2 · Las de otras cuentas, por NIF dentro de la base
with clientes as (
  select g.account_id despacho, g.party_id, upper(regexp_replace(p.tax_id, '[\s.\-]', '', 'g')) nif, coalesce(a.is_demo, false) demo
    from public.conta_gestoria_cliente g
    join public.party p on p.id = g.party_id
    join public.accounts a on a.id = g.account_id and a.tax_advisor_since is not null and a.deleted_at is null
   where nullif(btrim(p.tax_id), '') is not null
), unicos as (
  select despacho, nif, min(party_id::text)::uuid party_id, bool_or(demo) demo from clientes group by despacho, nif having count(*) = 1
), empresas as (
  select c.id, c.account_id, upper(regexp_replace(c.tax_id, '[\s.\-]', '', 'g')) nif, coalesce(a.is_demo, false) demo
    from public.company c join public.accounts a on a.id = c.account_id and a.deleted_at is null
   where nullif(btrim(c.tax_id), '') is not null
), empresas_unicas as (
  select nif, min(id::text)::uuid id from empresas group by nif having count(*) = 1
)
insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id)
select u.despacho, s.codigo_erp10, case when s.codigo_erp10 is not null then 'erp10' else 'sumied' end, e.id, u.party_id
  from unicos u
  join empresas_unicas eu on eu.nif = u.nif
  join empresas e on e.id = eu.id
  left join public.conta_erp10_salida_empresa s on s.company_id = e.id and s.codigo_erp10 ~ '^[0-9A-Za-z]{1,10}$'
 where e.account_id <> u.despacho
   and (not e.demo or u.demo)
on conflict do nothing;

-- 3 · Lo que hoy está por cuenta, cuando la cuenta tiene una sola empresa
insert into public.conta_despacho_empresa (account_id, origen, company_id, party_id)
select g.account_id, 'sumied', (select min(c.id::text)::uuid from public.company c where c.account_id = g.cuenta_propia_account_id), g.party_id
  from public.conta_gestoria_cliente g
  join public.accounts a on a.id = g.account_id and a.tax_advisor_since is not null and a.deleted_at is null
 where g.cuenta_propia_account_id is not null
   and (select count(*) from public.company c where c.account_id = g.cuenta_propia_account_id) = 1
on conflict do nothing;
