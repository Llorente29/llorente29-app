-- supabase/migrations/20261221T1900_pia2x2_uc2_unir_clientes.sql
-- cambia: public.conta_despacho_empresa · prueba: supabase/staging/sql/20261221_uc2_unir_clientes_prueba.sql
-- cambia: public.conta_crm_cliente_estado · prueba: supabase/staging/sql/20261221_uc2_unir_clientes_prueba.sql
--
-- UC2 · Los clientes del CRM y los de Sumied son la misma base (Julio, 21/12: «el CRM es parte de la base de datos, no es
-- que comparta con Sumied, es que es lo mismo»; «todo lo que esté como cliente en Sumied tiene que estar en el CRM y al
-- revés»; en la tarjeta, «Todo lo que tenga NIF»).
--
-- El puente es conta_despacho_empresa.party_id (único por despacho). La ficha que queda es la del CRM (party +
-- conta_crm_cliente_estado); la empresa de contabilidad cuelga de ella. El enlace es party.tax_id = party_nif(NIF de la
-- empresa), siempre dentro del despacho (regla 9). Esta migración solo AÑADE lo que hace falta para que las dos mitades
-- nazcan juntas; la unión de lo que ya hay es la 1910.
--
--   1. conta_union_cliente_log  una fila por cada cosa que hace la unión (enlaza, crea la ficha del CRM, crea la fila del
--                               despacho, o deja una dudosa y por qué). Es el registro y la vuelta atrás de la 1910.
--   2. _conta_union_desde_fila(fila, nif, origen)   una empresa del despacho sin ficha del CRM: la enlaza con la party de
--                               su NIF (y la hace cliente del CRM si aún no lo era) o crea la ficha (party, su papel de
--                               cliente, su estado en el CRM y una nota de sistema). Nunca toca una party archivada ni una
--                               que ya tenga otra empresa: eso queda «dudosa», apuntado.
--   3. _conta_union_desde_cliente(despacho, party, origen)   un cliente del CRM con NIF sin empresa del despacho: lo enlaza
--                               con la única fila libre de su NIF o crea la fila (origen «sumied», sin empresa de
--                               contabilidad: como las de solo renta que vienen de ERP10). Dos filas libres con su NIF, o
--                               una ya de otro cliente: «dudosa».
--   4. Los disparadores que hacen que las altas futuras creen las dos mitades:
--        conta_despacho_empresa  AFTER INSERT o UPDATE OF company_id, erp10, solo si la fila sigue sin party_id
--                                (el alta en bloque, «Traer de ERP10», el alta de una empresa del despacho);
--        conta_crm_cliente_estado AFTER INSERT (el alta desde Bitrix24, el motor de identidad).
--      Los dos atrapan cualquier error y lo dejan en el registro con un aviso: un alta nunca falla por la unión.
--   5. _conta_unir_clientes(despacho, origen)   la pasada entera de un despacho, con las mismas clases que la medición
--                               (scripts/conta/despacho/union-clientes/medir.sql). La llama la 1910 y se puede volver a
--                               pasar: lo que ya está unido no se toca.
--
-- El NIF de una empresa del despacho es el de su empresa de Sumied y, si no tiene, el de la lista de ERP10 (como
-- conta_seleccion_empresas_de). Un NIF repetido en dos filas del despacho no se une solo: es una dudosa (las 8 de la
-- medición del 21/12, run 50872191153).
--
-- Fuera del camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261221T1900_pia2x2_uc2_unir_clientes.down.sql
-- Prueba (rollback): supabase/staging/sql/20261221_uc2_unir_clientes_prueba.sql

-- 1 · El registro ───────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_union_cliente_log (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  origen text not null,
  accion text not null check (accion in ('enlaza', 'enlaza_y_hace_cliente', 'crea_cliente', 'crea_fila', 'dudosa', 'fallo')),
  porque text,
  fila_id uuid,
  party_id uuid,
  creado_en timestamptz not null default now()
);
create index if not exists conta_union_cliente_log_origen_idx on public.conta_union_cliente_log (account_id, origen);
comment on table public.conta_union_cliente_log is
  'UC2 · Lo que hace la unión de los clientes del CRM y de Sumied: enlaza, crea la ficha del CRM, crea la fila del despacho, o deja una dudosa y por qué. origen: la migración que lo hizo (20261221T1910) o el disparador (alta). Es también la vuelta atrás de la 1910. Solo lo escriben las funciones _conta_union_*.';
alter table public.conta_union_cliente_log enable row level security;
revoke all on table public.conta_union_cliente_log from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'conta_lectura') then grant select on table public.conta_union_cliente_log to conta_lectura; end if;
end $$;

-- 2 · De una empresa del despacho a su ficha del CRM ─────────────────────────────────────────────────────────────────────
create or replace function public._conta_union_desde_fila(p_fila uuid, p_nif text, p_origen text)
returns text language plpgsql security definer set search_path = public as $$
declare
  e record;
  v_nombre text;
  v_party uuid;
  v_archivada boolean;
  v_solo_renta boolean;
  v_accion text;
begin
  select d.*, c.legal_name, c.trade_name into e
    from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id
   where d.id = p_fila for update of d;
  if e.id is null or e.party_id is not null then return 'ya'; end if;
  if p_nif is null then return 'sin_nif'; end if;

  select p.id, p.archived_at is not null into v_party, v_archivada
    from public.party p where p.account_id = e.account_id and p.tax_id = p_nif;
  if v_party is not null and v_archivada then
    insert into public.conta_union_cliente_log (account_id, origen, accion, porque, fila_id, party_id)
    values (e.account_id, p_origen, 'dudosa', 'su NIF es de una ficha archivada', p_fila, v_party);
    return 'dudosa';
  end if;
  if v_party is not null and exists (select 1 from public.conta_despacho_empresa x where x.account_id = e.account_id and x.party_id = v_party) then
    insert into public.conta_union_cliente_log (account_id, origen, accion, porque, fila_id, party_id)
    values (e.account_id, p_origen, 'dudosa', 'su ficha del CRM ya tiene otra empresa del despacho', p_fila, v_party);
    return 'dudosa';
  end if;

  v_solo_renta := e.erp10 is not null and nullif(e.erp10 ->> 'contabilidad', '') is null and coalesce((e.erp10 ->> 'renta')::boolean, false);
  if v_party is null then
    v_nombre := coalesce(nullif(btrim(e.erp10 ->> 'nombre'), ''), nullif(btrim(e.legal_name), ''), nullif(btrim(e.trade_name), ''),
                         'Empresa ' || coalesce(e.codigo, p_nif));
    insert into public.party (account_id, name, tax_id, source, created_by_name)
    values (e.account_id, v_nombre, p_nif, 'migrated', 'Sumied (empresa del despacho)')
    returning id into v_party;
    v_accion := 'crea_cliente';
  elsif exists (select 1 from public.conta_crm_cliente_estado s where s.party_id = v_party) then
    v_accion := 'enlaza';
  else
    v_accion := 'enlaza_y_hace_cliente';
  end if;

  -- Primero el enlace: así el disparador del estado ve la fila ya unida y no crea otra.
  update public.conta_despacho_empresa set party_id = v_party, cambiado_en = now() where id = p_fila;

  if v_accion <> 'enlaza' then
    if not exists (select 1 from public.party_role r where r.party_id = v_party and r.role = 'customer') then
      insert into public.party_role (account_id, party_id, role) values (e.account_id, v_party, 'customer');
    end if;
    insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at)
    values (v_party, e.account_id, 'inactivo', true, false, 'Dado de alta desde Sumied (empresa del despacho): sin cobro activo en GoCardless',
            null, v_solo_renta, case when v_solo_renta then 'ERP10: solo renta, sin contabilidad' end,
            (select count(*) from public.conta_crm_fuente f where f.party_id = v_party)::int, now())
    on conflict (party_id) do nothing;
    insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto)
    values (e.account_id, v_party, 'sistema',
            case when v_accion = 'crea_cliente' then 'Dado de alta en el CRM desde Sumied' else 'Hecho cliente del CRM desde Sumied' end
            || ' (empresa del despacho' || coalesce(' ' || e.codigo, '') || ').');
  end if;

  insert into public.conta_union_cliente_log (account_id, origen, accion, fila_id, party_id)
  values (e.account_id, p_origen, v_accion, p_fila, v_party);
  return v_accion;
end $$;
revoke all on function public._conta_union_desde_fila(uuid, text, text) from public, anon, authenticated;
comment on function public._conta_union_desde_fila(uuid, text, text) is
  'UC2 · Una empresa del despacho sin ficha del CRM: la enlaza con la party de su NIF o crea la ficha (party, papel de cliente, estado y nota). Una party archivada o ya de otra empresa: dudosa. El NIF lo da quien llama (y comprueba que no está repetido en el despacho). Apunta todo en conta_union_cliente_log.';

-- 3 · De un cliente del CRM a su empresa del despacho ────────────────────────────────────────────────────────────────────
create or replace function public._conta_union_desde_cliente(p_despacho uuid, p_party uuid, p_origen text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_nif text;
  v_archivada boolean;
  v_libres uuid[];
  v_ocupadas int;
  v_fila uuid;
begin
  if not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null and a.deleted_at is null) then
    return 'no_despacho';
  end if;
  if exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.party_id = p_party) then return 'ya'; end if;
  select p.tax_id, p.archived_at is not null into v_nif, v_archivada from public.party p where p.id = p_party and p.account_id = p_despacho;
  if v_nif is null then return 'sin_nif'; end if;
  if v_archivada then return 'archivada'; end if;

  select array_agg(d.id) filter (where d.party_id is null), count(*) filter (where d.party_id is not null)
    into v_libres, v_ocupadas
    from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id
   where d.account_id = p_despacho and public.party_nif(coalesce(nullif(c.tax_id, ''), d.erp10 ->> 'nif')) = v_nif;

  if coalesce(array_length(v_libres, 1), 0) > 1 or (coalesce(array_length(v_libres, 1), 0) = 1 and v_ocupadas > 0) then
    insert into public.conta_union_cliente_log (account_id, origen, accion, porque, party_id)
    values (p_despacho, p_origen, 'dudosa', 'su NIF está en más de una empresa del despacho', p_party);
    return 'dudosa';
  end if;
  if coalesce(array_length(v_libres, 1), 0) = 0 and v_ocupadas > 0 then
    insert into public.conta_union_cliente_log (account_id, origen, accion, porque, party_id)
    values (p_despacho, p_origen, 'dudosa', 'su NIF es de una empresa del despacho que ya tiene otra ficha del CRM', p_party);
    return 'dudosa';
  end if;

  if coalesce(array_length(v_libres, 1), 0) = 1 then
    v_fila := v_libres[1];
    update public.conta_despacho_empresa set party_id = p_party, cambiado_en = now() where id = v_fila;
    insert into public.conta_union_cliente_log (account_id, origen, accion, fila_id, party_id)
    values (p_despacho, p_origen, 'enlaza', v_fila, p_party);
    return 'enlaza';
  end if;

  insert into public.conta_despacho_empresa (account_id, origen, party_id)
  values (p_despacho, 'sumied', p_party) returning id into v_fila;
  insert into public.conta_union_cliente_log (account_id, origen, accion, fila_id, party_id)
  values (p_despacho, p_origen, 'crea_fila', v_fila, p_party);
  return 'crea_fila';
end $$;
revoke all on function public._conta_union_desde_cliente(uuid, uuid, text) from public, anon, authenticated;
comment on function public._conta_union_desde_cliente(uuid, uuid, text) is
  'UC2 · Un cliente del CRM con NIF sin empresa del despacho: lo enlaza con la única fila libre de su NIF o crea la fila (origen sumied, sin empresa de contabilidad). NIF en dos filas, o en una ya de otro cliente: dudosa. Apunta todo en conta_union_cliente_log.';

-- 4 · Las altas futuras crean las dos mitades ────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_union_tras_fila()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_nif text;
begin
  if new.party_id is not null then return null; end if;
  begin
    v_nif := public.party_nif(coalesce(nullif((select c.tax_id from public.company c where c.id = new.company_id), ''), new.erp10 ->> 'nif'));
    if v_nif is null then return null; end if;
    if exists (select 1 from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id
                where d.account_id = new.account_id and d.id <> new.id
                  and public.party_nif(coalesce(nullif(c.tax_id, ''), d.erp10 ->> 'nif')) = v_nif) then
      insert into public.conta_union_cliente_log (account_id, origen, accion, porque, fila_id)
      values (new.account_id, coalesce(nullif(current_setting('conta.union_origen', true), ''), 'alta'), 'dudosa', 'su NIF está en más de una empresa del despacho', new.id);
      return null;
    end if;
    perform public._conta_union_desde_fila(new.id, v_nif, coalesce(nullif(current_setting('conta.union_origen', true), ''), 'alta'));
  exception when others then
    raise warning 'UC2: la unión de la empresa del despacho % no se ha podido hacer: %', new.id, sqlerrm;
    insert into public.conta_union_cliente_log (account_id, origen, accion, porque, fila_id)
    values (new.account_id, 'alta', 'fallo', left(sqlerrm, 300), new.id);
  end;
  return null;
end $$;
revoke all on function public._conta_union_tras_fila() from public, anon, authenticated;

create or replace function public._conta_union_tras_cliente()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public._conta_union_desde_cliente(new.account_id, new.party_id, coalesce(nullif(current_setting('conta.union_origen', true), ''), 'alta'));
  exception when others then
    raise warning 'UC2: la unión del cliente del CRM % no se ha podido hacer: %', new.party_id, sqlerrm;
    insert into public.conta_union_cliente_log (account_id, origen, accion, porque, party_id)
    values (new.account_id, 'alta', 'fallo', left(sqlerrm, 300), new.party_id);
  end;
  return null;
end $$;
revoke all on function public._conta_union_tras_cliente() from public, anon, authenticated;

drop trigger if exists conta_despacho_empresa_union on public.conta_despacho_empresa;
create trigger conta_despacho_empresa_union
  after insert or update of company_id, erp10 on public.conta_despacho_empresa
  for each row when (new.party_id is null) execute function public._conta_union_tras_fila();

drop trigger if exists conta_crm_cliente_estado_union on public.conta_crm_cliente_estado;
create trigger conta_crm_cliente_estado_union
  after insert on public.conta_crm_cliente_estado
  for each row execute function public._conta_union_tras_cliente();

-- 5 · La pasada entera de un despacho ────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_unir_clientes(p_despacho uuid, p_origen text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record;
  v text;
  v_cuenta jsonb := '{}'::jsonb;
begin
  if not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null and a.deleted_at is null) then
    raise exception 'UC2: esa cuenta no es un despacho.' using errcode = '22023';
  end if;

  -- Lo que hagan los disparadores durante la pasada se apunta con su origen (para la vuelta atrás de la 1910).
  perform set_config('conta.union_origen', p_origen, true);

  -- Las empresas de la propia cuenta del despacho que aún no tienen fila, la tienen (como _conta_despacho_fila), apuntada
  -- en el registro para la vuelta atrás. Su disparador la une al nacer, con este mismo origen.
  for r in
    select c.id from public.company c
     where c.account_id = p_despacho
       and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = c.id)
     order by c.id
  loop
    with x as (insert into public.conta_despacho_empresa (account_id, origen, company_id) values (p_despacho, 'sumied', r.id) returning id)
    insert into public.conta_union_cliente_log (account_id, origen, accion, porque, fila_id)
    select p_despacho, p_origen, 'crea_fila', 'empresa de la propia cuenta del despacho', x.id from x;
  end loop;

  -- Lado Sumied: cada fila sin ficha, con su NIF, si no está repetido en el despacho.
  for r in
    with f as (
      select d.id, d.party_id, public.party_nif(coalesce(nullif(c.tax_id, ''), d.erp10 ->> 'nif')) as nif
        from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id
       where d.account_id = p_despacho)
    select f.id, f.nif, (select count(*) from f g where g.nif = f.nif) as veces
      from f where f.party_id is null order by f.id
  loop
    if r.nif is null then v := 'sin_nif';
    elsif r.veces > 1 then
      insert into public.conta_union_cliente_log (account_id, origen, accion, porque, fila_id)
      values (p_despacho, p_origen, 'dudosa', 'su NIF está en más de una empresa del despacho', r.id);
      v := 'dudosa';
    else v := public._conta_union_desde_fila(r.id, r.nif, p_origen);
    end if;
    v_cuenta := jsonb_set(v_cuenta, array['sumied_' || v], to_jsonb(coalesce((v_cuenta ->> ('sumied_' || v))::int, 0) + 1));
  end loop;

  -- Lado CRM: cada cliente sin empresa del despacho.
  for r in
    select s.party_id from public.conta_crm_cliente_estado s
     where s.account_id = p_despacho
       and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.party_id = s.party_id)
     order by s.party_id
  loop
    v := public._conta_union_desde_cliente(p_despacho, r.party_id, p_origen);
    v_cuenta := jsonb_set(v_cuenta, array['crm_' || v], to_jsonb(coalesce((v_cuenta ->> ('crm_' || v))::int, 0) + 1));
  end loop;
  perform set_config('conta.union_origen', '', true);
  return v_cuenta;
end $$;
revoke all on function public._conta_unir_clientes(uuid, text) from public, anon, authenticated;
comment on function public._conta_unir_clientes(uuid, text) is
  'UC2 · La unión entera de los clientes del CRM y de Sumied de un despacho: cada empresa sin ficha del CRM y cada cliente del CRM sin empresa del despacho. Se puede volver a pasar: lo unido no se toca. Devuelve cuántas de cada clase.';
