-- supabase/staging/sql/20261217_e5e_asignacion_cuentas_prueba.sql
--
-- SOLO STAGING. Prueba de la E5e (20261217T0100_e5e_asignacion_cuentas), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo y lo que cambia:
-- public.conta_asignacion_cuenta, public._conta_asignacion_casillas, public.conta_cuenta_asignada,
-- public.conta_asignacion_cuentas, public.conta_asignacion_guardar, y public.conta_impuesto_303_contabilizar,
-- public.conta_impuesto_casar_cargo y public.conta_venta_emitir (las tres, solo la búsqueda de su cuenta).
--
-- Lo que demuestra: que los asientos de hoy salen IDÉNTICOS.
--   1. Las tres funciones que cambian: su cuerpo, con el trozo nuevo vuelto al viejo, es EXACTAMENTE el medido en
--      producción el 09/12 (md5 del cuerpo): no cambia nada más que dónde se busca la cuenta.
--   2. La siembra: cada empresa con sus 12 casillas; las tres que usa hoy Sumied, con lo que daba la regla de antes.
--   3. Empresa a empresa (todas las de la base) y casilla a casilla: la cuenta efectiva es la que daba la consulta de
--      antes, escrita aquí tal cual (303 acreedor y deudor, 473, 4751 del 111, del 115 y del 123).
--   4. Una empresa inventada con los casos raros: sin 4750/4700/473 (nada, como antes: la función dice que falta); dos
--      4751 sin modelo (nada); una que dice 111 (ésa); una guardada que no está en el plan (la de siempre).
--   5. Como la persona: la lista; guardar una del plan (manda), vaciarla (vuelve la de siempre), una que no está, una
--      apagada, una de las que viven en otro sitio y el empleado, no.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E5e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cuenta_asignada(uuid,text)') is null then raise exception 'PRUEBA E5e · 0: falta la 0100 delante.'; end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Solo cambia dónde se busca la cuenta ------------------------------------------------------------------------------
do $$
declare v_src text; v_md5 text; f record;
begin
  for f in select * from (values
      ('public.conta_impuesto_303_contabilizar(uuid)', 'e87ab1b179d6daf46f0e0a8737282e77',
       $n$  -- E5e: las de Parámetros › Asignación de cuentas (sembradas con la 4700 y la 4750 de siempre).
  v_4700 := public.conta_cuenta_asignada(r.company_id, '303_deudor');
  v_4750 := public.conta_cuenta_asignada(r.company_id, '303_acreedor');
$n$, $v$  select min(code) into v_4700 from public.company_account where company_id = r.company_id and template_code = '4700';
  select min(code) into v_4750 from public.company_account where company_id = r.company_id and template_code = '4750';
$v$, null, null),
      ('public.conta_impuesto_casar_cargo(uuid,uuid)', 'ca4f97d602a1b68d16995a1c0be6cc92',
       $n$    -- E5e: la subcuenta de cierre de Parámetros › Asignación de cuentas (la 4751 de su modelo, como antes).
    v_cta := public.conta_cuenta_asignada(r.company_id, r.form_code || '_cierre');
$n$, $v$    select min(code) into v_cta from public.company_account where company_id = r.company_id and template_code like '4751%' and withholding_model = r.form_code
     having count(*) = 1;
    if v_cta is null then
      select min(code) into v_cta from public.company_account where company_id = r.company_id and template_code like '4751%' and kind <> 'template'
       having count(*) = 1;
    end if;
$v$, $n$    -- E5e: el resultado acreedor/deudor del 303 de Parámetros › Asignación de cuentas.
    v_cta := public.conta_cuenta_asignada(r.company_id, case when r.result_kind = 'to_pay' then '303_acreedor' else '303_deudor' end);
$n$, $v$    select min(code) into v_cta from public.company_account where company_id = r.company_id
       and template_code = case when r.result_kind = 'to_pay' then '4750' else '4700' end;
$v$),
      ('public.conta_venta_emitir(uuid,text)', 'bb25de413e77a18d8245e6f5efd8a709',
       $n$    -- E5e: la retención de expedidas de Parámetros › Asignación de cuentas (la primera 473, como antes).
    v_cta473 := public.conta_cuenta_asignada(v_f.company_id, 'ret_exp_profesionales');
$n$, $v$    select code into v_cta473 from public.company_account where company_id = v_f.company_id and coalesce(template_code, code) like '473%' order by code limit 1;
$v$, null, null)) t(firma, md5, nuevo1, viejo1, nuevo2, viejo2) loop
    select prosrc into v_src from pg_proc where oid = f.firma::regprocedure;
    if strpos(v_src, f.nuevo1) = 0 or (f.nuevo2 is not null and strpos(v_src, f.nuevo2) = 0) then
      raise exception 'PRUEBA E5e · 1: % no lee la cuenta de conta_cuenta_asignada.', f.firma;
    end if;
    v_src := replace(v_src, f.nuevo1, f.viejo1);
    if f.nuevo2 is not null then v_src := replace(v_src, f.nuevo2, f.viejo2); end if;
    if md5(v_src) <> f.md5 then
      raise exception 'PRUEBA E5e · 1: % cambia algo más que la búsqueda de su cuenta (md5 % y en producción era %).', f.firma, md5(v_src), f.md5;
    end if;
  end loop;
  raise notice '1 OK: las tres funciones son las de producción con solo la búsqueda de su cuenta cambiada.';
end $$;

-- La regla de ANTES, escrita tal cual estaba en cada función (para comparar).
create temporary table e5e_antes on commit drop as
select c.id company_id,
  (select min(code) from public.company_account where company_id = c.id and template_code = '4750') a303_acreedor,
  (select min(code) from public.company_account where company_id = c.id and template_code = '4700') a303_deudor,
  (select code from public.company_account where company_id = c.id and coalesce(template_code, code) like '473%' order by code limit 1) a473,
  m.m111, m.m115, m.m123
  from public.company c
 cross join lateral (select
   coalesce((select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and withholding_model = '111' having count(*) = 1),
            (select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and kind <> 'template' having count(*) = 1)) m111,
   coalesce((select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and withholding_model = '115' having count(*) = 1),
            (select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and kind <> 'template' having count(*) = 1)) m115,
   coalesce((select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and withholding_model = '123' having count(*) = 1),
            (select min(code) from public.company_account where company_id = c.id and template_code like '4751%' and kind <> 'template' having count(*) = 1)) m123) m;

-- 2 · La siembra -----------------------------------------------------------------------------------------------------
do $$
declare n bigint;
begin
  select count(*) into n from public.company c where (select count(*) from public.conta_asignacion_cuenta a where a.company_id = c.id) <> 12;
  if n > 0 then raise exception 'PRUEBA E5e · 2: % empresas sin sus 12 casillas.', n; end if;
  select count(*) into n from public.conta_asignacion_cuenta a join e5e_antes b on b.company_id = a.company_id
   where a.updated_by_name = 'E5e · lo que usa hoy Sumied'
     and a.subcuenta is distinct from case a.clave when '303_acreedor' then b.a303_acreedor when '303_deudor' then b.a303_deudor
                                                    when 'ret_exp_profesionales' then b.a473 end;
  if n > 0 then raise exception 'PRUEBA E5e · 2: % casillas sembradas que no son lo de hoy.', n; end if;
  if exists (select 1 from public.conta_asignacion_cuenta a join public.company c on c.id = a.company_id where c.account_id <> a.account_id) then
    raise exception 'PRUEBA E5e · 2: una casilla con la cuenta de otra empresa.';
  end if;
  raise notice '2 OK: % empresas con sus 12 casillas, sembradas con lo de hoy.', (select count(*) from public.company);
end $$;

-- 3 · Empresa a empresa, la misma cuenta que antes ----------------------------------------------------------------------
do $$
declare n bigint; x record;
begin
  for x in select b.*, k.clave, k.antes from e5e_antes b
    cross join lateral (values ('303_acreedor', b.a303_acreedor), ('303_deudor', b.a303_deudor), ('ret_exp_profesionales', b.a473),
                               ('111_cierre', b.m111), ('115_cierre', b.m115), ('123_cierre', b.m123)) k(clave, antes)
     where public.conta_cuenta_asignada(b.company_id, k.clave) is distinct from k.antes loop
    raise exception 'PRUEBA E5e · 3: la empresa % da % en «%» y antes daba %.', x.company_id, public.conta_cuenta_asignada(x.company_id, x.clave), x.clave, x.antes;
  end loop;
  select count(*) * 6 into n from e5e_antes;
  raise notice '3 OK: % cuentas (empresa × casilla), todas las de antes.', n;
end $$;

-- 4 · Los casos raros, en una empresa inventada ------------------------------------------------------------------------
do $$
declare
  u constant uuid := 'ae5e0000-0000-4000-8000-000000000001';
  v constant uuid := 'ae5e0000-0000-4000-8000-000000000002';
  x constant uuid := 'ae5e0000-0000-4000-8000-000000000010';
  s constant uuid := 'ae5e0000-0000-4000-8000-000000000011';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', w.id, 'authenticated', 'authenticated', w.correo,
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from (values (u, 'admin@e5e-prueba.test'), (v, 'empleado@e5e-prueba.test')) w(id, correo);
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E5e', 'e5e-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E5e', now(), now()), (v, x, 'worker', true, 'Empleado E5e', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (s, x, 'Prueba E5e Asignación, S.L.', 'A00000000', 'nombre');

  -- Sin nada: nada (como antes, la función que la usa dice que falta).
  if public.conta_cuenta_asignada(s, '303_acreedor') is not null or public.conta_cuenta_asignada(s, '303_deudor') is not null
     or public.conta_cuenta_asignada(s, 'ret_exp_profesionales') is not null or public.conta_cuenta_asignada(s, '111_cierre') is not null then
    raise exception 'PRUEBA E5e · 4: una empresa sin plan da alguna cuenta.';
  end if;
  -- Las apagadas no tienen regla de siempre.
  if public.conta_cuenta_asignada(s, 'auto_pyg') is not null then raise exception 'PRUEBA E5e · 4: «P y G» da cuenta sin estar en Sumied.'; end if;

  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, withholding_model) values
    (x, s, 'pymes', '47000000', '4700', 'H.P. deudora por IVA', 'template', 'manual', null),
    (x, s, 'pymes', '47500000', '4750', 'H.P. acreedora por IVA', 'template', 'manual', null),
    (x, s, 'pymes', '47500001', '4750', 'H.P. acreedora por IVA (otra)', 'own', 'manual', null),
    (x, s, 'pymes', '47510000', '4751', 'H.P. acreedora por retenciones', 'template', 'manual', null),
    (x, s, 'pymes', '47510015', '4751', 'Retenciones profesionales', 'own', 'manual', null),
    (x, s, 'pymes', '47510019', '4751', 'Retenciones alquileres', 'own', 'manual', null);
  -- Dos 4751 propias sin modelo: ninguna (antes, «No sé en qué subcuenta de la 4751 va el 111»).
  if public.conta_cuenta_asignada(s, '111_cierre') is not null then raise exception 'PRUEBA E5e · 4: dos 4751 sin modelo dan una.'; end if;
  update public.company_account set withholding_model = '115' where company_id = s and code = '47510019';
  if public.conta_cuenta_asignada(s, '115_cierre') is distinct from '47510019' then raise exception 'PRUEBA E5e · 4: la 4751 que dice 115 no es la del 115.'; end if;
  if public.conta_cuenta_asignada(s, '111_cierre') is not null then raise exception 'PRUEBA E5e · 4: el 111 coge una 4751 sin ser la única.'; end if;
  -- La 4750 de siempre es la menor; guardada otra del plan, manda; una que no está en el plan, no.
  if public.conta_cuenta_asignada(s, '303_acreedor') <> '47500000' then raise exception 'PRUEBA E5e · 4: la 4750 de siempre no es la menor.'; end if;
  insert into public.conta_asignacion_cuenta (account_id, company_id, clave, subcuenta) values (x, s, '303_acreedor', '47500099');
  if public.conta_cuenta_asignada(s, '303_acreedor') <> '47500000' then raise exception 'PRUEBA E5e · 4: una guardada que no está en el plan manda.'; end if;
  update public.conta_asignacion_cuenta set subcuenta = '47500001' where company_id = s and clave = '303_acreedor';
  if public.conta_cuenta_asignada(s, '303_acreedor') <> '47500001' then raise exception 'PRUEBA E5e · 4: la guardada del plan no manda.'; end if;
  delete from public.conta_asignacion_cuenta where company_id = s;
  raise notice '4 OK: sin plan, nada; dos 4751 sin modelo, nada; la del 115, la suya; guardada fuera del plan, la de siempre; del plan, ésa.';
end $$;

-- 5 · Como la persona ----------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', 'ae5e0000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare r jsonb; s constant uuid := 'ae5e0000-0000-4000-8000-000000000011'; v_ok boolean;
begin
  r := public.conta_asignacion_cuentas(s);
  if jsonb_array_length(r->'casillas') <> 19 then raise exception 'PRUEBA E5e · 5: la lista no trae las 19 casillas (%).', jsonb_array_length(r->'casillas'); end if;
  if (select c->>'subcuenta' from jsonb_array_elements(r->'casillas') c where c->>'clave' = '303_acreedor') <> '47500000'
     or (select c->>'origen' from jsonb_array_elements(r->'casillas') c where c->>'clave' = '303_acreedor') <> 'de_siempre' then
    raise exception 'PRUEBA E5e · 5: la lista no da la 4750 de siempre: %', r->'casillas';
  end if;
  if (select c->>'origen' from jsonb_array_elements(r->'casillas') c where c->>'clave' = '115_cierre') <> 'modelo' then
    raise exception 'PRUEBA E5e · 5: el 115 no dice que sale del modelo de la cuenta.';
  end if;
  r := public.conta_asignacion_guardar(s, '303_acreedor', '47500001', null);
  if r->>'subcuenta' <> '47500001' then raise exception 'PRUEBA E5e · 5: guardar la del plan no manda: %', r; end if;
  if (select c->>'origen' from jsonb_array_elements(public.conta_asignacion_cuentas(s)->'casillas') c where c->>'clave' = '303_acreedor') <> 'empresa' then
    raise exception 'PRUEBA E5e · 5: guardada, no dice «esta empresa».';
  end if;
  r := public.conta_asignacion_guardar(s, '303_acreedor', '', null);
  if r->>'subcuenta' <> '47500000' then raise exception 'PRUEBA E5e · 5: vaciarla no vuelve a la de siempre: %', r; end if;
  v_ok := false; begin perform public.conta_asignacion_guardar(s, '303_deudor', '47009999', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e · 5: deja guardar una subcuenta que no está en el plan.'; end if;
  v_ok := false; begin perform public.conta_asignacion_guardar(s, 'auto_pyg', '47000000', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e · 5: deja guardar una casilla que aún no está en Sumied.'; end if;
  v_ok := false; begin perform public.conta_asignacion_guardar(s, '111_cierre', '47510015', null); exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e · 5: deja guardar el 111 fuera de la ficha de su 4751.'; end if;
  raise notice '5 OK: la lista; guardar del plan manda y vaciar vuelve; fuera del plan, apagada y la del modelo, no.';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'ae5e0000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_ok boolean := false;
begin
  begin perform public.conta_asignacion_guardar('ae5e0000-0000-4000-8000-000000000011', '303_acreedor', '47500001', null);
  exception when sqlstate '42501' then v_ok := true; end;
  if not v_ok then raise exception 'PRUEBA E5e · 5: el empleado cambia la asignación de cuentas.'; end if;
  raise notice '5 OK: el empleado, no.';
end $$;
reset role;

rollback;
