-- supabase/staging/sql/20261217_e5e2_asignacion_pantalla_prueba.sql
--
-- SOLO STAGING. Prueba de la E5e parte 2 (20261217T0200_e5e2_asignacion_pantalla), que el ensayo pone delante en la
-- misma sesión, detrás de la 0100. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo y lo que
-- cambia: public._conta_asignacion_casillas, public._conta_asignacion_tipo_retencion, public._conta_suplidos_base_de_siempre,
-- public.conta_cuenta_asignada, public.conta_serie_asignada, public.conta_asignacion_cuentas, public.conta_asignacion_guardar,
-- public.conta_asignacion_serie_guardar, public.conta_asignacion_iva_guardar, public.conta_asignacion_iva_borrar,
-- public._conta_suplido_cuenta_nueva, public.conta_impuesto_303_contabilizar y public._conta_qbo_cuenta_555.
--
-- Lo que demuestra: que NADA cambia hasta que alguien toca la pantalla, y que lo que toca va a su sitio de siempre.
--   1. Las dos de cuerpo medido: con los trozos vueltos atrás, el md5 medido en producción el 09/12 (el 303 con el de
--      la 0100 también vuelto atrás).
--   2. La siembra: la serie 4 en todas; la base de suplidos, la primera 555 que abre hoy company_account_add.
--   3. Empresa a empresa: cada casilla de la 0100 da la cuenta de antes (la consulta de antes, escrita aquí tal cual,
--      también la de las retenciones de recibidas); la serie, la 4; la 555 nueva, la misma que company_account_add.
--   4. Suplidos en una empresa inventada: con la base de siempre, la misma 555; con otra base, la primera libre desde
--      ella; las 555 que había, sin tocar.
--   5. Como la persona: retención de recibidas (en el enlace del tipo, y vaciarla vuelve), la 4751 del 111 (en su ficha;
--      una sola la dice), la serie (de la empresa sí, otra no), suplidos (555 sí, otra no), IVA por % (nueva, cambiar,
--      borrar) y el empleado, no.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E5e2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_serie_asignada(uuid)') is null then raise exception 'PRUEBA E5e2 · 0: falta la 0200 delante.'; end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Solo cambian los trozos medidos -----------------------------------------------------------------------------------
do $$
declare v_src text;
begin
  select prosrc into v_src from pg_proc where oid = 'public.conta_impuesto_303_contabilizar(uuid)'::regprocedure;
  v_src := replace(v_src, $n$'series', public.conta_serie_asignada(r.company_id), 'concepto', v_concepto, 'source_type', 'vat_settlement'$n$,
                          $v$'series', 4, 'concepto', v_concepto, 'source_type', 'vat_settlement'$v$);
  v_src := replace(v_src, $n$  -- E5e: las de Parámetros › Asignación de cuentas (sembradas con la 4700 y la 4750 de siempre).
  v_4700 := public.conta_cuenta_asignada(r.company_id, '303_deudor');
  v_4750 := public.conta_cuenta_asignada(r.company_id, '303_acreedor');
$n$, $v$  select min(code) into v_4700 from public.company_account where company_id = r.company_id and template_code = '4700';
  select min(code) into v_4750 from public.company_account where company_id = r.company_id and template_code = '4750';
$v$);
  if md5(v_src) <> 'e87ab1b179d6daf46f0e0a8737282e77' then
    raise exception 'PRUEBA E5e2 · 1: el 303, con los trozos vueltos atrás, no es el de producción (%).', md5(v_src);
  end if;
  select prosrc into v_src from pg_proc where oid = 'public._conta_qbo_cuenta_555(uuid,text,uuid,boolean,text)'::regprocedure;
  v_src := replace(v_src, $n$v_r := public._conta_suplido_cuenta_nueva(p_company, 'Suplidos ' || v_t, p_quien);  -- E5e2: desde la base de Parámetros$n$,
                          $v$v_r := public.company_account_add(p_company, '555', 'Suplidos ' || v_t, null, null, null, p_quien, 'manual');$v$);
  if md5(v_src) <> 'c55ada676aaf8bf1d2d04589a03823b0' then
    raise exception 'PRUEBA E5e2 · 1: _conta_qbo_cuenta_555, con el trozo vuelto atrás, no es la de producción (%).', md5(v_src);
  end if;
  raise notice '1 OK: el 303 y el alta de la 555, con el trozo vuelto atrás, son los de producción.';
end $$;

-- La consulta de ANTES, tal cual, empresa a empresa (para el 3).
create temporary table e5e2_antes on commit drop as
select c.id company_id,
  (select min(code) from public.company_account where company_id = c.id and template_code = '4750') a303_acreedor,
  (select min(code) from public.company_account where company_id = c.id and template_code = '4700') a303_deudor,
  (select code from public.company_account where company_id = c.id and coalesce(template_code, code) like '473%' order by code limit 1) a473,
  coalesce((select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and withholding_model = '111' having count(*) = 1),
           (select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and kind <> 'template' having count(*) = 1)) m111,
  coalesce((select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and withholding_model = '115' having count(*) = 1),
           (select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and kind <> 'template' having count(*) = 1)) m115,
  coalesce((select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and withholding_model = '123' having count(*) = 1),
           (select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and kind <> 'template' having count(*) = 1)) m123,
  -- A26 (recibidas): el enlace del tipo; si no, su pgc_hint en el plan; si no, la 4751 de plantilla.
  (select coalesce(
     (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
       where k.company_id = c.id and k.entity = 'withholding_rate' and k.entity_id = w.id::text and k.role = 'principal' limit 1),
     case when w.pgc_hint ~ '^[0-9]+$' and exists (select 1 from public.company_account x where x.company_id = c.id and x.code = w.pgc_hint) then w.pgc_hint end,
     (select min(code) from public.company_account where company_id = c.id and template_code = '4751' and kind = 'template'))
     from public.withholding_rate w where (w.is_system or w.account_id = c.account_id) and w.code = 'profesional' order by w.is_system desc, w.code limit 1) rprof,
  (select coalesce(
     (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
       where k.company_id = c.id and k.entity = 'withholding_rate' and k.entity_id = w.id::text and k.role = 'principal' limit 1),
     case when w.pgc_hint ~ '^[0-9]+$' and exists (select 1 from public.company_account x where x.company_id = c.id and x.code = w.pgc_hint) then w.pgc_hint end,
     (select min(code) from public.company_account where company_id = c.id and template_code = '4751' and kind = 'template'))
     from public.withholding_rate w where (w.is_system or w.account_id = c.account_id) and w.code = 'alquiler' order by w.is_system desc, w.code limit 1) ralq,
  -- La 555 que abriría hoy un suplido nuevo.
  (select public.company_account_siguiente(c.id, '555', length(a.code)) from public.company_account a where a.company_id = c.id limit 1) s555
  from public.company c;

-- 2 · La siembra -----------------------------------------------------------------------------------------------------
do $$
declare n bigint;
begin
  select count(*) into n from public.conta_asignacion_cuenta where clave = 'auto_serie' and serie is distinct from 4;
  if n > 0 then raise exception 'PRUEBA E5e2 · 2: % empresas sin la serie 4 sembrada.', n; end if;
  select count(*) into n from public.company c where public.conta_serie_asignada(c.id) <> 4;
  if n > 0 then raise exception 'PRUEBA E5e2 · 2: % empresas con otra serie que la 4.', n; end if;
  select count(*) into n from public.conta_asignacion_cuenta a where a.clave = 'suplidos'
     and a.subcuenta is distinct from public._conta_suplidos_base_de_siempre(a.company_id);
  if n > 0 then raise exception 'PRUEBA E5e2 · 2: % empresas con una base de suplidos que no es la de siempre.', n; end if;
  raise notice '2 OK: la serie 4 y la base de suplidos de siempre en las % empresas.', (select count(*) from public.company);
end $$;

-- 3 · Empresa a empresa, lo mismo que antes ----------------------------------------------------------------------------
do $$
declare n bigint; x record; v_n bigint; v_c text;
begin
  for x in select b.company_id, k.clave, k.antes from e5e2_antes b
    cross join lateral (values ('303_acreedor', b.a303_acreedor), ('303_deudor', b.a303_deudor), ('ret_exp_profesionales', b.a473),
                               ('111_cierre', b.m111), ('115_cierre', b.m115), ('123_cierre', b.m123),
                               ('ret_rec_profesionales', b.rprof), ('ret_rec_alquiler_local', b.ralq)) k(clave, antes)
     where public.conta_cuenta_asignada(b.company_id, k.clave) is distinct from k.antes loop
    raise exception 'PRUEBA E5e2 · 3: la empresa % da % en «%» y antes daba %.', x.company_id, public.conta_cuenta_asignada(x.company_id, x.clave), x.clave, x.antes;
  end loop;
  -- La 555 que abre un suplido nuevo: la primera libre desde la base es la que abría company_account_add.
  for x in select b.company_id, b.s555, public.conta_cuenta_asignada(b.company_id, 'suplidos') base from e5e2_antes b where b.s555 is not null loop
    -- La primera libre desde la base (la base incluida), como _conta_suplido_cuenta_nueva.
    v_n := substr(x.base, 4)::bigint;
    loop
      v_c := '555' || lpad(v_n::text, length(x.base) - 3, '0');
      exit when not exists (select 1 from public.company_account a where a.company_id = x.company_id and a.code = v_c);
      v_n := v_n + 1;
    end loop;
    if v_c is distinct from x.s555 then
      raise exception 'PRUEBA E5e2 · 3: en la empresa % la 555 nueva sería la % y no la % de siempre.', x.company_id, v_c, x.s555;
    end if;
  end loop;
  select count(*) * 8 into n from e5e2_antes;
  raise notice '3 OK: % cuentas (empresa × casilla) como antes, y la 555 nueva, la de siempre.', n;
end $$;

-- 4 · La empresa inventada ------------------------------------------------------------------------------------------
do $$
declare
  u constant uuid := 'ae5e2000-0000-4000-8000-000000000001';
  v constant uuid := 'ae5e2000-0000-4000-8000-000000000002';
  x constant uuid := 'ae5e2000-0000-4000-8000-000000000010';
  s constant uuid := 'ae5e2000-0000-4000-8000-000000000011';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', w.id, 'authenticated', 'authenticated', w.correo,
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from (values (u, 'admin@e5e2-prueba.test'), (v, 'empleado@e5e2-prueba.test')) w(id, correo);
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E5e2', 'e5e2-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E5e2', now(), now()), (v, x, 'worker', true, 'Empleado E5e2', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (s, x, 'Prueba E5e2 Asignación, S.L.', 'A00000000', 'nombre');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, withholding_model) values
    (x, s, 'pymes', '47200021', '472', 'H.P. IVA soportado 21 %', 'own', 'manual', null),
    (x, s, 'pymes', '47200099', '472', 'H.P. IVA soportado otra', 'own', 'manual', null),
    (x, s, 'pymes', '47700021', '477', 'H.P. IVA repercutido 21 %', 'own', 'manual', null),
    (x, s, 'pymes', '47510000', '4751', 'H.P. acreedora por retenciones', 'template', 'manual', null),
    (x, s, 'pymes', '47510015', '4751', 'Retenciones profesionales', 'own', 'manual', '115'),
    (x, s, 'pymes', '47510019', '4751', 'Retenciones alquileres', 'own', 'manual', null),
    (x, s, 'pymes', '55500000', '555', 'Partidas pendientes de aplicación', 'template', 'manual', null),
    (x, s, 'pymes', '55500001', '555', 'Suplidos uno', 'own', 'manual', null),
    (x, s, 'pymes', '55500002', '555', 'Suplidos dos', 'own', 'manual', null);
  insert into public.conta_serie_asiento (account_id, company_id, codigo, descripcion) values (x, s, 4, 'General'), (x, s, 9, 'Asientos automáticos');
  raise notice '4 · empresa inventada lista.';
end $$;

-- 5a · Suplidos (las internas, como las llama el banco: sin el papel de la persona, con su sesión) ----------------------
select set_config('request.jwt.claims', json_build_object('sub', 'ae5e2000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
do $$
declare r jsonb; s constant uuid := 'ae5e2000-0000-4000-8000-000000000011'; v_ok boolean; v_id uuid;
begin
  -- Suplidos: base de siempre → la misma que company_account_add; otra base → la primera libre desde ella.
  if public.conta_cuenta_asignada(s, 'suplidos') <> '55500001' then raise exception 'PRUEBA E5e2 · 5: la base de siempre no es la 55500001.'; end if;
  r := public._conta_suplido_cuenta_nueva(s, 'Suplidos tres', 'Prueba');
  if r->>'code' <> '55500003' then raise exception 'PRUEBA E5e2 · 5: con la base de siempre, la 555 nueva no es la 55500003: %', r; end if;
  v_ok := false; begin perform public.conta_asignacion_guardar(s, 'suplidos', '43000100', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: deja una base de suplidos que no es una 555.'; end if;
  r := public.conta_asignacion_guardar(s, 'suplidos', '55500100', null);
  if r->>'subcuenta' <> '55500100' then raise exception 'PRUEBA E5e2 · 5: la base 55500100 (que no existe) no vale: %', r; end if;
  r := public._conta_suplido_cuenta_nueva(s, 'Suplidos cuatro', 'Prueba');
  if r->>'code' <> '55500100' then raise exception 'PRUEBA E5e2 · 5: con base 55500100, la nueva no es la 55500100: %', r; end if;
  v_id := public._conta_qbo_cuenta_555(s, 'Cinco', null, true, 'Prueba');
  if (select code from public.company_account where id = v_id) <> '55500101' then raise exception 'PRUEBA E5e2 · 5: el suplido recibido no abre la 55500101.'; end if;
  if (select string_agg(code || ' ' || name, ', ' order by code) from public.company_account where company_id = s and code in ('55500001', '55500002'))
     <> '55500001 Suplidos uno, 55500002 Suplidos dos' then raise exception 'PRUEBA E5e2 · 5: se ha tocado una 555 que ya había.'; end if;
  r := public.conta_asignacion_guardar(s, 'suplidos', '', null);
  if r->>'subcuenta' <> '55500001' then raise exception 'PRUEBA E5e2 · 5: vaciar suplidos no vuelve a la de siempre: %', r; end if;

  raise notice '5a OK: suplidos con la base de siempre, con otra base y vaciarla; las 555 de antes, sin tocar.';
end $$;

-- 5 · Como la persona ----------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'ae5e2000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare r jsonb; s constant uuid := 'ae5e2000-0000-4000-8000-000000000011'; v_ok boolean; v_n int; v_tipo uuid;
begin
  -- Retención de recibidas: va al enlace del tipo (el que lee la recibida); vaciarla, vuelve.
  select w.id into v_tipo from public.withholding_rate w where w.is_system and w.code = 'profesional' limit 1;
  r := public.conta_asignacion_guardar(s, 'ret_rec_profesionales', '47510019', null);
  if (select a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
       where k.company_id = s and k.entity = 'withholding_rate' and k.entity_id = v_tipo::text and k.role = 'principal') is distinct from '47510019' then
    raise exception 'PRUEBA E5e2 · 5: la retención de recibidas no está en el enlace de su tipo.';
  end if;
  if (select c->>'subcuenta' from jsonb_array_elements(public.conta_asignacion_cuentas(s)->'casillas') c where c->>'clave' = 'ret_rec_profesionales') <> '47510019' then raise exception 'PRUEBA E5e2 · 5: la casilla no lee el enlace.'; end if;
  if (select count(*) from public.conta_asignacion_cuenta where company_id = s and clave like 'ret_rec%') <> 0 then
    raise exception 'PRUEBA E5e2 · 5: la retención de recibidas se ha copiado en la tabla.';
  end if;
  r := public.conta_asignacion_guardar(s, 'ret_rec_profesionales', '', null);
  if r->>'subcuenta' is distinct from '47510000' then raise exception 'PRUEBA E5e2 · 5: vaciar la retención no vuelve a la de siempre: %', r; end if;

  -- La 4751 del 111: en su ficha; una sola lo dice; quitársela al 115 lo dice.
  r := public.conta_asignacion_guardar(s, '111_cierre', '47510015', null);
  if (select withholding_model from public.company_account where company_id = s and code = '47510015') <> '111' then raise exception 'PRUEBA E5e2 · 5: la ficha no dice 111.'; end if;
  if r->>'texto' not like '%deja de ser la del 115%' then raise exception 'PRUEBA E5e2 · 5: no dice que deja de ser la del 115: %', r; end if;
  r := public.conta_asignacion_guardar(s, '111_cierre', '47510019', null);
  if (select count(*) from public.company_account where company_id = s and withholding_model = '111') <> 1 then raise exception 'PRUEBA E5e2 · 5: dos 4751 dicen 111.'; end if;
  if (select c->>'subcuenta' from jsonb_array_elements(public.conta_asignacion_cuentas(s)->'casillas') c where c->>'clave' = '111_cierre') <> '47510019' then raise exception 'PRUEBA E5e2 · 5: el 111 no es la 47510019.'; end if;
  v_ok := false; begin perform public.conta_asignacion_guardar(s, '115_cierre', '47200021', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: deja de cierre del 115 una que no es 4751.'; end if;

  -- La serie: de la empresa, sí; otra, no; vacía, la 4.
  r := public.conta_asignacion_serie_guardar(s, 9::smallint, null);
  if (select (c->>'serie')::int from jsonb_array_elements(public.conta_asignacion_cuentas(s)->'casillas') c where c->>'clave' = 'auto_serie') <> 9 then raise exception 'PRUEBA E5e2 · 5: la serie 9 no manda.'; end if;
  v_ok := false; begin perform public.conta_asignacion_serie_guardar(s, 7::smallint, null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: deja una serie que la empresa no tiene.'; end if;
  r := public.conta_asignacion_serie_guardar(s, null, null);
  if (select (c->>'serie')::int from jsonb_array_elements(public.conta_asignacion_cuentas(s)->'casillas') c where c->>'clave' = 'auto_serie') <> 4 then raise exception 'PRUEBA E5e2 · 5: vacía no vuelve a la 4.'; end if;
  v_ok := false; begin perform public.conta_asignacion_guardar(s, 'auto_serie', '9', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: la serie se guarda como subcuenta.'; end if;

  -- IVA por %: nueva (los dos enlaces de cada tipo del 21 %), cambiar, borrar.
  r := public.conta_asignacion_iva_guardar(s, 21, '47200021', '47700021', null);
  select count(*) into v_n from public.company_account_link k join public.tax_rate t on t.id::text = k.entity_id
   where k.company_id = s and k.entity = 'tax_rate' and t.rate = 21 and k.role in ('soportado', 'repercutido');
  if v_n <> 2 * (r->>'tipos')::int or v_n = 0 then raise exception 'PRUEBA E5e2 · 5: el 21 %% no tiene sus dos enlaces por tipo (%).', v_n; end if;
  r := public.conta_asignacion_iva_guardar(s, 21, '47200099', '47700021', null);
  if (select f->>'soportado' from jsonb_array_elements(public.conta_asignacion_cuentas(s)->'iva') f where (f->>'pct')::numeric = 21) <> '47200099' then
    raise exception 'PRUEBA E5e2 · 5: cambiar la 472 del 21 %% no se ve en la lista.';
  end if;
  v_ok := false; begin perform public.conta_asignacion_iva_guardar(s, 21, '47700021', '47700021', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: deja una 477 como IVA soportado.'; end if;
  v_ok := false; begin perform public.conta_asignacion_iva_guardar(s, 33, '47200021', '47700021', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: deja una línea de un %% sin tipo de IVA.'; end if;
  r := public.conta_asignacion_iva_borrar(s, 21, null);
  if jsonb_array_length(public.conta_asignacion_cuentas(s)->'iva') <> 0 then raise exception 'PRUEBA E5e2 · 5: borrar no quita la línea del 21 %%.'; end if;

  -- La lista: 19 casillas, la serie y los suplidos encendidos, las series de la empresa.
  r := public.conta_asignacion_cuentas(s);
  if jsonb_array_length(r->'casillas') <> 19 or jsonb_array_length(r->'series') <> 2 then raise exception 'PRUEBA E5e2 · 5: la lista no trae lo suyo: %', r; end if;
  if (select c->>'en_sumied' from jsonb_array_elements(r->'casillas') c where c->>'clave' = 'auto_serie') <> 'true'
     or (select c->>'serie' from jsonb_array_elements(r->'casillas') c where c->>'clave' = 'auto_serie') <> '4' then
    raise exception 'PRUEBA E5e2 · 5: la serie no sale encendida con la 4.';
  end if;
  raise notice '5 OK: suplidos, retención de recibidas, la 4751 del 111, la serie y el IVA por %%, cada uno en su sitio.';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'ae5e2000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_ok boolean := false; s constant uuid := 'ae5e2000-0000-4000-8000-000000000011';
begin
  begin perform public.conta_asignacion_serie_guardar(s, 9::smallint, null); exception when sqlstate '42501' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: el empleado cambia la serie.'; end if;
  v_ok := false; begin perform public.conta_asignacion_iva_borrar(s, 21, null); exception when sqlstate '42501' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e2 · 5: el empleado borra una línea de IVA.'; end if;
  raise notice '5 OK: el empleado, no.';
end $$;
reset role;

rollback;
