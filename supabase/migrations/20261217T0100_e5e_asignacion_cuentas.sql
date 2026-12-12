-- supabase/migrations/20261217T0100_e5e_asignacion_cuentas.sql
--
-- E5e · Definiciones › Parámetros › Asignación de cuentas, como ERP10 (maqueta E5 pestaña 2; captura de ERP10 de Julio
-- del 07/12; plan claude/plan_e5_parametros_series_07-12.md). Que NADA cambie para nadie: los asientos de hoy salen con
-- las mismas cuentas (lo demuestra la prueba de staging, empresa a empresa).
--
--   1. conta_asignacion_cuenta: lo que ERP10 guarda en esa pestaña y Sumied no guardaba en ningún sitio, una fila por
--      empresa y casilla. Sembrada para TODAS las empresas con lo que usa hoy Sumied: 303 acreedor (su 4750), 303
--      deudor (su 4700), retención de expedidas (su primera 473). Lo que Sumied aún no hace (las otras tres retenciones
--      de expedidas, 303 prorrata, asientos automáticos, variación de existencias, suplidos) va sin valor y la
--      pantalla lo enseña apagado («Aún no está en Sumied»).
--   2. Lo que YA tiene su sitio en Sumied NO se copia (cada dato en un solo sitio, regla 2 de Julio del 07/12):
--        · retención de recibidas por tipo → el enlace del tipo de retención con su subcuenta (Definiciones ›
--          Retenciones › «Cambiar cuentas»), el mismo que lee la recibida;
--        · subcuenta de cierre del 111, del 115 y del 123 → el modelo de la subcuenta de la 4751 (la que lo dice en su
--          ficha; si ninguna lo dice y solo hay una, ésa), el mismo que lee el pago del modelo;
--        · subcuentas de IVA por % → el enlace de cada tipo de IVA con su 472 y su 477.
--   3. conta_cuenta_asignada(empresa, casilla): la cuenta EFECTIVA. El ÚNICO sitio que la da: primero lo guardado en la
--      tabla (si la subcuenta está en el plan de la empresa); si no, la regla de siempre, escrita aquí una vez. Cuando
--      lleguen los valores del despacho (E5b2), una fila con despacho_hereda tomará aquí el del despacho, sin que cambie
--      nadie que la lee.
--   4. Leen de ella, con su cuerpo vigente y un solo trozo cambiado (reemplazo medido, como la S01p·21):
--        · conta_impuesto_303_contabilizar: la 4700 y la 4750 de la liquidación;
--        · conta_impuesto_casar_cargo: la 4750/4700 del pago del 303 y la 4751 del pago del 111, 115 y 123;
--        · conta_venta_emitir: la 473 de la retención de una factura emitida (si no hay, la crea como hoy).
--   5. conta_asignacion_cuentas(empresa): lo que enseña la pantalla (todas las casillas con su valor efectivo y de dónde
--      sale, y el IVA por %). conta_asignacion_guardar: cambiar una casilla de la tabla.
--
-- cambia: public.conta_impuesto_303_contabilizar · prueba: supabase/staging/sql/20261217_e5e_asignacion_cuentas_prueba.sql
-- cambia: public.conta_impuesto_casar_cargo · prueba: supabase/staging/sql/20261217_e5e_asignacion_cuentas_prueba.sql
-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261217_e5e_asignacion_cuentas_prueba.sql
--   Las tres con la MISMA firma; si el trozo no está una sola vez en el cuerpo vigente, la tanda para y no toca nada.
--
-- Vuelta atrás: supabase/vuelta-atras/20261217T0100_e5e_asignacion_cuentas.down.sql

-- 1 · Las casillas de la pestaña, como ERP10 ----------------------------------------------------------------------------
-- donde: 'tabla' (se guarda en conta_asignacion_cuenta), 'retencion' (el enlace del tipo de retención), 'modelo' (el
-- modelo de la subcuenta de la 4751). en_sumied: false = Sumied aún no la usa (apagada en la pantalla).
create or replace function public._conta_asignacion_casillas()
returns table (clave text, seccion text, orden smallint, etiqueta text, columna text, en_sumied boolean, donde text, nota text)
language sql immutable set search_path = public as $$
  select * from (values
    ('ret_rec_profesionales',    'retencion',     1::smallint, 'Profesionales / Agricultores', 'recibidas', true,  'retencion', 'La del tipo «Profesionales» (Definiciones › Retenciones).'),
    ('ret_rec_alquiler_local',   'retencion',     2::smallint, 'Alquiler de local (115)',      'recibidas', true,  'retencion', 'La del tipo «Alquiler de local» (Definiciones › Retenciones).'),
    ('ret_rec_alquiler_negocio', 'retencion',     3::smallint, 'Alquiler de negocio (123)',    'recibidas', false, 'retencion', 'Aún no está en Sumied.'),
    ('ret_rec_modulos',          'retencion',     4::smallint, 'Módulos',                      'recibidas', true,  'retencion', 'La del tipo «Actividades en módulos», si la empresa lo tiene.'),
    ('ret_exp_profesionales',    'retencion',     1::smallint, 'Profesionales / Agricultores', 'expedidas', true,  'tabla',     'Hoy todas las retenciones de tus facturas emitidas van aquí.'),
    ('ret_exp_alquiler_local',   'retencion',     2::smallint, 'Alquiler de local (115)',      'expedidas', false, 'tabla',     'Aún no está en Sumied: hoy va a la de Profesionales.'),
    ('ret_exp_alquiler_negocio', 'retencion',     3::smallint, 'Alquiler de negocio (123)',    'expedidas', false, 'tabla',     'Aún no está en Sumied: hoy va a la de Profesionales.'),
    ('303_acreedor',             'declaraciones', 1::smallint, 'Resultado acreedor',           '303',       true,  'tabla',     'Donde va el 303 a pagar.'),
    ('303_deudor',               'declaraciones', 2::smallint, 'Resultado deudor',             '303',       true,  'tabla',     'Donde va el 303 a compensar o a devolver.'),
    ('123_cierre',               'declaraciones', 3::smallint, 'H.P. retenc. dividendos',      '123',       true,  'modelo',    'La 4751 que dice «123» en su ficha.'),
    ('303_prorrata',             'declaraciones', 4::smallint, 'Prorrata / No deducible',      '303',       false, 'tabla',     'Aún no está en Sumied: el IVA no deducible va a su gasto.'),
    ('111_cierre',               'declaraciones', 5::smallint, 'Subcuenta de cierre',          '111',       true,  'modelo',    'La 4751 que dice «111» en su ficha.'),
    ('115_cierre',               'declaraciones', 6::smallint, 'Subcuenta de cierre',          '115',       true,  'modelo',    'La 4751 que dice «115» en su ficha.'),
    ('auto_serie',               'automaticos',   1::smallint, 'Serie',                        null,        false, 'tabla',     'Aún no está en Sumied.'),
    ('auto_pyg',                 'automaticos',   2::smallint, 'Pérdidas y ganancias',         null,        false, 'tabla',     'Aún no está en Sumied: el cierre del ejercicio llega más adelante.'),
    ('auto_cobros_pagos',        'automaticos',   3::smallint, 'Cobros/pagos por defecto',     null,        false, 'tabla',     'Aún no está en Sumied.'),
    ('auto_var_positiva',        'automaticos',   4::smallint, 'Var. positiva existencias',    null,        false, 'tabla',     'Aún no está en Sumied.'),
    ('auto_var_negativa',        'automaticos',   5::smallint, 'Var. negativa existencias',    null,        false, 'tabla',     'Aún no está en Sumied.'),
    ('suplidos',                 'otras',         1::smallint, 'Subcuenta de suplidos',        null,        false, 'tabla',     'Aún no la lee Sumied: hoy cada suplido abre su 555 por cliente.')
  ) c(clave, seccion, orden, etiqueta, columna, en_sumied, donde, nota)
$$;
revoke all on function public._conta_asignacion_casillas() from public, anon;
grant execute on function public._conta_asignacion_casillas() to authenticated, service_role;

-- 2 · La tabla (solo las casillas que no tienen otro sitio) ------------------------------------------------------------
create table if not exists public.conta_asignacion_cuenta (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.accounts(id) on delete cascade,
  company_id      uuid not null references public.company(id) on delete cascade,
  clave           text not null check (clave in ('ret_exp_profesionales', 'ret_exp_alquiler_local', 'ret_exp_alquiler_negocio',
                    '303_acreedor', '303_deudor', '303_prorrata', 'auto_serie', 'auto_pyg', 'auto_cobros_pagos',
                    'auto_var_positiva', 'auto_var_negativa', 'suplidos')),
  subcuenta       text check (subcuenta is null or subcuenta ~ '^[0-9]{3,12}$'),
  serie           smallint check (serie is null or serie between 1 and 99),
  despacho_hereda boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by_name text,
  constraint conta_asignacion_cuenta_una unique (company_id, clave),
  constraint conta_asignacion_cuenta_serie_solo_auto check (serie is null or clave = 'auto_serie')
);
comment on table public.conta_asignacion_cuenta is
  'E5e · Parámetros › Asignación de cuentas, como ERP10: una fila por empresa y casilla de las que no tienen otro sitio en Sumied. La cuenta que vale la da conta_cuenta_asignada (lo de aquí si está en el plan; si no, la de siempre). despacho_hereda: tomará el valor del despacho (E5b2); hoy false.';
drop trigger if exists trg_conta_asignacion_cuenta_misma_cuenta on public.conta_asignacion_cuenta;
create trigger trg_conta_asignacion_cuenta_misma_cuenta before insert or update on public.conta_asignacion_cuenta
  for each row execute function public.conta_misma_cuenta();
alter table public.conta_asignacion_cuenta enable row level security;
revoke all on public.conta_asignacion_cuenta from public, anon, authenticated;
grant all on public.conta_asignacion_cuenta to service_role;
grant select on public.conta_asignacion_cuenta to authenticated;
drop policy if exists conta_asignacion_cuenta_select on public.conta_asignacion_cuenta;
create policy conta_asignacion_cuenta_select on public.conta_asignacion_cuenta for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

-- 3 · La cuenta efectiva: el ÚNICO sitio ---------------------------------------------------------------------------------
create or replace function public.conta_cuenta_asignada(p_company uuid, p_clave text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text; v_tipo uuid;
begin
  if not exists (select 1 from public._conta_asignacion_casillas() c where c.clave = p_clave) then
    raise exception 'La casilla «%» no es de Asignación de cuentas.', p_clave using errcode = '22023';
  end if;
  -- 1. Lo guardado en Parámetros, si esa subcuenta está en el plan de la empresa.
  select a.subcuenta into v from public.conta_asignacion_cuenta a
   where a.company_id = p_company and a.clave = p_clave and a.subcuenta is not null
     and exists (select 1 from public.company_account c where c.company_id = p_company and c.code = a.subcuenta);
  if v is not null then return v; end if;
  -- 2. Si no, lo de siempre (lo que hacía cada función antes de la E5e, tal cual).
  case
    when p_clave = '303_acreedor' then
      select min(code) into v from public.company_account where company_id = p_company and template_code = '4750';
    when p_clave = '303_deudor' then
      select min(code) into v from public.company_account where company_id = p_company and template_code = '4700';
    when p_clave = 'ret_exp_profesionales' then
      select code into v from public.company_account where company_id = p_company and coalesce(template_code, code) like '473%' order by code limit 1;
    when p_clave in ('111_cierre', '115_cierre', '123_cierre') then
      -- S01d: la subcuenta de la 4751 que dice ese modelo; si ninguna lo dice y solo hay una propia, ésa.
      select min(code) into v from public.company_account where company_id = p_company and template_code like '4751%' and withholding_model = left(p_clave, 3)
       having count(*) = 1;
      if v is null then
        select min(code) into v from public.company_account where company_id = p_company and template_code like '4751%' and kind <> 'template'
         having count(*) = 1;
      end if;
    when p_clave in ('ret_rec_profesionales', 'ret_rec_alquiler_local', 'ret_rec_modulos') then
      -- A26: el enlace del tipo de retención; si no, su «Cuenta» (pgc_hint) si está en el plan; si no, la primera 4751.
      select w.id, case when w.pgc_hint ~ '^[0-9]+$' and exists (select 1 from public.company_account c where c.company_id = p_company and c.code = w.pgc_hint) then w.pgc_hint end
        into v_tipo, v
        from public.withholding_rate w join public.company co on co.id = p_company
       where (w.is_system or w.account_id = co.account_id)
         and case p_clave when 'ret_rec_profesionales' then w.code = 'profesional'
                          when 'ret_rec_alquiler_local' then w.code = 'alquiler'
                          else w.code like '%modulos%' end
       order by w.is_system desc, w.code limit 1;
      if v_tipo is null then return null; end if;
      return coalesce(
        (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
          where k.company_id = p_company and k.entity = 'withholding_rate' and k.entity_id = v_tipo::text and k.role = 'principal' limit 1),
        v,
        (select min(code) from public.company_account where company_id = p_company and template_code = '4751' and kind = 'template'));
    else
      v := null;  -- Aún no está en Sumied: sin regla de siempre.
  end case;
  return v;
end $$;
comment on function public.conta_cuenta_asignada(uuid, text) is
  'E5e · La cuenta que vale para una casilla de Parámetros › Asignación de cuentas: lo guardado (si está en el plan) o la de siempre. El único sitio que la da; la leen el 303, el pago de los modelos y la factura emitida.';
revoke all on function public.conta_cuenta_asignada(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_cuenta_asignada(uuid, text) to service_role;

-- 4 · La siembra: lo que usa hoy Sumied, para todas las empresas -------------------------------------------------------
insert into public.conta_asignacion_cuenta (account_id, company_id, clave, subcuenta, updated_by_name)
select c.account_id, c.id, k.clave,
       case when k.clave in ('303_acreedor', '303_deudor', 'ret_exp_profesionales') then public.conta_cuenta_asignada(c.id, k.clave) end,
       'E5e · lo que usa hoy Sumied'
  from public.company c
 cross join (select x.clave from public._conta_asignacion_casillas() x where x.donde = 'tabla') k
on conflict (company_id, clave) do nothing;

-- 5 · Leen de ella (cuerpo vigente, un solo trozo cambiado) --------------------------------------------------------------
do $do$
declare
  v_def text := pg_get_functiondef('public.conta_impuesto_303_contabilizar(uuid)'::regprocedure);
  v_viejo text := $viejo$  select min(code) into v_4700 from public.company_account where company_id = r.company_id and template_code = '4700';
  select min(code) into v_4750 from public.company_account where company_id = r.company_id and template_code = '4750';
$viejo$;
  v_nuevo text := $nuevo$  -- E5e: las de Parámetros › Asignación de cuentas (sembradas con la 4700 y la 4750 de siempre).
  v_4700 := public.conta_cuenta_asignada(r.company_id, '303_deudor');
  v_4750 := public.conta_cuenta_asignada(r.company_id, '303_acreedor');
$nuevo$;
begin
  if strpos(v_def, 'conta_cuenta_asignada') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'E5e: conta_impuesto_303_contabilizar no es la medida (la 4700/4750 no está una sola vez): no se toca.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_impuesto_casar_cargo(uuid,uuid)'::regprocedure);
  v_viejo1 text := $viejo$    select min(code) into v_cta from public.company_account where company_id = r.company_id and template_code like '4751%' and withholding_model = r.form_code
     having count(*) = 1;
    if v_cta is null then
      select min(code) into v_cta from public.company_account where company_id = r.company_id and template_code like '4751%' and kind <> 'template'
       having count(*) = 1;
    end if;
$viejo$;
  v_nuevo1 text := $nuevo$    -- E5e: la subcuenta de cierre de Parámetros › Asignación de cuentas (la 4751 de su modelo, como antes).
    v_cta := public.conta_cuenta_asignada(r.company_id, r.form_code || '_cierre');
$nuevo$;
  v_viejo2 text := $viejo$    select min(code) into v_cta from public.company_account where company_id = r.company_id
       and template_code = case when r.result_kind = 'to_pay' then '4750' else '4700' end;
$viejo$;
  v_nuevo2 text := $nuevo$    -- E5e: el resultado acreedor/deudor del 303 de Parámetros › Asignación de cuentas.
    v_cta := public.conta_cuenta_asignada(r.company_id, case when r.result_kind = 'to_pay' then '303_acreedor' else '303_deudor' end);
$nuevo$;
begin
  if strpos(v_def, 'conta_cuenta_asignada') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo1, ''))) / length(v_viejo1) <> 1
     or (length(v_def) - length(replace(v_def, v_viejo2, ''))) / length(v_viejo2) <> 1 then
    raise exception 'E5e: conta_impuesto_casar_cargo no es la medida (la 4751 del modelo o la 4750/4700 no están una sola vez): no se toca.';
  end if;
  execute replace(replace(v_def, v_viejo1, v_nuevo1), v_viejo2, v_nuevo2);
end $do$;

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure);
  v_viejo text := $viejo$    select code into v_cta473 from public.company_account where company_id = v_f.company_id and coalesce(template_code, code) like '473%' order by code limit 1;
$viejo$;
  v_nuevo text := $nuevo$    -- E5e: la retención de expedidas de Parámetros › Asignación de cuentas (la primera 473, como antes).
    v_cta473 := public.conta_cuenta_asignada(v_f.company_id, 'ret_exp_profesionales');
$nuevo$;
begin
  if strpos(v_def, 'conta_cuenta_asignada') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'E5e: conta_venta_emitir no es la medida (la 473 no está una sola vez): no se toca.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;

-- 6 · Lo que enseña la pantalla ------------------------------------------------------------------------------------------
create or replace function public.conta_asignacion_cuentas(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid; v_casillas jsonb; v_iva jsonb;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_acc)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', c.clave, 'seccion', c.seccion, 'orden', c.orden, 'etiqueta', c.etiqueta, 'columna', c.columna,
           'en_sumied', c.en_sumied, 'donde', c.donde, 'nota', c.nota,
           'subcuenta', e.cuenta,
           'subcuenta_nombre', (select a.name from public.company_account a where a.company_id = p_company and a.code = e.cuenta limit 1),
           'guardada', g.subcuenta, 'serie', g.serie,
           -- De dónde sale: lo guardado en esta empresa, lo de siempre (regla) o su sitio en Sumied.
           'origen', case when c.donde <> 'tabla' then c.donde
                          when g.subcuenta is not null and g.subcuenta = e.cuenta then 'empresa'
                          when e.cuenta is not null then 'de_siempre' else 'vacia' end,
           'despacho_hereda', coalesce(g.despacho_hereda, false),
           'updated_at', g.updated_at, 'updated_by_name', g.updated_by_name)
         order by c.seccion, c.columna nulls first, c.orden), '[]'::jsonb)
    into v_casillas
    from public._conta_asignacion_casillas() c
    left join public.conta_asignacion_cuenta g on g.company_id = p_company and g.clave = c.clave
    cross join lateral (select case when c.en_sumied or c.donde = 'tabla' then public.conta_cuenta_asignada(p_company, c.clave) end cuenta) e;
  -- IVA por %: el enlace de cada tipo de IVA de la empresa con su 472 (soportado) y su 477 (repercutido), por % y trato.
  select coalesce(jsonb_agg(f order by (f->>'pct')::numeric desc, f->>'trato'), '[]'::jsonb) into v_iva from (
    select jsonb_build_object('pct', t.rate, 'trato', t.treatment,
             'soportado', min(a.code) filter (where k.role = 'soportado'),
             'soportado_nombre', min(a.name) filter (where k.role = 'soportado'),
             'repercutido', min(a.code) filter (where k.role = 'repercutido'),
             'repercutido_nombre', min(a.name) filter (where k.role = 'repercutido'),
             'tipos', count(distinct t.id)) f
      from public.company_account_link k
      join public.tax_rate t on t.id::text = k.entity_id
      join public.company_account a on a.id = k.company_account_id
     where k.company_id = p_company and k.entity = 'tax_rate' and k.role in ('soportado', 'repercutido')
     group by t.rate, t.treatment) x;
  return jsonb_build_object('casillas', v_casillas, 'iva', v_iva);
end $$;
comment on function public.conta_asignacion_cuentas(uuid) is
  'E5e · Parámetros › Asignación de cuentas de una empresa: cada casilla con la cuenta que vale (conta_cuenta_asignada) y de dónde sale, y el IVA por %.';
revoke all on function public.conta_asignacion_cuentas(uuid) from public, anon;
grant execute on function public.conta_asignacion_cuentas(uuid) to authenticated, service_role;

-- 7 · Guardar una casilla de la tabla ------------------------------------------------------------------------------------
create or replace function public.conta_asignacion_guardar(p_company uuid, p_clave text, p_subcuenta text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_c record; v_sub text := nullif(btrim(coalesce(p_subcuenta, '')), ''); v_antes text; v_quien text; v_ahora text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia la asignación de cuentas.' using errcode = '42501';
  end if;
  select * into v_c from public._conta_asignacion_casillas() c where c.clave = p_clave;
  if v_c.clave is null then raise exception 'La casilla «%» no es de Asignación de cuentas.', p_clave using errcode = '22023'; end if;
  if not v_c.en_sumied then raise exception '«%»: aún no está en Sumied.', v_c.etiqueta using errcode = '22023'; end if;
  if v_c.donde = 'retencion' then
    raise exception '«%» se cambia en su tipo de retención (Definiciones › Retenciones › «Cambiar cuentas»).', v_c.etiqueta using errcode = '22023';
  end if;
  if v_c.donde = 'modelo' then
    raise exception 'La subcuenta del % se dice en la ficha de su 4751 (su modelo).', v_c.columna using errcode = '22023';
  end if;
  if v_sub is not null and not exists (select 1 from public.company_account a where a.company_id = p_company and a.code = v_sub) then
    raise exception 'La subcuenta % no está en el plan de la empresa.', v_sub using errcode = '22023';
  end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  select subcuenta into v_antes from public.conta_asignacion_cuenta where company_id = p_company and clave = p_clave;
  insert into public.conta_asignacion_cuenta (account_id, company_id, clave, subcuenta, updated_by_name)
  values (v_acc, p_company, p_clave, v_sub, v_quien)
  on conflict (company_id, clave) do update set subcuenta = excluded.subcuenta, updated_at = now(), updated_by_name = excluded.updated_by_name;
  v_ahora := public.conta_cuenta_asignada(p_company, p_clave);
  return jsonb_build_object('clave', p_clave, 'subcuenta', v_ahora,
    'texto', case when v_sub is null then format('«%s»: vuelve a la de siempre (%s).', v_c.etiqueta, coalesce(v_ahora, 'ninguna'))
                  else format('«%s»: %s%s.', v_c.etiqueta, v_sub, case when v_antes is distinct from v_sub and v_antes is not null then ' (antes ' || v_antes || ')' else '' end) end);
end $$;
comment on function public.conta_asignacion_guardar(uuid, text, text, text) is
  'E5e · Cambia una casilla de Parámetros › Asignación de cuentas guardada en la tabla (vacía = la de siempre). Administrador o encargado.';
revoke all on function public.conta_asignacion_guardar(uuid, text, text, text) from public, anon;
grant execute on function public.conta_asignacion_guardar(uuid, text, text, text) to authenticated, service_role;
