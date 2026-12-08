-- supabase/migrations/20261214T0400_e5a_series_asientos.sql
--
-- E5a · Definiciones › Series, calcada de «Series de asientos» de ERP10 (plan claude/plan_e5_parametros_series_07-12.md,
-- maqueta E5 estado 4; captura de ERP10 de Julio del 07/12). Hasta hoy los nombres de las series estaban escritos en el
-- código (NOMBRE_SERIE: Ventas, Compras, Banco, General, Nóminas); ahora son de cada empresa, como en ERP10, y se cambian
-- en su ventana. SOLO AÑADE: una tabla nueva, sus filas y tres funciones nuevas. No cambia journal_entry ni ninguna
-- función que exista.
--
--   1. conta_serie_asiento: las series de cada empresa (código y descripción), sembrada para TODAS las empresas con las
--      cinco de ERP10: 1 Facturas expedidas · 2 Facturas recibidas · 3 Tesorería · 4 General · 9 Asientos automáticos.
--      Una empresa dada de alta después, sin filas: la ventana y el código enseñan las mismas cinco (caída).
--   2. conta_series_asiento(empresa, ejercicio): la lista, con los asientos de cada serie en el ejercicio (lo que añade
--      Sumied: la columna gris «Asientos <año>») y si se puede borrar.
--   3. conta_serie_asiento_guardar: cambiar el nombre (o volver a crear una de las cinco). Una serie NUEVA, con otro
--      código, no: el CHECK de journal_entry.series solo admite 1, 2, 3, 4 y 9 (y la 8 de lo traído), y Sumied no sabe
--      apuntar en otra; ampliarlo toca la numeración, la salida a ERP10 y Diez. Va en otro PR, cuando Julio lo pida.
--   4. conta_serie_asiento_borrar: solo una serie sin ningún asiento (de ningún ejercicio) y que no sea una de las cinco
--      que Sumied usa sola (las facturas, el banco, las nóminas…). Hoy no hay ninguna así: queda para las series nuevas.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T0400_e5a_series_asientos.down.sql

-- 1 · La tabla ---------------------------------------------------------------------------
create table if not exists public.conta_serie_asiento (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  company_id       uuid not null references public.company(id) on delete cascade,
  codigo           smallint not null check (codigo between 1 and 99),
  descripcion      text not null check (btrim(descripcion) <> '' and length(descripcion) <= 60),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by_name  text,
  constraint conta_serie_asiento_una unique (company_id, codigo)
);
comment on table public.conta_serie_asiento is
  'E5a · Las series de asientos de cada empresa (Definiciones › Series, como «Series de asientos» de ERP10): código y descripción. Sin fila, el nombre de siempre de las cinco de ERP10.';
drop trigger if exists trg_conta_serie_asiento_misma_cuenta on public.conta_serie_asiento;
create trigger trg_conta_serie_asiento_misma_cuenta before insert or update on public.conta_serie_asiento
  for each row execute function public.conta_misma_cuenta();
alter table public.conta_serie_asiento enable row level security;
revoke all on public.conta_serie_asiento from public, anon, authenticated;
grant all on public.conta_serie_asiento to service_role;
grant select on public.conta_serie_asiento to authenticated;
drop policy if exists conta_serie_asiento_select on public.conta_serie_asiento;
create policy conta_serie_asiento_select on public.conta_serie_asiento for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- Las cinco de ERP10, para todas las empresas (las que ya tengan alguna, se quedan como están).
insert into public.conta_serie_asiento (account_id, company_id, codigo, descripcion, updated_by_name)
select c.account_id, c.id, s.codigo, s.descripcion, 'E5a · las de ERP10'
  from public.company c
 cross join (values (1::smallint, 'Facturas expedidas'), (2::smallint, 'Facturas recibidas'), (3::smallint, 'Tesorería'),
                    (4::smallint, 'General'), (9::smallint, 'Asientos automáticos')) s(codigo, descripcion)
on conflict (company_id, codigo) do nothing;

-- Las cinco de siempre (las que admite journal_entry.series para apuntar), con su nombre de ERP10.
create or replace function public._conta_series_de_siempre()
returns table (codigo smallint, descripcion text) language sql immutable set search_path = public as $$
  values (1::smallint, 'Facturas expedidas'::text), (2::smallint, 'Facturas recibidas'), (3::smallint, 'Tesorería'),
         (4::smallint, 'General'), (9::smallint, 'Asientos automáticos')
$$;
revoke all on function public._conta_series_de_siempre() from public, anon;
grant execute on function public._conta_series_de_siempre() to authenticated, service_role;

-- 2 · La lista ----------------------------------------------------------------------------
create or replace function public.conta_series_asiento(p_company uuid, p_ejercicio text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid; v_ej record; v_r jsonb;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_acc)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  -- El ejercicio: el pedido (su código, «2026»); si no, el de hoy; si no, el más reciente.
  select y.id, y.code into v_ej from public.fiscal_year y
   where y.company_id = p_company
   order by (y.code = p_ejercicio) desc nulls last, (current_date between y.starts_on and y.ends_on) desc, y.starts_on desc
   limit 1;
  with s as (
    select t.codigo, t.descripcion from public.conta_serie_asiento t where t.company_id = p_company
    union all
    select d.codigo, d.descripcion from public._conta_series_de_siempre() d
     where not exists (select 1 from public.conta_serie_asiento t where t.company_id = p_company and t.codigo = d.codigo)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'codigo', s.codigo, 'descripcion', s.descripcion,
           -- Los asientos del ejercicio (propuestos no: aún no son asientos).
           'asientos', (select count(*) from public.journal_entry e
                         where e.company_id = p_company and e.series = s.codigo and e.fiscal_year_id = v_ej.id and e.status <> 'propuesto'),
           'de_siempre', exists (select 1 from public._conta_series_de_siempre() d where d.codigo = s.codigo),
           'con_asientos', exists (select 1 from public.journal_entry e where e.company_id = p_company and e.series = s.codigo))
         order by s.codigo), '[]'::jsonb) into v_r
    from s;
  return jsonb_build_object('ejercicio', v_ej.code, 'series', v_r);
end $$;
comment on function public.conta_series_asiento(uuid, text) is
  'E5a · Las series de asientos de una empresa (las cinco de ERP10 aunque no tenga filas), con sus asientos en el ejercicio pedido (sin él, el de hoy) y si tienen alguno.';
revoke all on function public.conta_series_asiento(uuid, text) from public, anon;
grant execute on function public.conta_series_asiento(uuid, text) to authenticated, service_role;

-- 3 · Guardar (cambiar el nombre) -----------------------------------------------------------
create or replace function public.conta_serie_asiento_guardar(p_company uuid, p_codigo smallint, p_descripcion text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_quien text; v_desc text := btrim(coalesce(p_descripcion, '')); v_antes text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia las series.' using errcode = '42501';
  end if;
  if v_desc = '' then raise exception 'Falta la descripción de la serie.' using errcode = '22023'; end if;
  if length(v_desc) > 60 then raise exception 'La descripción de la serie es de 60 letras como mucho.' using errcode = '22023'; end if;
  if p_codigo is null or not exists (select 1 from public._conta_series_de_siempre() d where d.codigo = p_codigo) then
    raise exception 'Sumied aún no apunta en series nuevas: solo en la 1, 2, 3, 4 y 9. Se puede cambiar su nombre.' using errcode = '22023';
  end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  select coalesce(t.descripcion, d.descripcion) into v_antes
    from public._conta_series_de_siempre() d left join public.conta_serie_asiento t on t.company_id = p_company and t.codigo = d.codigo
   where d.codigo = p_codigo;
  insert into public.conta_serie_asiento (account_id, company_id, codigo, descripcion, updated_by_name)
  values (v_acc, p_company, p_codigo, v_desc, v_quien)
  on conflict (company_id, codigo) do update set descripcion = excluded.descripcion, updated_at = now(), updated_by_name = excluded.updated_by_name;
  return jsonb_build_object('codigo', p_codigo, 'descripcion', v_desc,
    'texto', case when v_antes = v_desc then format('La serie %s ya se llamaba «%s».', p_codigo, v_desc)
                  else format('Guardado: la serie %s se llama «%s» (antes «%s»).', p_codigo, v_desc, v_antes) end);
end $$;
comment on function public.conta_serie_asiento_guardar(uuid, smallint, text, text) is
  'E5a · Cambia el nombre de una serie de asientos de la empresa (solo la 1, 2, 3, 4 y 9: las que admite journal_entry.series). Administrador o encargado.';
revoke all on function public.conta_serie_asiento_guardar(uuid, smallint, text, text) from public, anon;
grant execute on function public.conta_serie_asiento_guardar(uuid, smallint, text, text) to authenticated, service_role;

-- 4 · Borrar -----------------------------------------------------------------------------
create or replace function public.conta_serie_asiento_borrar(p_company uuid, p_codigo smallint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_n bigint; v_desc text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta borra series.' using errcode = '42501';
  end if;
  select count(*) into v_n from public.journal_entry where company_id = p_company and series = p_codigo;
  if v_n > 0 then
    raise exception 'La serie % tiene % asientos: una serie con asientos no se puede borrar; solo cambiarle el nombre.', p_codigo, v_n using errcode = '23503';
  end if;
  if exists (select 1 from public._conta_series_de_siempre() d where d.codigo = p_codigo) then
    raise exception 'La serie % la usa Sumied para apuntar solo (facturas, banco, nóminas…): no se borra; solo se le cambia el nombre.', p_codigo using errcode = '23503';
  end if;
  delete from public.conta_serie_asiento where company_id = p_company and codigo = p_codigo returning descripcion into v_desc;
  if v_desc is null then raise exception 'La serie % no está.', p_codigo using errcode = 'P0002'; end if;
  return jsonb_build_object('codigo', p_codigo, 'texto', format('Borrada la serie %s «%s».', p_codigo, v_desc));
end $$;
comment on function public.conta_serie_asiento_borrar(uuid, smallint) is
  'E5a · Borra una serie de asientos de la empresa: solo si no tiene ningún asiento y no es una de las cinco que usa Sumied. Administrador o encargado.';
revoke all on function public.conta_serie_asiento_borrar(uuid, smallint) from public, anon;
grant execute on function public.conta_serie_asiento_borrar(uuid, smallint) to authenticated, service_role;
