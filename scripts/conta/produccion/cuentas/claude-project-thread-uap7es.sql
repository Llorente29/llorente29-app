-- REN12 · De qué comunidad son los clientes que hacen la renta. SOLO LEE. Solo recuentos (T11).
with cta as materialized (select account_id from public.conta_despacho_empresa group by 1 order by count(*) desc limit 1),
c as materialized (
  select distinct on (p.id) p.id, coalesce(s.estado = 'activo', false) activo,
         coalesce(nullif(btrim(c.fiscal_postal_code), ''), nullif(btrim(f.fiscal_postal_code), '')) cp,
         coalesce(nullif(btrim(c.fiscal_province), ''), nullif(btrim(f.fiscal_province), ''), nullif(btrim(e.erp10 ->> 'provincia'), '')) prov
    from public.conta_despacho_empresa e
    join cta on cta.account_id = e.account_id
    join public.party p on p.id = e.party_id and p.account_id = e.account_id
    join public.company c on c.id = e.company_id and c.account_id = e.account_id
    join public.company_tax_profile t on t.company_id = c.id and t.account_id = e.account_id
    left join public.customer_fiscal f on f.party_id = p.id and f.account_id = e.account_id
    left join public.conta_crm_cliente_estado s on s.party_id = p.id and s.account_id = e.account_id
   where t.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva') and p.archived_at is null and not public._conta_renta_es_sociedad(p.tax_id)
   order by p.id, coalesce(s.estado = 'activo', false) desc, (nullif(btrim(c.fiscal_postal_code), '') is null)),
q as (select activo, case when cp ~ '^\d{5}$' then left(cp, 2) when prov ~ '^\d{1,2}$' then lpad(prov, 2, '0') when prov ~* 'madrid' then '28' else 'no se sabe' end pr from c),
v(o, clave, valor) as (
  select n, 'provincia ' || n || ' activos', (select count(*) from q where activo and pr = lpad(n::text, 2, '0')) from generate_series(1, 52) n
  union all select 53, 'no se sabe, activos', count(*) from q where activo and pr = 'no se sabe'
  union all select 100 + n, 'provincia ' || n || ' de baja', (select count(*) from q where not activo and pr = lpad(n::text, 2, '0')) from generate_series(1, 52) n
  union all select 153, 'no se sabe, de baja', count(*) from q where not activo and pr = 'no se sabe'
  union all select 160 + a, 'familia ' || p, (select count(*) from public.conta_renta_persona x join cta using (account_id) where x.papel = p) from unnest(array['declarante', 'conyuge', 'descendiente', 'ascendiente']) with ordinality u(p, a))
select clave, valor from v order by o;
