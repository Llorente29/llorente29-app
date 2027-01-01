-- supabase/migrations/20261231T1240_yivowr_ter1_clientes_de_cada_empresa.sql
--
-- TER1 · En un despacho, cada empresa con sus clientes (Julio, 31/12: «no debería mezclarse unos con otros»). Las fichas (party) son de la cuenta,
-- y un despacho lleva cientos de empresas en la suya: al facturar o buscar desde una, salían los clientes de todas.
--   1. conta_venta_cliente_empresa: el cliente dado de alta desde una empresa, mientras no tiene ninguna factura suya.
--   2. _conta_venta_terceros_de: una sola regla de quién es de una empresa. A quien ha facturado o le ha comprado, quien tiene subcuenta, apunte,
--      cargo, cuota o contrato en ella, y el dado de alta desde ella. En las empresas con las que factura el despacho, además, su Directorio (DIR1), salvo
--      quien ya es solo de otra de ellas.
--   3. conta_venta_clientes_de_empresa (los ids, o null si la cuenta no es de un despacho: ahí no cambia nada), conta_venta_cliente_buscar (busca entre
--      los suyos; con el NIF entero, o el nombre entero si no tiene NIF, encuentra también al que no es de esta empresa, y lo dice: nadie se queda
--      sin poder facturar) y
--      conta_venta_cliente_en_empresa (lo apunta).
--
-- Solo añade: no cambia ni borra ninguna ficha, factura ni asiento, y no avisa a nadie. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261231T1240_yivowr_ter1_clientes_de_cada_empresa.down.sql

create table if not exists public.conta_venta_cliente_empresa (
  company_id uuid not null references public.company(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  creado_at timestamptz not null default now(),
  creado_por uuid,
  primary key (company_id, party_id));
create index if not exists conta_venta_cliente_empresa_ficha on public.conta_venta_cliente_empresa (party_id);
comment on table public.conta_venta_cliente_empresa is
  'TER1 · El cliente dado de alta (o elegido por su NIF) desde una empresa de un despacho: para que salga en la suya antes de su primera factura. La escribe solo conta_venta_cliente_en_empresa.';
alter table public.conta_venta_cliente_empresa enable row level security;
revoke all on public.conta_venta_cliente_empresa from public, anon, authenticated;

-- Quién es de una empresa: clientes y proveedores.
create or replace function public._conta_venta_terceros_de(p_company uuid) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_suyas uuid[];
begin
  select c.account_id into v_cuenta from public.company c where c.id = p_company;
  if v_cuenta is null then return; end if;
  v_suyas := public._conta_despacho_empresas_que_facturan(v_cuenta);
  return query
    with prov as (
      select distinct s.supplier_id from public.supplier_invoice s where s.company_id = p_company and s.supplier_id is not null
      union select l.entity_id::uuid from public.company_account_link l where l.company_id = p_company and l.entity = 'supplier'
    ), x(id) as (
      select i.party_id from public.customer_invoice i where i.company_id = p_company and i.party_id is not null
      union select l.entity_id::uuid from public.company_account_link l where l.company_id = p_company and l.entity = 'customer'
      union select j.party_id from public.journal_line j where j.company_id = p_company and j.party_id is not null
      union select l.party_id from public.conta_linea l where l.company_id = p_company and l.party_id is not null
      union select k.party_id from public.conta_cobro_cliente k where k.company_id = p_company and k.party_id is not null
      union select g.party_id from public.conta_gc_cliente g where g.company_id = p_company and g.party_id is not null
      union select r.party_id from public.recurring_contract r where r.company_id = p_company and r.party_id is not null
      union select k.party_id from public.conta_cargo_extra k where k.company_id = p_company and k.party_id is not null
      union select k.party_id from public.conta_deuda_anterior k where k.company_id = p_company and k.party_id is not null
      union select j.party_id from public.journal_entry j where j.company_id = p_company and j.party_id is not null
      union select b.party_id from public.conta_recibo b where b.company_id = p_company and b.party_id is not null
      union select m.party_id from public.payment_method m where m.company_id = p_company and m.party_id is not null
      union select e.party_id from public.conta_venta_cliente_empresa e where e.company_id = p_company
      -- El dado de alta aquí que después se juntó con otra ficha: la que queda.
      union select u.kept_party_id from public.conta_venta_cliente_empresa e join public.conta_cliente_union u on u.gone_party_id = e.party_id and u.deshecho_at is null
             where e.company_id = p_company
      union select r.party_id from prov join public.party_role r on r.supplier_id = prov.supplier_id
      -- La plataforma y el socio de marca son de la cuenta.
      union select r.party_id from public.party_role r where r.account_id = v_cuenta and r.role in ('platform', 'brand_partner')
      -- El Directorio, en las empresas del despacho. El que ya es de otra de ellas, solo en la suya.
      union select d.party_id from public._conta_clientes_del_despacho(case when p_company = any (v_suyas) then v_cuenta end) d(party_id)
             where p_company = any (v_suyas)
               and not exists (select 1 from public.customer_invoice i where i.party_id = d.party_id and i.company_id = any (v_suyas) and i.company_id <> p_company)
               and not exists (select 1 from public.conta_linea l where l.party_id = d.party_id and l.company_id = any (v_suyas) and l.company_id <> p_company))
    select p.id from x join public.party p on p.id = x.id and p.account_id = v_cuenta;
end $$;

-- ¿Puede ver esta empresa? Devuelve su cuenta, y si la lleva un despacho.
create or replace function public._conta_venta_cliente_puede(p_company uuid, out cuenta uuid, out despacho boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  select c.account_id, a.tax_advisor_since is not null into cuenta, despacho from public.company c join public.accounts a on a.id = c.account_id where c.id = p_company;
  if cuenta is null or not coalesce(public.belongs_to_account(cuenta), false) or not coalesce(public._acc_ve_empresa(p_company), false) then
    raise exception 'Esa empresa no es tuya.' using errcode = '42501';
  end if;
end $$;

create or replace function public.conta_venta_clientes_de_empresa(p_company uuid) returns uuid[]
language plpgsql stable security definer set search_path = public as $$
declare v record;
begin
  select * into v from public._conta_venta_cliente_puede(p_company);
  if not v.despacho then return null; end if;
  return array(select x from public._conta_venta_terceros_de(p_company) x);
end $$;

create or replace function public.conta_venta_cliente_buscar(p_company uuid, p_texto text, p_limite integer default 12) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v record; v_nif text := public.party_nif(p_texto); v_t text; v_nombre text := lower(regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g'));
begin
  select * into v from public._conta_venta_cliente_puede(p_company);
  if not v.despacho then return null; end if;
  -- Lo escrito, tal cual: ni «%» ni «_» son comodines; los espacios, cualquier cosa en medio.
  v_t := regexp_replace(regexp_replace(btrim(coalesce(p_texto, '')), '([\\%_])', '\\\1', 'g'), '\s+', '%', 'g');
  if length(btrim(coalesce(p_texto, ''))) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'nombre', y.name, 'nif', y.tax_id, 'archivado', y.archived_at is not null, 'de_otra', y.de_otra,
                                                       'papeles', y.papeles, 'proveedor_id', y.proveedor_id) order by y.orden, y.name, y.id)
    from (
      with suyos as materialized (select t.id from public._conta_venta_terceros_de(p_company) t(id)),
      c as (
        select p.id, p.name, p.tax_id, p.archived_at, not exists (select 1 from suyos s where s.id = p.id) as de_otra
          from public.party p
         where p.account_id = v.cuenta and (p.name ilike '%' || v_t || '%' or p.tax_id ilike '%' || v_t || '%' or (length(v_nif) >= 3 and p.tax_id like '%' || v_nif || '%'))
           and (p.id in (select s.id from suyos s)
                or (p.archived_at is null and ((length(v_nif) >= 5 and p.tax_id = v_nif) or (nullif(p.tax_id, '') is null and lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g')) = v_nombre)))))
      select c.id, c.name, c.tax_id, c.archived_at, c.de_otra, r.papeles, r.proveedor_id,
             (case when c.tax_id = v_nif then 0 when c.archived_at is not null then 3 when 'customer' = any (r.papeles) then 1 else 2 end) as orden
        from c cross join lateral (
          select coalesce(array_agg(pr.role order by pr.role), '{}') as papeles, min(pr.supplier_id::text) filter (where pr.role = 'supplier') as proveedor_id
            from public.party_role pr where pr.party_id = c.id) r
       order by orden, c.name, c.id limit greatest(1, least(coalesce(p_limite, 12), 100))) y), '[]'::jsonb);
end $$;

-- Lo apunta en esta empresa: el recién dado de alta (p_cliente false, si es proveedor) o el que estaba solo en otra.
create or replace function public.conta_venta_cliente_en_empresa(p_company uuid, p_party uuid, p_cliente boolean default true) returns boolean
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from public._conta_venta_cliente_puede(p_company);
  if not coalesce(public.current_user_is_admin_or_manager_of(v.cuenta), false) then raise exception 'No puedes dar de alta clientes en esta cuenta.' using errcode = '42501'; end if;
  if not exists (select 1 from public.party p where p.id = p_party and p.account_id = v.cuenta) then raise exception 'Ese cliente no es de esta cuenta.' using errcode = '42501'; end if;
  if not v.despacho then return false; end if;
  if coalesce(p_cliente, true) then
    insert into public.party_role (account_id, party_id, role, created_by) values (v.cuenta, p_party, 'customer', auth.uid()) on conflict (party_id, role) do nothing;
    insert into public.customer_fiscal (party_id, account_id) values (p_party, v.cuenta) on conflict (party_id) do nothing;
  end if;
  insert into public.conta_venta_cliente_empresa (company_id, party_id, account_id, creado_por) values (p_company, p_party, v.cuenta, auth.uid()) on conflict do nothing;
  return true;
end $$;

revoke all on function public._conta_venta_terceros_de(uuid), public._conta_venta_cliente_puede(uuid) from public, anon, authenticated;
revoke all on function public.conta_venta_clientes_de_empresa(uuid), public.conta_venta_cliente_buscar(uuid, text, integer), public.conta_venta_cliente_en_empresa(uuid, uuid, boolean) from public, anon;
grant execute on function public.conta_venta_clientes_de_empresa(uuid), public.conta_venta_cliente_buscar(uuid, text, integer), public.conta_venta_cliente_en_empresa(uuid, uuid, boolean) to authenticated, service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
