-- supabase/migrations/20261226T1400_gokp3x_gre1_grupos_de_empresas.sql
--
-- GRE1 · GRUPOS DE EMPRESAS Y SUS INFORMES JUNTOS (Julio, 26/12: «no digo que sea necesario agruparlos, pero sí alguna forma de tener informes conjuntos del grupo»).
-- El grupo solo sirve para ver informes: cada empresa sigue con su contabilidad, sus impuestos y su cuota. Nada de esto escribe en un asiento.
--   1. Dos tablas, del despacho: el grupo (su nombre) y sus empresas. Nadie las lee ni las escribe a pelo: solo por estas funciones.
--   2. conta_grupos(): los grupos del despacho de quien entra y las empresas que se pueden meter. conta_grupo_guardar y conta_grupo_borrar: administración y encargados.
--   3. conta_grupo_saldos(grupo, empresa, desde, hasta): los saldos de conta_saldos_cuentas (la misma vara que su Balance y sus Pérdidas y ganancias) y, aparte,
--      qué parte de ellos es con otra empresa del grupo.
--   4. conta_grupo_iva(grupo, empresa, año, trimestre): el I.V.A. del 303: el presentado o, si no, el de sus libros. No sale del diario: el asiento de
--      liquidación deja la 477 y la 472 a cero.
-- ENTRE ELLAS, por el N.I.F.: los terceros 40, 41, 43 y 44 que son otra empresa del grupo, y las líneas 6 y 7 de esas mismas facturas. Un asiento que además lleva a
-- un tercero de fuera no se reparte a ojo: no se quita, y se dice cuántos hay.
-- QUIÉN VE QUÉ: hace falta ser del despacho, y de cada empresa, tener entrada (su cuenta, o el permiso vivo del cliente al despacho) y no tenerla quitada en Permisos.
--
-- SOLO AÑADE: dos tablas y ocho funciones. No cambia ninguna y no escribe en ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1400_gokp3x_gre1_grupos_de_empresas.down.sql

create table if not exists public.conta_grupo_empresas (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  nombre         text not null check (length(btrim(nombre)) between 1 and 80),
  creado_en      timestamptz not null default now(),
  creado_por     uuid,
  cambiado_en    timestamptz not null default now(),
  cambiado_por   uuid
);
create unique index if not exists conta_grupo_empresas_nombre on public.conta_grupo_empresas (account_id, lower(btrim(nombre)));
comment on table public.conta_grupo_empresas is
  'GRE1 · Un grupo de empresas de un despacho (account_id), solo para ver informes juntos. Se lee y se escribe con las funciones conta_grupos y conta_grupo_*.';
create table if not exists public.conta_grupo_empresas_miembro (
  grupo_id       uuid not null references public.conta_grupo_empresas(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  puesta_en      timestamptz not null default now(),
  primary key (grupo_id, company_id)
);
create index if not exists conta_grupo_empresas_miembro_empresa on public.conta_grupo_empresas_miembro (company_id);
comment on table public.conta_grupo_empresas_miembro is
  'GRE1 · Las empresas de cada grupo. Una empresa puede estar en más de uno. Se escribe solo con conta_grupo_guardar.';
alter table public.conta_grupo_empresas enable row level security;
alter table public.conta_grupo_empresas_miembro enable row level security;
revoke all on table public.conta_grupo_empresas from anon, authenticated;
revoke all on table public.conta_grupo_empresas_miembro from anon, authenticated;

-- 1 · ¿Puede quien entra ver las cifras de esta empresa, desde este despacho? ─────────────────────────────────────────────
create or replace function public._conta_grupo_ve(p_despacho uuid, p_company uuid, p_modulo text default 'contabilidad')
returns boolean language sql stable security definer set search_path = public as $$
  select public._conta_es_mi_despacho(p_despacho)
     and exists (
       select 1 from public.company c
        where c.id = p_company
          and (public._conta_es_de_la_cuenta(c.account_id) or c.id in (select public.conta_despacho_clientes(p_despacho)))
          -- Permisos: lo que tenga quitado en el despacho o en la cuenta de la empresa, sea cual sea la que tiene abierta.
          and not exists (
            select 1 from public.conta_acceso a
             where a.user_id = auth.uid() and a.account_id in (p_despacho, c.account_id) and a.perfil <> 'administrador'
               and ((not a.todas_empresas and not (c.id = any (a.empresas))) or coalesce((a.modulos ->> p_modulo)::int, 0) < 1)))
$$;
revoke all on function public._conta_grupo_ve(uuid, uuid, text) from public, anon, authenticated;

-- ¿Puede tocar los grupos? Administración y encargados del despacho, si Permisos no se lo quita.
create or replace function public._conta_grupo_escribe(p_despacho uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._conta_es_mi_despacho(p_despacho)
     and exists (select 1 from public.user_profiles u where u.user_id = auth.uid() and u.account_id = p_despacho
                    and u.role in ('admin', 'manager') and coalesce(u.active, true) and u.suspended_at is null)
     and not exists (select 1 from public.conta_acceso a where a.user_id = auth.uid() and a.account_id = p_despacho and a.perfil <> 'administrador'
                        and coalesce((a.modulos ->> 'contabilidad')::int, 0) < 2)
$$;
revoke all on function public._conta_grupo_escribe(uuid) from public, anon, authenticated;

-- 2 · Los grupos, y las empresas del despacho que se pueden meter ───────────────────────────────────────────────────────────
create or replace function public.conta_grupos()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_desp uuid := public._conta_mi_despacho();
begin
  if v_desp is null then raise exception 'Los grupos de empresas son de un despacho, y no eres de ninguno.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'puede', public._conta_grupo_escribe(v_desp),
    'grupos', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'nombre', g.nombre, 'empresas', coalesce((
               select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), 'Sin nombre'), 'nif', c.tax_id,
                                                   'estimacion', public._conta_303_estimacion(c.id), 've', public._conta_grupo_ve(v_desp, c.id))
                                order by lower(coalesce(nullif(c.legal_name, ''), c.trade_name)), c.id)
                 from public.conta_grupo_empresas_miembro m join public.company c on c.id = m.company_id where m.grupo_id = g.id), '[]'::jsonb))
             order by lower(g.nombre))
        from public.conta_grupo_empresas g where g.account_id = v_desp), '[]'::jsonb),
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), 'Sin nombre'), 'nif', c.tax_id)
                       order by lower(coalesce(nullif(c.legal_name, ''), c.trade_name)), c.id)
        from public.company c join public.accounts a on a.id = c.account_id and a.deleted_at is null
       where (c.account_id = v_desp or exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_desp and d.company_id = c.id))
         and public._conta_grupo_ve(v_desp, c.id)), '[]'::jsonb));
end $$;
comment on function public.conta_grupos() is 'GRE1 · Los grupos de empresas del despacho de quien entra, con sus empresas, y las que se pueden meter.';
revoke all on function public.conta_grupos() from public, anon;
grant execute on function public.conta_grupos() to authenticated;

create or replace function public.conta_grupo_guardar(p_grupo uuid, p_nombre text, p_empresas uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_desp uuid := public._conta_mi_despacho(); v_id uuid; v_nombre text := btrim(coalesce(p_nombre, '')); v_n int; v_mal text;
begin
  if v_desp is null or not public._conta_grupo_escribe(v_desp) then
    raise exception 'Los grupos los cambia un administrador o un encargado del despacho.' using errcode = '42501';
  end if;
  if v_nombre = '' then raise exception 'Ponle un nombre al grupo.' using errcode = '22023'; end if;
  if length(v_nombre) > 80 then raise exception 'El nombre del grupo es demasiado largo: como mucho, 80 letras.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_grupo_empresas g where g.account_id = v_desp and lower(btrim(g.nombre)) = lower(v_nombre) and g.id is distinct from p_grupo) then
    raise exception 'Ya hay un grupo que se llama «%».', v_nombre using errcode = '23505';
  end if;
  if p_grupo is null then
    insert into public.conta_grupo_empresas (account_id, nombre, creado_por, cambiado_por) values (v_desp, v_nombre, auth.uid(), auth.uid()) returning id into v_id;
  else
    update public.conta_grupo_empresas set nombre = v_nombre, cambiado_en = now(), cambiado_por = auth.uid()
     where id = p_grupo and account_id = v_desp returning id into v_id;
    if v_id is null then raise exception 'Ese grupo ya no está.' using errcode = 'P0002'; end if;
  end if;
  -- Las que entran: del despacho y a la vista de quien las mete. Las que ya estaban no se vuelven a mirar.
  select string_agg(x::text, ', ') into v_mal from unnest(coalesce(p_empresas, '{}')) x
   where not exists (select 1 from public.conta_grupo_empresas_miembro m where m.grupo_id = v_id and m.company_id = x)
     and not (public._conta_grupo_ve(v_desp, x)
              and (exists (select 1 from public.company c where c.id = x and c.account_id = v_desp)
                   or exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_desp and d.company_id = x)));
  if v_mal is not null then raise exception 'Alguna de esas empresas no es del despacho o no la puedes ver.' using errcode = '42501'; end if;
  -- Quien no ve una empresa del grupo tampoco la saca.
  delete from public.conta_grupo_empresas_miembro m
   where m.grupo_id = v_id and not (m.company_id = any (coalesce(p_empresas, '{}'))) and public._conta_grupo_ve(v_desp, m.company_id);
  insert into public.conta_grupo_empresas_miembro (grupo_id, company_id) select distinct v_id, x from unnest(coalesce(p_empresas, '{}')) x on conflict do nothing;
  select count(*) into v_n from public.conta_grupo_empresas_miembro where grupo_id = v_id;
  return jsonb_build_object('id', v_id, 'texto', case when p_grupo is null then 'Grupo creado: ' else 'Guardado: ' end || v_nombre || ', con '
    || case v_n when 0 then 'ninguna empresa todavía' when 1 then '1 empresa' else v_n || ' empresas' end || '.');
end $$;
comment on function public.conta_grupo_guardar(uuid, text, uuid[]) is 'GRE1 · Crea un grupo de empresas (sin id) o cambia su nombre y sus empresas. Administración y encargados del despacho.';
revoke all on function public.conta_grupo_guardar(uuid, text, uuid[]) from public, anon;
grant execute on function public.conta_grupo_guardar(uuid, text, uuid[]) to authenticated;

create or replace function public.conta_grupo_borrar(p_grupo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_desp uuid := public._conta_mi_despacho(); v_nombre text;
begin
  if v_desp is null or not public._conta_grupo_escribe(v_desp) then
    raise exception 'Los grupos los cambia un administrador o un encargado del despacho.' using errcode = '42501';
  end if;
  delete from public.conta_grupo_empresas where id = p_grupo and account_id = v_desp returning nombre into v_nombre;
  if v_nombre is null then raise exception 'Ese grupo ya no está.' using errcode = 'P0002'; end if;
  return jsonb_build_object('texto', 'Grupo borrado: ' || v_nombre || '. Sus empresas siguen igual.');
end $$;
comment on function public.conta_grupo_borrar(uuid) is 'GRE1 · Borra un grupo de empresas. A las empresas no les pasa nada.';
revoke all on function public.conta_grupo_borrar(uuid) from public, anon;
grant execute on function public.conta_grupo_borrar(uuid) to authenticated;

-- 3 · Los saldos de una empresa del grupo, y cuáles son con otra del grupo ─────────────────────────────────────────────────
-- Lo que es entre ellas: la misma cuenta y la misma clase de movimiento que conta_saldos_cuentas, solo de lo que casa por N.I.F.
create or replace function public._conta_grupo_entre(p_grupo uuid, p_company uuid, p_desde date, p_hasta date)
returns table (con uuid, code text, name text, template_code text, inicial_debe numeric, inicial_haber numeric, apertura_debe numeric, apertura_haber numeric,
               periodo_debe numeric, periodo_haber numeric, regularizacion_debe numeric, regularizacion_haber numeric, mezclados bigint)
language sql stable security definer set search_path = public as $$
  with otras as (
    -- Un N.I.F., una empresa: si dos fichas de Sumied lo comparten, la primera.
    select distinct on (public._conta_nif_clave(c.tax_id)) public._conta_nif_clave(c.tax_id) nif, c.id
      from public.conta_grupo_empresas_miembro m join public.company c on c.id = m.company_id
     where m.grupo_id = p_grupo and c.id <> p_company and public._conta_nif_clave(c.tax_id) is not null
       and public._conta_nif_clave(c.tax_id) is distinct from (select public._conta_nif_clave(y.tax_id) from public.company y where y.id = p_company)
     order by public._conta_nif_clave(c.tax_id), c.created_at, c.id
  ), cuenta_nif as (
    -- De quién es cada subcuenta: solo si todas sus fichas son del mismo N.I.F. (una «clientes varios» no es de nadie).
    select k.company_account_id, min(n.nif) nif
      from public.company_account_link k
      cross join lateral (
        select public._conta_nif_clave(p.tax_id) nif from public.party p where k.entity = 'customer' and p.account_id = k.account_id and p.id::text = k.entity_id
        union all
        select public._conta_nif_clave(s.tax_id) from public.supplier s where k.entity = 'supplier' and s.account_id = k.account_id and s.id::text = k.entity_id) n
     where k.company_id = p_company and k.entity in ('customer', 'supplier')
     group by k.company_account_id having count(distinct coalesce(n.nif, '')) = 1
  ), ej as (
    select starts_on from public.fiscal_year where company_id = p_company and p_hasta between starts_on and ends_on limit 1
  ), cierre as (
    select c.regularization_entry_id r, c.closing_entry_id c, c.opening_entry_id o from public.fiscal_year_closing c where c.company_id = p_company
  ), l as materialized (
    select g.entry_id, g.entry_date, g.account_code, g.account_name, g.template_code, g.debit, g.credit,
           case when g.source_type = 'opening' or g.entry_id in (select o from cierre) then 'apertura'
                when g.entry_id in (select r from cierre where r is not null) then 'regularizacion'
                when g.entry_id in (select c from cierre where c is not null) or g.source_type = 'closing' then 'cierre'
                else 'normal' end as clase,
           -- El tercero de la línea manda; si no lo dice, el dueño de su subcuenta; y si tampoco, el del asiento.
           case when g.account_code ~ '^4[0134]' then coalesce(
             (select public._conta_nif_clave(p.tax_id) from public.journal_line j join public.party p on p.id = j.party_id where j.id = g.line_id),
             n.nif, (select public._conta_nif_clave(p.tax_id) from public.party p where p.id = g.party_id)) end as nif
      from public.journal_ledger g left join cuenta_nif n on n.company_account_id = g.company_account_id
     where g.company_id = p_company and g.entry_date between coalesce((select starts_on from ej), p_desde) and p_hasta
  ), t as (
    select l.*, o.id as con from l left join otras o on o.nif = l.nif
  ), asiento as (
    -- Las facturas entre ellas: con una del grupo y sin banco (la comisión de un cobro no es entre ellas).
    select entry_id, min(con::text)::uuid con, count(distinct con) = 1 and count(*) filter (where account_code ~ '^4[0134]' and con is null) = 0 as limpio
      from t where clase = 'normal' group by entry_id
    having count(con) > 0 and count(*) filter (where account_code ~ '^57') = 0 and count(*) filter (where account_code ~ '^[67]') > 0
  ), suyas as (
    select t.con, t.account_code, t.account_name, t.template_code, t.clase, t.entry_date, t.debit, t.credit from t where t.con is not null and t.clase <> 'cierre'
    union all
    select a.con, t.account_code, t.account_name, t.template_code, t.clase, t.entry_date, t.debit, t.credit
      from t join asiento a on a.entry_id = t.entry_id and a.limpio where t.account_code ~ '^[67]'
  )
  select s.con, s.account_code, s.account_name, s.template_code,
         coalesce(sum(s.debit) filter (where s.clase = 'normal' and s.entry_date < p_desde), 0), coalesce(sum(s.credit) filter (where s.clase = 'normal' and s.entry_date < p_desde), 0),
         coalesce(sum(s.debit) filter (where s.clase = 'apertura'), 0), coalesce(sum(s.credit) filter (where s.clase = 'apertura'), 0),
         coalesce(sum(s.debit) filter (where s.clase = 'normal' and s.entry_date >= p_desde), 0), coalesce(sum(s.credit) filter (where s.clase = 'normal' and s.entry_date >= p_desde), 0),
         coalesce(sum(s.debit) filter (where s.clase = 'regularizacion'), 0), coalesce(sum(s.credit) filter (where s.clase = 'regularizacion'), 0),
         (select count(*) from asiento where not limpio)
    from suyas s group by 1, 2, 3, 4
  union all
  -- Sin nada que quitar, pero con asientos mezclados: también se dice.
  select null, null, null, null, 0, 0, 0, 0, 0, 0, 0, 0, (select count(*) from asiento where not limpio)
   where not exists (select 1 from suyas) and exists (select 1 from asiento where not limpio)
$$;
revoke all on function public._conta_grupo_entre(uuid, uuid, date, date) from public, anon, authenticated;

create or replace function public.conta_grupo_saldos(p_grupo uuid, p_company uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_desp uuid; v_ej public.fiscal_year; v_saldos jsonb; v_entre jsonb; v_mezclados bigint;
begin
  select g.account_id into v_desp from public.conta_grupo_empresas g join public.conta_grupo_empresas_miembro m on m.grupo_id = g.id and m.company_id = p_company where g.id = p_grupo;
  if v_desp is null or not public._conta_es_mi_despacho(v_desp) then raise exception 'Esa empresa no está en ese grupo.' using errcode = 'P0002'; end if;
  if not public._conta_grupo_ve(v_desp, p_company) then raise exception 'No tienes permiso para ver la contabilidad de esta empresa.' using errcode = '42501'; end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'Las fechas del informe no están bien.' using errcode = '22023'; end if;
  select * into v_ej from public.fiscal_year f where f.company_id = p_company and p_hasta between f.starts_on and f.ends_on limit 1;
  select coalesce(jsonb_agg(to_jsonb(s) - 'location_id' - 'brand_id'), '[]'::jsonb) into v_saldos from public.conta_saldos_cuentas(p_company, p_desde, p_hasta) s;
  select coalesce(jsonb_agg(to_jsonb(e) - 'mezclados') filter (where e.con is not null), '[]'::jsonb), coalesce(max(e.mezclados), 0)
    into v_entre, v_mezclados from public._conta_grupo_entre(p_grupo, p_company, p_desde, p_hasta) e;
  return jsonb_build_object(
    'ejercicio', case when v_ej.id is null then null else jsonb_build_object('inicio', v_ej.starts_on, 'fin', v_ej.ends_on) end,
    -- El modelo de sus cuentas, elegido como en su Balance: el suyo o, si no ha elegido, por su plan.
    'modelo', coalesce((select a.model from public.annual_accounts_choice a where a.fiscal_year_id = v_ej.id),
                       case when coalesce((select ca.plan from public.company_account ca where ca.company_id = p_company limit 1), 'pymes') = 'general' then 'abreviado' else 'pymes' end),
    'mapeo', coalesce((select jsonb_agg(jsonb_build_object('model', m.model, 'statement', m.statement, 'line_code', m.line_code, 'account_prefix', m.account_prefix,
                                                         'sign', m.sign, 'by_balance', m.by_balance, 'origin', m.origin, 'excluded', m.excluded, 'note', m.note))
                         from public.annual_accounts_mapping m where m.company_id = p_company and m.statement in ('balance', 'pyg')), '[]'::jsonb),
    'saldos', v_saldos, 'entre', v_entre, 'mezclados', v_mezclados);
end $$;
comment on function public.conta_grupo_saldos(uuid, uuid, date, date) is
  'GRE1 · Los saldos de una empresa de un grupo (conta_saldos_cuentas) y, aparte, los que son con otra empresa del mismo grupo, por N.I.F. Para los informes del grupo.';
revoke all on function public.conta_grupo_saldos(uuid, uuid, date, date) from public, anon;
grant execute on function public.conta_grupo_saldos(uuid, uuid, date, date) to authenticated;

-- 4 · El I.V.A. de una empresa del grupo en un trimestre ──────────────────────────────────────────────────────────────────
create or replace function public.conta_grupo_iva(p_grupo uuid, p_company uuid, p_ejercicio integer, p_trimestre integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_desp uuid; v_periodos text[]; v_p text; v_r public.tax_return; v_dev numeric := 0; v_ded numeric := 0; v_d numeric; v_s numeric; v_pres int := 0;
  -- Las mismas casillas que suma conta_impuesto_303_calcular en la [27] y en la [45].
  k_dev constant text[] := array['152','167','03','155','06','09','11','13','15','158','170','18','21','24','26'];
  k_ded constant text[] := array['29','31','33','35','37','39','41','42','43','44'];
begin
  select g.account_id into v_desp from public.conta_grupo_empresas g join public.conta_grupo_empresas_miembro m on m.grupo_id = g.id and m.company_id = p_company where g.id = p_grupo;
  if v_desp is null or not public._conta_es_mi_despacho(v_desp) then raise exception 'Esa empresa no está en ese grupo.' using errcode = 'P0002'; end if;
  if not public._conta_grupo_ve(v_desp, p_company, 'impuestos') then raise exception 'No tienes permiso para ver los impuestos de esta empresa.' using errcode = '42501'; end if;
  if p_trimestre is null or p_trimestre not between 1 and 4 or p_ejercicio is null or p_ejercicio not between 2000 and 2100 then raise exception 'Ese trimestre no está bien.' using errcode = '22023'; end if;
  if public._conta_303_simplificada(p_company) then return jsonb_build_object('estado', 'simplificado'); end if;
  if coalesce(public.conta_impuesto_cadencia_de(p_company, '303'), 'quarterly') = 'monthly' then
    select array_agg(lpad(x::text, 2, '0') order by x) into v_periodos from generate_series(p_trimestre * 3 - 2, p_trimestre * 3) x;
  else v_periodos := array[p_trimestre || 'T']; end if;
  foreach v_p in array v_periodos loop
    select * into v_r from public.tax_return t where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_ejercicio and t.period = v_p and t.sequence = 1
                                                 and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded');
    if v_r.id is not null and exists (select 1 from public.tax_return_box b where b.tax_return_id = v_r.id and b.box in ('27', '45') and b.value is not null) then
      select coalesce(sum(b.value) filter (where b.box = '27'), 0), coalesce(sum(b.value) filter (where b.box = '45'), 0) into v_d, v_s
        from public.tax_return_box b where b.tax_return_id = v_r.id;
      v_pres := v_pres + 1;
    else
      begin
        select coalesce(sum(x.valor) filter (where x.caja = any (k_dev)), 0), coalesce(sum(x.valor) filter (where x.caja = any (k_ded)), 0) into v_d, v_s
          from (select l.caja, l.valor from public._conta_303_libro_por_casilla(p_company, p_ejercicio, v_p) l
                union all select g.caja, g.valor from public.conta_impuesto_303_regularizacion(p_company, p_ejercicio, v_p) g
                union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_ejercicio, v_p) g) x;
      exception when insufficient_privilege then
        -- Los libros de impuestos solo los abre quien gestiona los de la cuenta que tiene abierta.
        return jsonb_build_object('estado', 'sin_permiso');
      end;
    end if;
    v_dev := v_dev + v_d; v_ded := v_ded + v_s;
  end loop;
  return jsonb_build_object('estado', case when v_pres = cardinality(v_periodos) then 'presentado' when v_pres > 0 then 'en_parte' else 'libros' end,
                            'repercutido', round(v_dev, 2), 'soportado', round(v_ded, 2));
end $$;
comment on function public.conta_grupo_iva(uuid, uuid, integer, integer) is
  'GRE1 · El I.V.A. de un trimestre de una empresa de un grupo: el de su 303 presentado o, si no, el de sus libros con las mismas casillas. Para los informes del grupo.';
revoke all on function public.conta_grupo_iva(uuid, uuid, integer, integer) from public, anon;
grant execute on function public.conta_grupo_iva(uuid, uuid, integer, integer) to authenticated;
