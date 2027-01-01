-- cambia: public.conta_ajustes_compras_guardar(uuid,boolean,boolean,text) · prueba: supabase/staging/sql/20270101_b8ucmc_aut2_lo_normal_del_despacho_prueba.sql
-- cambia: public.company · prueba: supabase/staging/sql/20270101_b8ucmc_aut2_lo_normal_del_despacho_prueba.sql
-- cambia: public.company_tax_profile · prueba: supabase/staging/sql/20270101_b8ucmc_aut2_lo_normal_del_despacho_prueba.sql
--
-- supabase/migrations/20270101T1400_b8ucmc_aut2_lo_normal_del_despacho.sql
--
-- AUT2 · LO NORMAL DEL DESPACHO (propuesta aprobada por Julio el 01/01/2027, paso 2). Un despacho dice una vez qué hace Sumied solo en sus autónomos y en
-- sus sociedades, y cada empresa lo sigue hasta que alguien pone en ella otra cosa.
--   1. conta_automatizacion_despacho: una fila por cuenta-despacho (accounts.tax_advisor_since). Sin fila, no hay nada común: todo como hasta hoy.
--   2. company_purchase_setting.segun_despacho: la empresa sigue al despacho. Nace en falso: AL PASAR ESTA MIGRACIÓN NO CAMBIA NINGUNA EMPRESA.
--   3. El valor que manda sigue siendo company_purchase_setting.post_safe_invoices, que es lo que leen las tareas que apuntan y la pantalla: aquí solo se pone
--      al día en las que siguen al despacho. Así ninguna de esas funciones cambia.
--   4. Una empresa nueva de un despacho que ya ha dicho lo normal nace siguiéndolo, y si pasa de autónomo a sociedad (o al revés), toma el que le toca.
--   5. conta_ajustes_compras_guardar, misma firma: lo que una persona pone en una empresa es suyo y deja de seguir al despacho.
-- Solo las empresas de la propia cuenta del despacho, como los valores comunes de la E5b2. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270101T1400_b8ucmc_aut2_lo_normal_del_despacho.down.sql

-- 1 · Lo normal ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_automatizacion_despacho (
  -- Sin clave ajena a accounts: ponerla o quitarla cierra esa tabla, que la lee cada petición (como en la E7a con la de las entradas).
  account_id uuid primary key,
  autonomos_solas boolean not null,
  sociedades_solas boolean not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text
);
comment on table public.conta_automatizacion_despacho is
  'AUT2 · Lo normal del despacho en «Qué hace Sumied solo»: contabilizar lo seguro (true) o solo preparar (false), en sus autónomos y en sus sociedades. Lo siguen las empresas con company_purchase_setting.segun_despacho. Se escribe solo con conta_automatizacion_despacho_poner.';
alter table public.conta_automatizacion_despacho enable row level security;
drop policy if exists conta_automatizacion_despacho_leer on public.conta_automatizacion_despacho;
create policy conta_automatizacion_despacho_leer on public.conta_automatizacion_despacho for select to authenticated
  using (public.belongs_to_account(account_id));
revoke all on table public.conta_automatizacion_despacho from anon, authenticated;
grant select on table public.conta_automatizacion_despacho to authenticated;

alter table public.company_purchase_setting add column if not exists segun_despacho boolean not null default false;
comment on column public.company_purchase_setting.segun_despacho is
  'AUT2 · La empresa sigue lo normal de su despacho (conta_automatizacion_despacho): post_safe_invoices lo pone Sumied. Falso: el valor es suyo.';

-- 2 · Lo que le toca a una empresa, y ponérselo ─────────────────────────────────────────────────────────────────────────
-- Nulo: su cuenta no es un despacho o aún no ha dicho lo normal.
create or replace function public._conta_automatizacion_toca(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case when public._conta_303_estimacion(c.id) then d.autonomos_solas else d.sociedades_solas end
    from public.company c
    join public.accounts a on a.id = c.account_id and a.tax_advisor_since is not null
    join public.conta_automatizacion_despacho d on d.account_id = c.account_id
   where c.id = p_company
$$;
revoke all on function public._conta_automatizacion_toca(uuid) from public, anon, authenticated;

-- Disparador de company: la empresa nueva de un despacho con lo normal dicho nace siguiéndolo.
create or replace function public._conta_automatizacion_empresa_nueva()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_solas boolean := public._conta_automatizacion_toca(new.id);
begin
  if v_solas is null then return null; end if;
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, receives_goods_reason, post_safe_invoices, segun_despacho, updated_by_name)
  values (new.id, new.account_id, false, 'Empresa nueva del despacho.', v_solas, true, 'Sumied (como el despacho)')
  on conflict (company_id) do nothing;
  return null;
end $$;
revoke all on function public._conta_automatizacion_empresa_nueva() from public, anon, authenticated;
create or replace trigger conta_automatizacion_empresa_nueva after insert on public.company
  for each row execute function public._conta_automatizacion_empresa_nueva();

-- Disparador de company_tax_profile: al decir si es autónomo o sociedad, la que sigue al despacho toma el que le toca.
create or replace function public._conta_automatizacion_regimen()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.tax_regime is not distinct from old.tax_regime then return null; end if;
  update public.company_purchase_setting s set post_safe_invoices = t.solas, updated_at = now(), updated_by = null, updated_by_name = 'Sumied (como el despacho)'
    from (select public._conta_automatizacion_toca(new.company_id) as solas) t
   where s.company_id = new.company_id and s.segun_despacho and t.solas is not null and s.post_safe_invoices is distinct from t.solas;
  return null;
end $$;
revoke all on function public._conta_automatizacion_regimen() from public, anon, authenticated;
create or replace trigger conta_automatizacion_regimen after insert or update of tax_regime on public.company_tax_profile
  for each row execute function public._conta_automatizacion_regimen();

-- 3 · Guardar lo normal, y ponerlo en las que lo siguen ─────────────────────────────────────────────────────────────────
create or replace function public.conta_automatizacion_despacho_poner(p_account uuid, p_autonomos boolean, p_sociedades boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_siguen int; v_cambian int;
begin
  if p_account is null or not public.current_user_is_admin_or_manager_of(p_account) then
    raise exception 'Lo normal del despacho lo cambia un administrador o un encargado.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_account and a.tax_advisor_since is not null) then
    raise exception 'Esta cuenta no es un despacho: cada empresa lleva su propio ajuste.' using errcode = '22023';
  end if;
  if p_autonomos is null or p_sociedades is null then
    raise exception 'Falta decir qué se hace en los autónomos y en las sociedades.' using errcode = '22023';
  end if;
  insert into public.conta_automatizacion_despacho as d (account_id, autonomos_solas, sociedades_solas, updated_by, updated_by_name)
  values (p_account, p_autonomos, p_sociedades, auth.uid(), p_quien_nombre)
  on conflict (account_id) do update set autonomos_solas = excluded.autonomos_solas, sociedades_solas = excluded.sociedades_solas,
         updated_at = now(), updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name;
  with c as (
    update public.company_purchase_setting s
       set post_safe_invoices = public._conta_automatizacion_toca(s.company_id), updated_at = now(), updated_by = auth.uid(), updated_by_name = p_quien_nombre
     where s.account_id = p_account and s.segun_despacho and s.post_safe_invoices is distinct from public._conta_automatizacion_toca(s.company_id)
    returning 1)
  select count(*) into v_cambian from c;
  select count(*) into v_siguen from public.company_purchase_setting s where s.account_id = p_account and s.segun_despacho;
  return jsonb_build_object('siguen', v_siguen, 'cambian', v_cambian);
end $$;
comment on function public.conta_automatizacion_despacho_poner(uuid, boolean, boolean, text) is
  'AUT2 · Guarda lo normal del despacho (contabilizar lo seguro en autónomos y en sociedades) y lo pone en las empresas que lo siguen. Administradores y encargados.';
revoke all on function public.conta_automatizacion_despacho_poner(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.conta_automatizacion_despacho_poner(uuid, boolean, boolean, text) to authenticated;

-- 4 · Que unas empresas pasen a seguir al despacho ──────────────────────────────────────────────────────────────────────
create or replace function public.conta_automatizacion_seguir(p_account uuid, p_empresas uuid[], p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_cambian int; v_ponen int;
begin
  if p_account is null or not public.current_user_is_admin_or_manager_of(p_account) then
    raise exception 'Esto lo cambia un administrador o un encargado del despacho.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_automatizacion_despacho d join public.accounts a on a.id = d.account_id and a.tax_advisor_since is not null where d.account_id = p_account) then
    raise exception 'El despacho todavía no ha dicho qué es lo normal: se pone en Configuración del despacho › Automatización.' using errcode = '22023';
  end if;
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_empresas, '{}')) x;
  if v_ids is null then raise exception 'No has elegido ninguna empresa.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_ids) x where not exists (select 1 from public.company c where c.id = x and c.account_id = p_account)) then
    raise exception 'Alguna de esas empresas no es de la cuenta del despacho.' using errcode = '42501';
  end if;
  select count(*) into v_cambian from unnest(v_ids) x left join public.company_purchase_setting s on s.company_id = x
   where coalesce(s.post_safe_invoices, false) is distinct from public._conta_automatizacion_toca(x);
  insert into public.company_purchase_setting as s (company_id, account_id, receives_goods, receives_goods_reason, post_safe_invoices, segun_despacho, updated_by, updated_by_name)
  select x, p_account, false, 'Empresa del despacho.', public._conta_automatizacion_toca(x), true, auth.uid(), p_quien_nombre from unnest(v_ids) x
  on conflict (company_id) do update set post_safe_invoices = excluded.post_safe_invoices, segun_despacho = true,
         updated_at = now(), updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name
   where not s.segun_despacho or s.post_safe_invoices is distinct from excluded.post_safe_invoices;
  get diagnostics v_ponen = row_count;
  return jsonb_build_object('ponen', v_ponen, 'cambian', v_cambian);
end $$;
comment on function public.conta_automatizacion_seguir(uuid, uuid[], text) is
  'AUT2 · Esas empresas de la cuenta del despacho pasan a seguir lo normal de él en «Qué hace Sumied solo». Devuelve cuántas se ponen y en cuántas cambia lo que se hacía.';
revoke all on function public.conta_automatizacion_seguir(uuid, uuid[], text) from public, anon;
grant execute on function public.conta_automatizacion_seguir(uuid, uuid[], text) to authenticated;

-- 5 · Lo que una persona pone en una empresa es suyo ────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_ajustes_compras_guardar(uuid,boolean,boolean,text)', '20270101T1400_b8ucmc_aut2_lo_normal_del_despacho');
create or replace function public.conta_ajustes_compras_guardar(p_company uuid, p_recibe boolean, p_apuntar_seguro boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia los ajustes de compras.' using errcode = '42501';
  end if;
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, receives_goods_reason, post_safe_invoices, updated_at, updated_by, updated_by_name)
  values (p_company, v_acc, p_recibe, 'Lo decidió ' || coalesce(p_quien_nombre, 'una persona') || ' el ' || to_char(now() at time zone 'Europe/Madrid', 'DD/MM/YYYY') || '.',
          p_apuntar_seguro, now(), auth.uid(), p_quien_nombre)
  on conflict (company_id) do update
     set receives_goods = excluded.receives_goods, receives_goods_reason = excluded.receives_goods_reason,
         post_safe_invoices = excluded.post_safe_invoices, segun_despacho = false, updated_at = now(), updated_by = auth.uid(), updated_by_name = p_quien_nombre;
  return (select to_jsonb(s) from public.company_purchase_setting s where s.company_id = p_company);
end $$;
revoke all on function public.conta_ajustes_compras_guardar(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.conta_ajustes_compras_guardar(uuid, boolean, boolean, text) to authenticated;

notify pgrst, 'reload schema';
