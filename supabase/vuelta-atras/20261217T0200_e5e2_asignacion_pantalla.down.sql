-- supabase/vuelta-atras/20261217T0200_e5e2_asignacion_pantalla.down.sql
--
-- Vuelta atrás de la 0200 (E5e parte 2): el 303 vuelve a la serie 4 y el alta de la 555 a company_account_add (el mismo
-- trozo, al revés; quedan con el cuerpo de la 0100); las cuatro funciones de la 0100 vuelven a su texto de la 0100
-- (copiado tal cual) y fuera las nuevas. La serie y la base de suplidos guardadas se vacían (la tabla vuelve a como la
-- dejó la 0100). Lo cambiado desde la pantalla en su sitio de siempre (el enlace de un tipo de retención o de IVA, el
-- modelo de una 4751) se queda: es el mismo dato que se cambia en Definiciones. No toca ningún asiento ni ninguna factura.

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_impuesto_303_contabilizar(uuid)'::regprocedure);
  v_viejo text := $viejo$'series', 4, 'concepto', v_concepto, 'source_type', 'vat_settlement'$viejo$;
  v_nuevo text := $nuevo$'series', public.conta_serie_asignada(r.company_id), 'concepto', v_concepto, 'source_type', 'vat_settlement'$nuevo$;
begin
  if strpos(v_def, 'conta_serie_asignada') = 0 then return; end if;   -- ya devuelta
  if (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo) <> 1 then
    raise exception 'E5e2 vuelta atrás: conta_impuesto_303_contabilizar no es la de la E5e2: no se toca.';
  end if;
  execute replace(v_def, v_nuevo, v_viejo);
end $do$;

do $do$
declare
  v_def text := pg_get_functiondef('public._conta_qbo_cuenta_555(uuid,text,uuid,boolean,text)'::regprocedure);
  v_viejo text := $viejo$v_r := public.company_account_add(p_company, '555', 'Suplidos ' || v_t, null, null, null, p_quien, 'manual');$viejo$;
  v_nuevo text := $nuevo$v_r := public._conta_suplido_cuenta_nueva(p_company, 'Suplidos ' || v_t, p_quien);  -- E5e2: desde la base de Parámetros$nuevo$;
begin
  if strpos(v_def, '_conta_suplido_cuenta_nueva') = 0 then return; end if;   -- ya devuelta
  if (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo) <> 1 then
    raise exception 'E5e2 vuelta atrás: _conta_qbo_cuenta_555 no es la de la E5e2: no se toca.';
  end if;
  execute replace(v_def, v_nuevo, v_viejo);
end $do$;

update public.conta_asignacion_cuenta set serie = null where clave = 'auto_serie';
update public.conta_asignacion_cuenta set subcuenta = null where clave = 'suplidos';

-- Las de la 0100, tal cual.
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

drop function if exists public._conta_suplido_cuenta_nueva(uuid, text, text);
drop function if exists public.conta_asignacion_iva_borrar(uuid, numeric, text);
drop function if exists public.conta_asignacion_iva_guardar(uuid, numeric, text, text, text);
drop function if exists public.conta_asignacion_serie_guardar(uuid, smallint, text);
drop function if exists public.conta_serie_asignada(uuid);
drop function if exists public._conta_suplidos_base_de_siempre(uuid);
drop function if exists public._conta_asignacion_tipo_retencion(uuid, text);
