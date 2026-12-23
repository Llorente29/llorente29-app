-- supabase/migrations/20261222T2350_ca48ee_alta_territorio_por_cp.sql
--
-- Julio, 22/12: los 55 autónomos que el alta en bloque dejó fuera por el territorio («chequea y busca dirección en Bitrix, GoCardless, facturas…»).
-- Los códigos postales que Sumied ya tiene de un código de ERP10, buscados por su NIF o por su ficha: la ficha del cliente, la facturación de
-- Cegid, sus facturas emitidas y Bitrix24. Solo lee. La usa el alta desde ERP10 cuando la provincia y las emitidas no aclaran el territorio.
-- (GoCardless: Sumied aún no guarda de allí la dirección.)
-- Vuelta atrás: supabase/vuelta-atras/20261222T2350_ca48ee_alta_territorio_por_cp.down.sql
create or replace function public.conta_alta_erp10_codigos_postales(p_despacho uuid, p_codigo text, p_nif text)
returns table (fuente text, cp text) language sql stable security definer set search_path = public as $$
  with n as (select public.party_nif(p_nif) nif),
  q as (
    select p.id from n join public.party p on p.account_id = p_despacho and p.tax_id = n.nif
    union
    select d.party_id from public.conta_despacho_empresa d
     where d.account_id = p_despacho and d.party_id is not null and regexp_replace(d.codigo, '^0+', '') = regexp_replace(p_codigo, '^0+', '')
  ),
  f as (
    select 'facturación de Cegid' fuente, btrim(k.codigo_postal) cp from n join public.conta_cegid_cliente k on k.account_id = p_despacho and public.party_nif(k.nif) = n.nif
    union all
    select 'ficha del cliente', btrim(c.fiscal_postal_code) from q join public.customer_fiscal c on c.party_id = q.id
    union all
    select 'facturas emitidas', btrim(i.customer ->> 'cp') from q join public.customer_invoice i on i.party_id = q.id and i.status = 'emitida'
    union all
    select 'Bitrix24', btrim(coalesce(nullif(g.ficha ->> 'cp', ''), public.conta_direccion_partir(g.ficha ->> 'calle', null) ->> 'cp'))
      from q join public.conta_gestoria_cliente g on g.party_id = q.id and g.account_id = p_despacho
  )
  select distinct f.fuente, f.cp from f where f.cp ~ '^\d{5}$' and left(f.cp, 2) between '01' and '52' order by 1, 2;
$$;
comment on function public.conta_alta_erp10_codigos_postales(uuid, text, text) is
  'Los códigos postales que Sumied tiene de un código de ERP10 (por NIF o por su ficha) y de qué fuente: con ellos el alta propone el territorio.';
revoke all on function public.conta_alta_erp10_codigos_postales(uuid, text, text) from public, anon, authenticated;
grant execute on function public.conta_alta_erp10_codigos_postales(uuid, text, text) to service_role;
