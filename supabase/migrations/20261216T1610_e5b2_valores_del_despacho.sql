-- supabase/migrations/20261216T1610_e5b2_valores_del_despacho.sql
--
-- E5b2 · Valores del despacho que heredan las empresas (regla 3 de Julio, 07/12; plan claude/plan_e5_parametros_series_07-12.md).
-- Va DETRÁS de la 1500 de la E5c (la prorrata en un solo dato): la rama sale de conta/e5c-prorrata-un-dato.
--
-- Qué es «el despacho»: una cuenta marcada como asesoría (accounts.tax_advisor_since, P01). Sus empresas heredan los
-- valores comunes del despacho salvo que tengan uno propio. Una cuenta que no es despacho no tiene esa capa: sus
-- empresas usan lo suyo o, sin valor, lo de serie de Sumied (no, no, sin prorrata: lo de siempre).
--
-- Qué parámetros heredan hoy (los de Parametrización que se guardan en company_tax_profile): «Empresa acogida al
-- criterio de caja» (vat_cash_basis), «S.I.I.» (sii) y «Aplicar prorrata I.V.A.» con su % (vat_prorata + vat_prorata_pct:
-- van juntos, son un solo parámetro). Los niveles de la analítica no heredan (son de cada empresa, con sus listas).
--
-- Modelo, sin copias:
--   1. public.conta_parametros_despacho: una fila por cuenta-despacho con sus valores comunes. Sin fila = los de serie.
--      Se escribe solo con conta_parametros_despacho_poner (quien administra o gestiona la cuenta).
--   2. company_tax_profile.vat_cash_basis, sii y vat_prorata pasan a admitir NULL = «hereda» (sin valor por defecto: una
--      fila nueva hereda). NO cambia ninguna fila: lo que ya hay se queda como valor propio de cada empresa (las
--      importadas de ERP10 quedan con lo suyo, regla 3). La restricción «a la par» de la E5c admite el par vacío.
--   3. public.conta_parametros_efectivos(empresa): EL ÚNICO sitio que decide el valor de cada uno y de dónde sale
--      ('empresa' | 'despacho' | 'serie'), y también el valor del despacho (null si la cuenta no es despacho).
--      Security invoker: desde la pantalla lee con los permisos de quien mira; dentro de una función de la base, con los
--      de ella.
--   4. Lo que lee esos parámetros pasa a leer el efectivo (cambio en caliente, contando que lo cambiado sale una vez):
--      conta_impuesto_303_calcular, conta_impuesto_303_fichero, conta_impuesto_reglas, conta_despacho_trimestre y la
--      conta_recibida_prorrata de la E5c. Respaldo antes de cada una (_respaldar_funcion), para la vuelta atrás.
--      conta_empresa_prorrata (E5c, la del front de antes, se borra en la E5c-2) escribe un valor propio: no cambia.
--
-- Medido en producción el 08/12 (solo lectura): 6 cuentas con empresas, 2 despachos (QBO INTEGRITY y Gestoría Demo);
-- 8 perfiles fiscales, todos con los tres valores puestos (quedan propios); ninguna vista lee company_tax_profile.
--
-- cambia: public.company_tax_profile · prueba: supabase/staging/sql/20261216_e5b2_valores_del_despacho_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261216_e5b2_valores_del_despacho_prueba.sql
-- cambia: public.conta_impuesto_303_fichero · prueba: supabase/staging/sql/20261216_e5b2_valores_del_despacho_prueba.sql
-- cambia: public.conta_impuesto_reglas · prueba: supabase/staging/sql/20261216_e5b2_valores_del_despacho_prueba.sql
-- cambia: public.conta_despacho_trimestre · prueba: supabase/staging/sql/20261216_e5b2_valores_del_despacho_prueba.sql
-- cambia: public.conta_recibida_prorrata · prueba: supabase/staging/sql/20261216_e5b2_valores_del_despacho_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261216T1610_e5b2_valores_del_despacho.down.sql

-- 1 · Los valores comunes del despacho ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_parametros_despacho (
  account_id      uuid primary key references public.accounts(id) on delete cascade,
  vat_cash_basis  boolean not null default false,
  sii             boolean not null default false,
  vat_prorata     boolean not null default false,
  vat_prorata_pct numeric,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint conta_parametros_despacho_prorrata_a_la_par
    check ((vat_prorata is false and vat_prorata_pct is null) or (vat_prorata is true and vat_prorata_pct is not null and vat_prorata_pct >= 0 and vat_prorata_pct < 100))
);
comment on table public.conta_parametros_despacho is
  'E5b2 · «Valores del despacho» (Definiciones › Parámetros): los valores comunes de una cuenta-despacho (accounts.tax_advisor_since) que heredan sus empresas sin valor propio. Se leen siempre por conta_parametros_efectivos; se escriben con conta_parametros_despacho_poner.';
alter table public.conta_parametros_despacho enable row level security;
drop policy if exists conta_parametros_despacho_select on public.conta_parametros_despacho;
create policy conta_parametros_despacho_select on public.conta_parametros_despacho for select to authenticated
  using (public.belongs_to_account(account_id));
revoke all on table public.conta_parametros_despacho from anon, authenticated;
grant select on table public.conta_parametros_despacho to authenticated;

-- 2 · NULL = hereda ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.company_tax_profile alter column vat_cash_basis drop not null, alter column vat_cash_basis drop default;
alter table public.company_tax_profile alter column sii drop not null, alter column sii drop default;
alter table public.company_tax_profile alter column vat_prorata drop not null, alter column vat_prorata drop default;
alter table public.company_tax_profile drop constraint if exists company_tax_profile_prorrata_a_la_par;
alter table public.company_tax_profile add constraint company_tax_profile_prorrata_a_la_par
  check ((vat_prorata is null and vat_prorata_pct is null) or (vat_prorata is false and vat_prorata_pct is null)
         or (vat_prorata is true and vat_prorata_pct is not null and vat_prorata_pct >= 0 and vat_prorata_pct < 100));
comment on column public.company_tax_profile.vat_cash_basis is
  'E5b2 · «Empresa acogida al criterio de caja» PROPIO de la empresa; NULL = hereda el del despacho (o el de serie, no). Se lee SIEMPRE por conta_parametros_efectivos.';
comment on column public.company_tax_profile.sii is
  'E5b2 · «S.I.I.» PROPIO de la empresa; NULL = hereda el del despacho (o el de serie, no). Se lee SIEMPRE por conta_parametros_efectivos.';
comment on column public.company_tax_profile.vat_prorata is
  'E5c/E5b2 · «Aplicar prorrata I.V.A.» PROPIO de la empresa, con su % (vat_prorata_pct); NULL (los dos) = hereda el del despacho (o sin prorrata). Se lee SIEMPRE por conta_parametros_efectivos.';
comment on column public.company_tax_profile.vat_prorata_pct is
  'E5c/E5b2 · El % de prorrata propio (de 0 a menos de 100), solo con vat_prorata marcada. Se lee SIEMPRE por conta_parametros_efectivos.';

-- 3 · El valor efectivo y de dónde sale: un solo sitio ───────────────────────────────────────────────────────────────
create or replace function public.conta_parametros_efectivos(p_company uuid)
returns table (
  despacho boolean,
  vat_cash_basis boolean, vat_cash_basis_origen text,
  sii boolean, sii_origen text,
  vat_prorata boolean, vat_prorata_pct numeric, vat_prorata_origen text,
  despacho_vat_cash_basis boolean, despacho_sii boolean, despacho_vat_prorata boolean, despacho_vat_prorata_pct numeric
) language sql stable security invoker set search_path = public as $$
  select x.es,
         coalesce(tp.vat_cash_basis, case when x.es then coalesce(d.vat_cash_basis, false) end, false),
         case when tp.vat_cash_basis is not null then 'empresa' when x.es then 'despacho' else 'serie' end,
         coalesce(tp.sii, case when x.es then coalesce(d.sii, false) end, false),
         case when tp.sii is not null then 'empresa' when x.es then 'despacho' else 'serie' end,
         coalesce(tp.vat_prorata, case when x.es then coalesce(d.vat_prorata, false) end, false),
         case when tp.vat_prorata is not null then tp.vat_prorata_pct when x.es then d.vat_prorata_pct end,
         case when tp.vat_prorata is not null then 'empresa' when x.es then 'despacho' else 'serie' end,
         case when x.es then coalesce(d.vat_cash_basis, false) end,
         case when x.es then coalesce(d.sii, false) end,
         case when x.es then coalesce(d.vat_prorata, false) end,
         case when x.es then d.vat_prorata_pct end
    from public.company c
    join public.accounts a on a.id = c.account_id
    cross join lateral (select a.tax_advisor_since is not null as es) x
    left join public.company_tax_profile tp on tp.company_id = c.id
    left join public.conta_parametros_despacho d on d.account_id = c.account_id
   where c.id = p_company
$$;
comment on function public.conta_parametros_efectivos(uuid) is
  'E5b2 · El ÚNICO sitio que decide el criterio de caja, el SII y la prorrata de una empresa: el propio (company_tax_profile), si no el del despacho (conta_parametros_despacho, si su cuenta es despacho), si no el de serie. Dice de dónde sale cada uno y el valor del despacho.';
revoke all on function public.conta_parametros_efectivos(uuid) from public, anon;
grant execute on function public.conta_parametros_efectivos(uuid) to authenticated;

-- Cuántas empresas lo heredan, dicho bien.
create or replace function public._e5b2_heredan(p_n int) returns text language sql immutable set search_path = public as $$
  select case p_n when 0 then 'ninguna empresa lo hereda ahora' when 1 then 'lo hereda 1 empresa' else format('lo heredan %s empresas', p_n) end
$$;
revoke all on function public._e5b2_heredan(int) from public, anon, authenticated;

-- Guardar los valores del despacho.
create or replace function public.conta_parametros_despacho_poner(p_account uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  a public.accounts;
  v_old public.conta_parametros_despacho;
  v_caja boolean; v_sii boolean; v_pr boolean; v_pct numeric;
  v_partes text[] := '{}';
  v_n int;
begin
  select * into a from public.accounts where id = p_account;
  if a.id is null or not public.belongs_to_account(p_account) then
    raise exception 'No eres de esta cuenta.' using errcode = '42501';
  end if;
  if a.tax_advisor_since is null then
    raise exception 'Esta cuenta no es un despacho: sus empresas no heredan valores comunes.' using errcode = '22023';
  end if;
  if not public.current_user_is_admin_or_manager_of(p_account) then
    raise exception 'Los valores del despacho los cambia quien administra la cuenta.' using errcode = '42501';
  end if;
  select * into v_old from public.conta_parametros_despacho where account_id = p_account for update;
  v_caja := coalesce((d->>'vat_cash_basis')::boolean, v_old.vat_cash_basis, false);
  v_sii  := coalesce((d->>'sii')::boolean, v_old.sii, false);
  v_pr   := coalesce((d->>'vat_prorata')::boolean, v_old.vat_prorata, false);
  v_pct  := case when d ? 'vat_prorata' then round((d->>'vat_prorata_pct')::numeric, 2) else v_old.vat_prorata_pct end;
  if not v_pr then v_pct := null; end if;
  if v_pr and (v_pct is null or v_pct < 0 or v_pct >= 100) then
    raise exception 'Con «Aplicar prorrata I.V.A.» marcada, el %% va de 0 a menos de 100 (el 100 %% es no tener prorrata).' using errcode = '22023';
  end if;
  if v_caja is not distinct from coalesce(v_old.vat_cash_basis, false) and v_sii is not distinct from coalesce(v_old.sii, false)
     and v_pr is not distinct from coalesce(v_old.vat_prorata, false) and v_pct is not distinct from v_old.vat_prorata_pct then
    return jsonb_build_object('guardado', false, 'texto', 'No había nada que guardar.');
  end if;
  insert into public.conta_parametros_despacho as p (account_id, vat_cash_basis, sii, vat_prorata, vat_prorata_pct, updated_by)
  values (p_account, v_caja, v_sii, v_pr, v_pct, auth.uid())
  on conflict (account_id) do update set vat_cash_basis = excluded.vat_cash_basis, sii = excluded.sii, vat_prorata = excluded.vat_prorata,
         vat_prorata_pct = excluded.vat_prorata_pct, updated_by = excluded.updated_by, updated_at = now();
  if v_caja is distinct from coalesce(v_old.vat_cash_basis, false) then
    select count(*) into v_n from public.company c left join public.company_tax_profile tp on tp.company_id = c.id
     where c.account_id = p_account and tp.vat_cash_basis is null;
    v_partes := v_partes || format('criterio de caja: %s (%s)', case when v_caja then 'sí' else 'no' end, public._e5b2_heredan(v_n));
  end if;
  if v_sii is distinct from coalesce(v_old.sii, false) then
    select count(*) into v_n from public.company c left join public.company_tax_profile tp on tp.company_id = c.id
     where c.account_id = p_account and tp.sii is null;
    v_partes := v_partes || format('SII: %s (%s)', case when v_sii then 'sí' else 'no' end, public._e5b2_heredan(v_n));
  end if;
  if v_pr is distinct from coalesce(v_old.vat_prorata, false) or v_pct is distinct from v_old.vat_prorata_pct then
    select count(*) into v_n from public.company c left join public.company_tax_profile tp on tp.company_id = c.id
     where c.account_id = p_account and tp.vat_prorata is null;
    v_partes := v_partes || format('prorrata: %s (%s)',
      case when v_pr then replace(rtrim(rtrim(v_pct::text, '0'), '.'), '.', ',') || ' %' else 'sin prorrata' end, public._e5b2_heredan(v_n));
  end if;
  return jsonb_build_object('guardado', true, 'texto',
    'Guardado en los valores del despacho: ' || array_to_string(v_partes, '; ') || '. Las empresas con valor propio no cambian.');
end $$;
revoke all on function public.conta_parametros_despacho_poner(uuid, jsonb) from public, anon;
grant execute on function public.conta_parametros_despacho_poner(uuid, jsonb) to authenticated;

-- 4 · Lo que lee esos parámetros pasa a leer el efectivo ────────────────────────────────────────────────────────────
-- Cada cambio: respaldo, y se cambia el texto exacto medido (una vez; si no, para). Si ya está (pasa dos veces), nada.
create or replace function pg_temp.e5b2_cambiar(p_firma text, p_de text, p_a text) returns void language plpgsql as $$
declare v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'E5b2') > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> 1 then raise exception 'E5b2: % no es la medida (% veces lo que se cambia, y era 1): no se toca.', p_firma, v_n; end if;
  perform public._respaldar_funcion(p_firma, '20261216T1610_e5b2_valores_del_despacho');
  execute replace(v_def, p_de, p_a);
end $$;

select pg_temp.e5b2_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)',
  'select * into p from public.company_tax_profile where company_id = p_company;',
  'select * into p from public.company_tax_profile where company_id = p_company;
  select e.vat_cash_basis, e.sii, e.vat_prorata, e.vat_prorata_pct into p.vat_cash_basis, p.sii, p.vat_prorata, p.vat_prorata_pct
    from public.conta_parametros_efectivos(p_company) e;   -- E5b2: el valor efectivo (propio, del despacho o de serie)');

select pg_temp.e5b2_cambiar('public.conta_impuesto_reglas(uuid)',
  'select * into p from public.company_tax_profile where company_id = p_company;',
  'select * into p from public.company_tax_profile where company_id = p_company;
  select e.vat_cash_basis, e.sii, e.vat_prorata, e.vat_prorata_pct into p.vat_cash_basis, p.sii, p.vat_prorata, p.vat_prorata_pct
    from public.conta_parametros_efectivos(p_company) e;   -- E5b2: el valor efectivo (propio, del despacho o de serie)');

select pg_temp.e5b2_cambiar('public.conta_impuesto_303_fichero(uuid)',
  'select * into p from public.company_tax_profile where company_id = r.company_id;',
  'select * into p from public.company_tax_profile where company_id = r.company_id;
  select e.vat_cash_basis, e.sii, e.vat_prorata, e.vat_prorata_pct into p.vat_cash_basis, p.sii, p.vat_prorata, p.vat_prorata_pct
    from public.conta_parametros_efectivos(r.company_id) e;   -- E5b2: el valor efectivo (propio, del despacho o de serie)');

-- El trimestre del despacho: dos cambios en la misma función (el respaldo, con el primero; el segundo ya lleva la marca).
do $$
declare
  v_firma text := 'public.conta_despacho_trimestre(uuid,integer,text,date)';
  v_def text; v_n int;
  v_de1 text := 'tp.vat_period, tp.sii, tp.vat_prorata, tp.vat_prorata_pct,';
  v_a1  text := 'tp.vat_period, ef.sii, ef.vat_prorata, ef.vat_prorata_pct,';
  v_de2 text := 'left join public.company_tax_profile tp on tp.company_id = c.id';
  v_a2  text := 'left join public.company_tax_profile tp on tp.company_id = c.id
      cross join lateral public.conta_parametros_efectivos(c.id) ef   -- E5b2: el valor efectivo';
begin
  v_def := pg_get_functiondef(to_regprocedure(v_firma));
  if strpos(v_def, 'E5b2') > 0 then return; end if;
  if strpos(v_def, ' ef.') > 0 or strpos(v_def, ' ef ') > 0 then raise exception 'E5b2: % ya usa «ef»: no se toca.', v_firma; end if;
  v_n := (length(v_def) - length(replace(v_def, v_de1, ''))) / length(v_de1);
  if v_n <> 1 then raise exception 'E5b2: % no es la medida (lista: % veces, y era 1): no se toca.', v_firma, v_n; end if;
  v_n := (length(v_def) - length(replace(v_def, v_de2, ''))) / length(v_de2);
  if v_n <> 1 then raise exception 'E5b2: % no es la medida (join: % veces, y era 1): no se toca.', v_firma, v_n; end if;
  perform public._respaldar_funcion(v_firma, '20261216T1610_e5b2_valores_del_despacho');
  execute replace(replace(v_def, v_de1, v_a1), v_de2, v_a2);
end $$;

-- La casilla «Prorrata I.V.A.» de la recibida (E5c): el % efectivo de la empresa.
select pg_temp.e5b2_cambiar('public.conta_recibida_prorrata(uuid,boolean,text)',
  'select case when tp.vat_prorata then tp.vat_prorata_pct end into v_pct
    from public.company_tax_profile tp where tp.company_id = v_f.company_id;',
  'select case when e.vat_prorata then e.vat_prorata_pct end into v_pct
    from public.conta_parametros_efectivos(v_f.company_id) e;   -- E5b2: el valor efectivo (propio, del despacho o de serie)');
