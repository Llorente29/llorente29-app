-- supabase/migrations/20261217T0200_e5e2_asignacion_pantalla.sql
--
-- E5e · parte 2 · Parámetros › Asignación de cuentas: lo que la pantalla cambia (maqueta E5 pestaña 2 al lado de la
-- captura de ERP10). Va DESPUÉS de la 0100 (#1079): sin ella, para sin tocar nada.
--
--   1. Se encienden «Serie» (asientos automáticos) y «Subcuenta de suplidos», como ERP10. Sembradas con lo de hoy para
--      que nada cambie: la serie 4 («General») y la 555 base 555…01 (la primera que abre hoy un suplido nuevo).
--   2. Lo que tiene su sitio se cambia DESDE AQUÍ, escribiendo en su sitio de siempre (cada dato en un solo sitio):
--        · retención de recibidas → el enlace del tipo de retención (company_account_link, con company_account_link_set,
--          el mismo que lee la recibida y Definiciones › Retenciones);
--        · subcuenta de cierre del 111/115/123 → el modelo en la ficha de la 4751 (company_account.withholding_model,
--          el que leen el pago del modelo y conta_cuenta_asignada);
--        · IVA por % → los enlaces soportado/repercutido de cada tipo de IVA (nueva = poner los dos; borrar = quitarlos).
--   3. conta_serie_asignada(empresa): la serie de los asientos automáticos (lo guardado si es una serie de la empresa;
--      si no, la 4 de siempre). La lee el asiento del 303 (un solo trozo cambiado, reemplazo medido).
--   4. Suplidos: la 555 NUEVA de un suplido se abre en la primera libre desde la base (_conta_suplido_cuenta_nueva).
--      Con la base de siempre sale exactamente la misma que hoy (company_account_add, el mismo camino). Las 555 que ya
--      hay y sus asientos no se tocan.
--
-- cambia: public._conta_asignacion_casillas · prueba: supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql
-- cambia: public.conta_cuenta_asignada · prueba: supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql
-- cambia: public.conta_asignacion_cuentas · prueba: supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql
-- cambia: public.conta_asignacion_guardar · prueba: supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql
-- cambia: public.conta_impuesto_303_contabilizar · prueba: supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql
-- cambia: public._conta_qbo_cuenta_555 · prueba: supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql
--   Todas con la MISMA firma. En las dos de cuerpo medido (303 y 555), si el trozo no está una sola vez, para y no toca nada.
--
-- Vuelta atrás: supabase/vuelta-atras/20261217T0200_e5e2_asignacion_pantalla.down.sql

do $$ begin
  if to_regclass('public.conta_asignacion_cuenta') is null or to_regprocedure('public.conta_cuenta_asignada(uuid,text)') is null then
    raise exception 'E5e2: falta la 0100 (la base de la asignación de cuentas) delante: no se toca nada.';
  end if;
end $$;

-- 0 · Las cuatro de la 0100 que esta reemplaza (misma firma): su texto de antes, guardado para la vuelta atrás.
select public._respaldar_funcion('public._conta_asignacion_casillas()', '20261217T0200_e5e2_asignacion_pantalla');
select public._respaldar_funcion('public.conta_cuenta_asignada(uuid,text)', '20261217T0200_e5e2_asignacion_pantalla');
select public._respaldar_funcion('public.conta_asignacion_cuentas(uuid)', '20261217T0200_e5e2_asignacion_pantalla');
select public._respaldar_funcion('public.conta_asignacion_guardar(uuid,text,text,text)', '20261217T0200_e5e2_asignacion_pantalla');

-- 1 · Las casillas: se encienden la serie y los suplidos; las que viven en otro sitio dicen que se cambian aquí -----------
create or replace function public._conta_asignacion_casillas()
returns table (clave text, seccion text, orden smallint, etiqueta text, columna text, en_sumied boolean, donde text, nota text)
language sql immutable set search_path = public as $$
  select * from (values
    ('ret_rec_profesionales',    'retencion',     1::smallint, 'Profesionales / Agricultores', 'recibidas', true,  'retencion', 'Se guarda en el tipo «Profesionales» (lo mismo que Definiciones › Retenciones).'),
    ('ret_rec_alquiler_local',   'retencion',     2::smallint, 'Alquiler de local (115)',      'recibidas', true,  'retencion', 'Se guarda en el tipo «Alquiler de local» (lo mismo que Definiciones › Retenciones).'),
    ('ret_rec_alquiler_negocio', 'retencion',     3::smallint, 'Alquiler de negocio (123)',    'recibidas', false, 'retencion', 'Aún no está en Sumied.'),
    ('ret_rec_modulos',          'retencion',     4::smallint, 'Módulos',                      'recibidas', true,  'retencion', 'Se guarda en el tipo «Actividades en módulos», si la empresa lo tiene.'),
    ('ret_exp_profesionales',    'retencion',     1::smallint, 'Profesionales / Agricultores', 'expedidas', true,  'tabla',     'Hoy todas las retenciones de tus facturas emitidas van aquí.'),
    ('ret_exp_alquiler_local',   'retencion',     2::smallint, 'Alquiler de local (115)',      'expedidas', false, 'tabla',     'Aún no está en Sumied: hoy va a la de Profesionales.'),
    ('ret_exp_alquiler_negocio', 'retencion',     3::smallint, 'Alquiler de negocio (123)',    'expedidas', false, 'tabla',     'Aún no está en Sumied: hoy va a la de Profesionales.'),
    ('303_acreedor',             'declaraciones', 1::smallint, 'Resultado acreedor',           '303',       true,  'tabla',     'Donde va el 303 a pagar.'),
    ('303_deudor',               'declaraciones', 2::smallint, 'Resultado deudor',             '303',       true,  'tabla',     'Donde va el 303 a compensar o a devolver.'),
    ('123_cierre',               'declaraciones', 3::smallint, 'H.P. retenc. dividendos',      '123',       true,  'modelo',    'Se guarda en la ficha de la 4751: la que dice «123».'),
    ('303_prorrata',             'declaraciones', 4::smallint, 'Prorrata / No deducible',      '303',       false, 'tabla',     'Aún no está en Sumied: el IVA no deducible va a su gasto.'),
    ('111_cierre',               'declaraciones', 5::smallint, 'Subcuenta de cierre',          '111',       true,  'modelo',    'Se guarda en la ficha de la 4751: la que dice «111».'),
    ('115_cierre',               'declaraciones', 6::smallint, 'Subcuenta de cierre',          '115',       true,  'modelo',    'Se guarda en la ficha de la 4751: la que dice «115».'),
    ('auto_serie',               'automaticos',   1::smallint, 'Serie',                        null,        true,  'tabla',     'La serie del asiento del 303 (la liquidación del IVA).'),
    ('auto_pyg',                 'automaticos',   2::smallint, 'Pérdidas y ganancias',         null,        false, 'tabla',     'Aún no está en Sumied: el cierre del ejercicio llega más adelante.'),
    ('auto_cobros_pagos',        'automaticos',   3::smallint, 'Cobros/pagos por defecto',     null,        false, 'tabla',     'Aún no está en Sumied.'),
    ('auto_var_positiva',        'automaticos',   4::smallint, 'Var. positiva existencias',    null,        false, 'tabla',     'Aún no está en Sumied.'),
    ('auto_var_negativa',        'automaticos',   5::smallint, 'Var. negativa existencias',    null,        false, 'tabla',     'Aún no está en Sumied.'),
    ('suplidos',                 'otras',         1::smallint, 'Subcuenta de suplidos',        null,        true,  'tabla',     'Cada suplido nuevo abre su 555 en la primera libre desde aquí. Las que ya hay no cambian.')
  ) c(clave, seccion, orden, etiqueta, columna, en_sumied, donde, nota)
$$;

-- 2 · El tipo de retención de una casilla de recibidas (el mismo que buscaba la 0100, ahora en un solo sitio) ------------
create or replace function public._conta_asignacion_tipo_retencion(p_company uuid, p_clave text)
returns table (tipo uuid, pista text) language sql stable security definer set search_path = public as $$
  select w.id, w.pgc_hint
    from public.withholding_rate w join public.company co on co.id = p_company
   where (w.is_system or w.account_id = co.account_id)
     and case p_clave when 'ret_rec_profesionales' then w.code = 'profesional'
                      when 'ret_rec_alquiler_local' then w.code = 'alquiler'
                      when 'ret_rec_modulos' then w.code like '%modulos%'
                      else false end
   order by w.is_system desc, w.code limit 1
$$;
revoke all on function public._conta_asignacion_tipo_retencion(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_asignacion_tipo_retencion(uuid, text) to service_role;

-- 3 · La base de suplidos de siempre: la primera 555 que abre hoy company_account_add (555 + …01 con los dígitos del plan)
create or replace function public._conta_suplidos_base_de_siempre(p_company uuid)
returns text language sql stable security definer set search_path = public as $$
  select '555' || lpad('1', length(a.code) - 3, '0') from public.company_account a where a.company_id = p_company limit 1
$$;
revoke all on function public._conta_suplidos_base_de_siempre(uuid) from public, anon, authenticated;
grant execute on function public._conta_suplidos_base_de_siempre(uuid) to service_role;

-- 4 · La cuenta efectiva: la de la 0100, con suplidos (una base, no hace falta que exista en el plan) ----------------------
create or replace function public.conta_cuenta_asignada(p_company uuid, p_clave text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text; v_tipo uuid; v_pista text;
begin
  if not exists (select 1 from public._conta_asignacion_casillas() c where c.clave = p_clave) then
    raise exception 'La casilla «%» no es de Asignación de cuentas.', p_clave using errcode = '22023';
  end if;
  -- E5e2 · Suplidos: es la base desde la que se abre la 555 de cada suplido nuevo (como ERP10): vale aunque esa
  -- subcuenta no exista, si es una 555 con los dígitos del plan. Si no hay nada guardado, la de siempre.
  if p_clave = 'suplidos' then
    select a.subcuenta into v from public.conta_asignacion_cuenta a
     where a.company_id = p_company and a.clave = 'suplidos' and a.subcuenta ~ '^555[0-9]+$'
       and length(a.subcuenta) = (select length(c.code) from public.company_account c where c.company_id = p_company limit 1);
    return coalesce(v, public._conta_suplidos_base_de_siempre(p_company));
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
      select t.tipo, t.pista into v_tipo, v_pista from public._conta_asignacion_tipo_retencion(p_company, p_clave) t;
      if v_tipo is null then return null; end if;
      v := case when v_pista ~ '^[0-9]+$' and exists (select 1 from public.company_account c where c.company_id = p_company and c.code = v_pista) then v_pista end;
      return coalesce(
        (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
          where k.company_id = p_company and k.entity = 'withholding_rate' and k.entity_id = v_tipo::text and k.role = 'principal' limit 1),
        v,
        (select min(code) from public.company_account where company_id = p_company and template_code = '4751' and kind = 'template'));
    else
      v := null;  -- Aún no está en Sumied (o la serie, que no es una subcuenta: conta_serie_asignada).
  end case;
  return v;
end $$;

-- 5 · La serie de los asientos automáticos: lo guardado si es una serie de la empresa; si no, la 4 de siempre ------------
create or replace function public.conta_serie_asignada(p_company uuid)
returns smallint language sql stable security definer set search_path = public as $$
  select coalesce(
    (select a.serie from public.conta_asignacion_cuenta a
      where a.company_id = p_company and a.clave = 'auto_serie' and a.serie is not null
        and exists (select 1 from public.conta_serie_asiento s where s.company_id = p_company and s.codigo = a.serie)),
    4::smallint)
$$;
comment on function public.conta_serie_asignada(uuid) is
  'E5e2 · La serie de los asientos automáticos de Parámetros › Asignación de cuentas (lo guardado si la empresa tiene esa serie; si no, la 4 de siempre). La lee el asiento del 303.';
revoke all on function public.conta_serie_asignada(uuid) from public, anon, authenticated;
grant execute on function public.conta_serie_asignada(uuid) to service_role;

-- 6 · La siembra de las dos que se encienden: lo de hoy (solo donde aún no hay nada) --------------------------------------
update public.conta_asignacion_cuenta set serie = 4, updated_by_name = 'E5e2 · lo que usa hoy Sumied'
 where clave = 'auto_serie' and serie is null and subcuenta is null;
update public.conta_asignacion_cuenta a set subcuenta = public._conta_suplidos_base_de_siempre(a.company_id), updated_by_name = 'E5e2 · lo que usa hoy Sumied'
 where a.clave = 'suplidos' and a.subcuenta is null and public._conta_suplidos_base_de_siempre(a.company_id) is not null;

-- 7 · El asiento del 303 lee la serie (cuerpo vigente, un solo trozo cambiado) ---------------------------------------------
do $do$
declare
  v_def text := pg_get_functiondef('public.conta_impuesto_303_contabilizar(uuid)'::regprocedure);
  v_viejo text := $viejo$'series', 4, 'concepto', v_concepto, 'source_type', 'vat_settlement'$viejo$;
  v_nuevo text := $nuevo$'series', public.conta_serie_asignada(r.company_id), 'concepto', v_concepto, 'source_type', 'vat_settlement'$nuevo$;
begin
  if strpos(v_def, 'conta_serie_asignada') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'E5e2: conta_impuesto_303_contabilizar no es la medida (la serie 4 no está una sola vez): no se toca.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;

-- 8 · Suplidos: la 555 nueva, desde la base ------------------------------------------------------------------------------
create or replace function public._conta_suplido_cuenta_nueva(p_company uuid, p_nombre text, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_base text := public.conta_cuenta_asignada(p_company, 'suplidos'); v_d int; v_n bigint; v_code text; v_cuenta uuid; v_plan text; v_id uuid;
begin
  if v_base is null then raise exception 'El plan contable de esta empresa no está activado.' using errcode = '22023'; end if;
  v_d := length(v_base);
  -- La primera 555 libre desde la base (la base incluida).
  v_n := substr(v_base, 4)::bigint;
  loop
    v_code := '555' || lpad(v_n::text, v_d - 3, '0');
    exit when length(v_code) > v_d;
    exit when not exists (select 1 from public.company_account where company_id = p_company and code = v_code);
    v_n := v_n + 1;
  end loop;
  if length(v_code) > v_d then raise exception 'Ya no quedan subcuentas libres en la 555 desde la %.', v_base using errcode = '22023'; end if;
  -- La misma que abriría hoy: por el mismo camino de siempre (company_account_add), sin cambiar nada.
  if v_code = public.company_account_siguiente(p_company, '555', v_d) then
    return public.company_account_add(p_company, '555', p_nombre, null, null, null, p_quien, 'manual');
  end if;
  -- Otra base: la misma alta que hace company_account_add, en el número que toca.
  v_cuenta := public.conta_ia_cuenta(p_company);
  select a.plan into v_plan from public.company_account a where a.company_id = p_company limit 1;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by, created_by_name)
  values (v_cuenta, p_company, v_plan, v_code, '555', trim(p_nombre), null, 'own', 'manual', auth.uid(), p_quien)
  returning id into v_id;
  insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by, done_by_name)
  values (v_cuenta, p_company, 'subcuenta_creada', v_code, format('Subcuenta %s · %s, bajo la 555 (suplidos desde la %s).', v_code, trim(p_nombre), v_base),
          jsonb_build_object('code', v_code, 'name', trim(p_nombre)), 'manual', auth.uid(), p_quien);
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;
revoke all on function public._conta_suplido_cuenta_nueva(uuid, text, text) from public, anon, authenticated;
grant execute on function public._conta_suplido_cuenta_nueva(uuid, text, text) to service_role;

do $do$
declare
  v_def text := pg_get_functiondef('public._conta_qbo_cuenta_555(uuid,text,uuid,boolean,text)'::regprocedure);
  v_viejo text := $viejo$v_r := public.company_account_add(p_company, '555', 'Suplidos ' || v_t, null, null, null, p_quien, 'manual');$viejo$;
  v_nuevo text := $nuevo$v_r := public._conta_suplido_cuenta_nueva(p_company, 'Suplidos ' || v_t, p_quien);  -- E5e2: desde la base de Parámetros$nuevo$;
begin
  if strpos(v_def, '_conta_suplido_cuenta_nueva') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'E5e2: _conta_qbo_cuenta_555 no es la medida (el alta de la 555 no está una sola vez): no se toca.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;

-- 9 · Lo que enseña la pantalla: lo de la 0100, más la serie, las series, los tipos de IVA y si cada línea se cambia -----
create or replace function public.conta_asignacion_cuentas(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid; v_casillas jsonb; v_iva jsonb; v_series jsonb; v_tipos jsonb; v_serie smallint;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_acc)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_serie := public.conta_serie_asignada(p_company);
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', c.clave, 'seccion', c.seccion, 'orden', c.orden, 'etiqueta', c.etiqueta, 'columna', c.columna,
           'en_sumied', c.en_sumied, 'donde', c.donde, 'nota', c.nota,
           'subcuenta', e.cuenta,
           'subcuenta_nombre', (select a.name from public.company_account a where a.company_id = p_company and a.code = e.cuenta limit 1),
           'guardada', g.subcuenta,
           'serie', case when c.clave = 'auto_serie' then v_serie end,
           'serie_nombre', case when c.clave = 'auto_serie' then (select s.descripcion from public.conta_serie_asiento s where s.company_id = p_company and s.codigo = v_serie limit 1) end,
           -- De dónde sale: lo guardado en esta empresa, lo de siempre (regla) o su sitio en Sumied.
           'origen', case when c.donde <> 'tabla' then c.donde
                          when c.clave = 'auto_serie' then case when g.serie is not null and g.serie = v_serie then 'empresa' else 'de_siempre' end
                          when g.subcuenta is not null and g.subcuenta = e.cuenta then 'empresa'
                          when e.cuenta is not null then 'de_siempre' else 'vacia' end,
           -- Retención de recibidas: si la empresa no tiene ese tipo, no hay dónde guardarla.
           'sin_tipo', c.donde = 'retencion' and c.en_sumied and not exists (select 1 from public._conta_asignacion_tipo_retencion(p_company, c.clave)),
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
             'tipos', count(distinct t.id),
             'editable', t.treatment = 'taxed' and t.tax_system = 'iva') f
      from public.company_account_link k
      join public.tax_rate t on t.id::text = k.entity_id
      join public.company_account a on a.id = k.company_account_id
     where k.company_id = p_company and k.entity = 'tax_rate' and k.role in ('soportado', 'repercutido')
     group by t.rate, t.treatment, t.tax_system) x;
  select coalesce(jsonb_agg(jsonb_build_object('codigo', s.codigo, 'nombre', s.descripcion) order by s.codigo), '[]'::jsonb) into v_series
    from public.conta_serie_asiento s where s.company_id = p_company;
  -- Los % de IVA que tiene la empresa (para «Nueva»): los tipos vigentes, sujetos.
  select coalesce(jsonb_agg(distinct t.rate), '[]'::jsonb) into v_tipos
    from public.tax_rate t where (t.is_system or t.account_id = v_acc) and t.tax_system = 'iva' and t.treatment = 'taxed' and t.valid_to is null;
  return jsonb_build_object('casillas', v_casillas, 'iva', v_iva, 'series', v_series, 'tipos_iva', v_tipos);
end $$;

-- 10 · Guardar una casilla, en su sitio de siempre --------------------------------------------------------------------
create or replace function public.conta_asignacion_guardar(p_company uuid, p_clave text, p_subcuenta text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid; v_c record; v_sub text := nullif(btrim(coalesce(p_subcuenta, '')), ''); v_antes text; v_quien text; v_ahora text;
  v_tipo uuid; v_cta uuid; v_mod text; v_otro text; v_d int;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia la asignación de cuentas.' using errcode = '42501';
  end if;
  select * into v_c from public._conta_asignacion_casillas() c where c.clave = p_clave;
  if v_c.clave is null then raise exception 'La casilla «%» no es de Asignación de cuentas.', p_clave using errcode = '22023'; end if;
  if not v_c.en_sumied then raise exception '«%»: aún no está en Sumied.', v_c.etiqueta using errcode = '22023'; end if;
  if p_clave = 'auto_serie' then raise exception 'La serie se elige en su lista.' using errcode = '22023'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  v_antes := public.conta_cuenta_asignada(p_company, p_clave);

  if p_clave = 'suplidos' then
    -- Una base: una 555 con los dígitos del plan; no hace falta que exista (la primera libre desde ahí se abre sola).
    select length(code) into v_d from public.company_account where company_id = p_company limit 1;
    if v_sub is not null and (v_sub !~ '^555[0-9]+$' or length(v_sub) <> v_d) then
      raise exception 'La subcuenta de suplidos es una 555 de % dígitos (por ejemplo %).', v_d, public._conta_suplidos_base_de_siempre(p_company) using errcode = '22023';
    end if;
  elsif v_sub is not null and not exists (select 1 from public.company_account a where a.company_id = p_company and a.code = v_sub) then
    raise exception 'La subcuenta % no está en el plan de la empresa.', v_sub using errcode = '22023';
  end if;

  if v_c.donde = 'retencion' then
    -- En el enlace del tipo de retención (el mismo que lee la recibida). Vacía: se quita y vuelve a la de siempre.
    select t.tipo into v_tipo from public._conta_asignacion_tipo_retencion(p_company, p_clave) t;
    if v_tipo is null then raise exception 'Esta empresa no tiene el tipo de retención de «%».', v_c.etiqueta using errcode = '22023'; end if;
    if v_sub is null then
      delete from public.company_account_link where company_id = p_company and entity = 'withholding_rate' and entity_id = v_tipo::text and role = 'principal';
      insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by, done_by_name)
      values (v_acc, p_company, 'enlace_cambiado', null, format('withholding_rate pasa de %s a la de siempre.', coalesce(v_antes, 'ninguna')),
              jsonb_build_object('code', v_antes), jsonb_build_object('entity', 'withholding_rate', 'entity_id', v_tipo, 'role', 'principal'), 'manual', auth.uid(), v_quien);
    else
      select id into v_cta from public.company_account where company_id = p_company and code = v_sub;
      perform public.company_account_link_set(p_company, 'withholding_rate', v_tipo::text, 'principal', v_cta, v_quien, 'manual');
    end if;
  elsif v_c.donde = 'modelo' then
    -- En la ficha de la 4751: la que dice el modelo. Una sola lo dice; vacía, ninguna (vuelve a la de siempre).
    v_mod := v_c.columna;
    if v_sub is not null and not exists (select 1 from public.company_account where company_id = p_company and code = v_sub and template_code like '4751%') then
      raise exception 'La subcuenta de cierre del % es una 4751.', v_mod using errcode = '22023';
    end if;
    select withholding_model into v_otro from public.company_account where company_id = p_company and code = v_sub and withholding_model is distinct from v_mod;
    update public.company_account set withholding_model = null, updated_at = now()
     where company_id = p_company and template_code like '4751%' and withholding_model = v_mod and code is distinct from v_sub;
    if v_sub is not null then
      update public.company_account set withholding_model = v_mod, updated_at = now() where company_id = p_company and code = v_sub;
    end if;
    insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by, done_by_name)
    values (v_acc, p_company, 'enlace_cambiado', v_sub, format('Subcuenta de cierre del %s: pasa de %s a %s.', v_mod, coalesce(v_antes, 'ninguna'), coalesce(v_sub, 'la de siempre')),
            jsonb_build_object('code', v_antes), jsonb_build_object('code', v_sub, 'modelo', v_mod, 'dejaba', v_otro), 'manual', auth.uid(), v_quien);
  else
    insert into public.conta_asignacion_cuenta (account_id, company_id, clave, subcuenta, updated_by_name)
    values (v_acc, p_company, p_clave, v_sub, v_quien)
    on conflict (company_id, clave) do update set subcuenta = excluded.subcuenta, updated_at = now(), updated_by_name = excluded.updated_by_name;
  end if;

  v_ahora := public.conta_cuenta_asignada(p_company, p_clave);
  return jsonb_build_object('clave', p_clave, 'subcuenta', v_ahora,
    'texto', case when v_sub is null then format('«%s»: vuelve a la de siempre (%s).', v_c.etiqueta, coalesce(v_ahora, 'ninguna'))
                  else format('«%s»: %s%s%s.', v_c.etiqueta, v_sub,
                         case when v_antes is distinct from v_sub and v_antes is not null then ' (antes ' || v_antes || ')' else '' end,
                         case when v_otro is not null then '; deja de ser la del ' || v_otro else '' end) end);
end $$;

-- 11 · La serie ------------------------------------------------------------------------------------------------------
create or replace function public.conta_asignacion_serie_guardar(p_company uuid, p_serie smallint, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_quien text; v_antes smallint; v_ahora smallint; v_nombre text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia la asignación de cuentas.' using errcode = '42501';
  end if;
  if p_serie is not null and not exists (select 1 from public.conta_serie_asiento where company_id = p_company and codigo = p_serie) then
    raise exception 'La serie % no es de esta empresa (Definiciones › Series de asientos).', p_serie using errcode = '22023';
  end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  v_antes := public.conta_serie_asignada(p_company);
  insert into public.conta_asignacion_cuenta (account_id, company_id, clave, serie, updated_by_name)
  values (v_acc, p_company, 'auto_serie', p_serie, v_quien)
  on conflict (company_id, clave) do update set serie = excluded.serie, updated_at = now(), updated_by_name = excluded.updated_by_name;
  v_ahora := public.conta_serie_asignada(p_company);
  select descripcion into v_nombre from public.conta_serie_asiento where company_id = p_company and codigo = v_ahora;
  return jsonb_build_object('serie', v_ahora, 'texto',
    format('Serie de los asientos automáticos: %s%s%s.', v_ahora, coalesce(' «' || v_nombre || '»', ''),
           case when v_antes is distinct from v_ahora then ' (antes ' || v_antes || ')' else '' end));
end $$;
comment on function public.conta_asignacion_serie_guardar(uuid, smallint, text) is
  'E5e2 · Cambia la serie de los asientos automáticos (vacía = la 4 de siempre). Administrador o encargado.';
revoke all on function public.conta_asignacion_serie_guardar(uuid, smallint, text) from public, anon;
grant execute on function public.conta_asignacion_serie_guardar(uuid, smallint, text) to authenticated, service_role;

-- 12 · Subcuentas de IVA por %: nueva o cambiar (los dos enlaces de cada tipo de ese %) y borrar -----------------------
create or replace function public.conta_asignacion_iva_guardar(p_company uuid, p_pct numeric, p_soportado text, p_repercutido text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_quien text; v_s uuid; v_r uuid; v_t record; v_n int := 0;
  v_sop text := nullif(btrim(coalesce(p_soportado, '')), ''); v_rep text := nullif(btrim(coalesce(p_repercutido, '')), '');
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia la asignación de cuentas.' using errcode = '42501';
  end if;
  if v_sop is null or v_rep is null then raise exception 'Pon las dos: la de IVA soportado (472) y la de IVA repercutido (477).' using errcode = '22023'; end if;
  select id into v_s from public.company_account where company_id = p_company and code = v_sop and code like '472%';
  if v_s is null then raise exception 'La % no es una 472 del plan de la empresa.', v_sop using errcode = '22023'; end if;
  select id into v_r from public.company_account where company_id = p_company and code = v_rep and code like '477%';
  if v_r is null then raise exception 'La % no es una 477 del plan de la empresa.', v_rep using errcode = '22023'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  for v_t in select t.id from public.tax_rate t
              where (t.is_system or t.account_id = v_acc) and t.tax_system = 'iva' and t.treatment = 'taxed' and t.valid_to is null and t.rate = p_pct loop
    perform public.company_account_link_set(p_company, 'tax_rate', v_t.id::text, 'soportado', v_s, v_quien, 'manual');
    perform public.company_account_link_set(p_company, 'tax_rate', v_t.id::text, 'repercutido', v_r, v_quien, 'manual');
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'No hay un tipo de IVA del % %%: créalo antes en Definiciones › Tipos de IVA.', p_pct using errcode = '22023'; end if;
  return jsonb_build_object('tipos', v_n, 'texto', format('IVA del %s %%: soportado %s, repercutido %s.', p_pct, v_sop, v_rep));
end $$;
comment on function public.conta_asignacion_iva_guardar(uuid, numeric, text, text, text) is
  'E5e2 · Subcuentas de IVA de un %: pone el enlace soportado (472) y repercutido (477) de cada tipo de IVA vigente de ese %. Administrador o encargado.';
revoke all on function public.conta_asignacion_iva_guardar(uuid, numeric, text, text, text) from public, anon;
grant execute on function public.conta_asignacion_iva_guardar(uuid, numeric, text, text, text) to authenticated, service_role;

create or replace function public.conta_asignacion_iva_borrar(p_company uuid, p_pct numeric, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_acc uuid; v_quien text; v_n int; v_antes text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia la asignación de cuentas.' using errcode = '42501';
  end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), (select display_name from public.user_profiles where user_id = auth.uid() and account_id = v_acc limit 1));
  select string_agg(distinct a.code, ' / ' order by a.code) into v_antes
    from public.company_account_link k join public.tax_rate t on t.id::text = k.entity_id join public.company_account a on a.id = k.company_account_id
   where k.company_id = p_company and k.entity = 'tax_rate' and k.role in ('soportado', 'repercutido') and t.rate = p_pct and t.treatment = 'taxed' and t.tax_system = 'iva';
  delete from public.company_account_link k using public.tax_rate t
   where t.id::text = k.entity_id and k.company_id = p_company and k.entity = 'tax_rate' and k.role in ('soportado', 'repercutido')
     and t.rate = p_pct and t.treatment = 'taxed' and t.tax_system = 'iva';
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'El IVA del % %% no tiene subcuentas que borrar.', p_pct using errcode = 'P0002'; end if;
  insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by, done_by_name)
  values (v_acc, p_company, 'enlace_cambiado', null, format('IVA del %s %%: quitadas sus subcuentas (%s).', p_pct, v_antes),
          jsonb_build_object('code', v_antes), jsonb_build_object('entity', 'tax_rate', 'pct', p_pct), 'manual', auth.uid(), v_quien);
  return jsonb_build_object('quitados', v_n, 'texto', format('Borrada la línea del IVA del %s %% (%s). Hasta que pongas otra, ese %% no tiene 472/477 asignada.', p_pct, v_antes));
end $$;
comment on function public.conta_asignacion_iva_borrar(uuid, numeric, text) is
  'E5e2 · Quita las subcuentas de IVA (enlaces soportado/repercutido) de los tipos de IVA de un %. Administrador o encargado.';
revoke all on function public.conta_asignacion_iva_borrar(uuid, numeric, text) from public, anon;
grant execute on function public.conta_asignacion_iva_borrar(uuid, numeric, text) to authenticated, service_role;
