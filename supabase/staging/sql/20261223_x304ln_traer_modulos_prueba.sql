-- supabase/staging/sql/20261223_x304ln_traer_modulos_prueba.sql
--
-- SOLO STAGING. Prueba del MODT1 (20261223T1700_x304ln_traer_modulos): dos veces dentro de la transacción y ROLLBACK. Con la asesoría de la
-- semilla P01 (…a0; su administradora …a1) y datos INVENTADOS (T11). Nombra lo cambiado: public.conta_estimacion_traer_erp10,
-- public.conta_estimacion_traer_erp10_ingresos, public.conta_alta_erp10_codigo, public.conta_impuesto_reglas, public.conta_impuesto_cadencia_de,
-- public._conta_traida_libros_vivas, public._conta_traida_libros_presentado, public.conta_erp10_traida_libros_ver y
-- public.conta_erp10_cuadre_por_cuadrar.
--   a. el alta de un transportista en módulos: régimen objetiva, I.V.A. simplificado, y 303 y 131 en sus modelos (el 131, trimestral);
--      otro con todo en recargo de equivalencia, y uno en directa, como siempre (I.V.A. sin poner);
--   b. lo que no se deja: módulos si ERP10 no lo dice, directa si ERP10 dice módulos, y módulos sin su I.V.A.; no se escribe nada;
--   c. «Traer de ERP10»: recibidas, emitidas y otros entran en módulos; dos veces, nada nuevo; una sociedad sigue fuera;
--   d. las reglas: en módulos, el 131 sí y el 130 no; al volver a directa, al revés; en directa de siempre, ni una palabra del 131;
--   e. la noche: la traída sola y el cuadre lo miran; una sociedad, no; con su 131 presentado, ese trimestre no se toca;
--   f. la vuelta atrás devuelve las nueve funciones a como estaban.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA MODT1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA MODT1: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
  -- A staging le falta E5b2: si no está, para esta prueba, una con la misma forma y los valores de la empresa.
  if to_regprocedure('public.conta_parametros_efectivos(uuid)') is null then
    execute $f$create function public.conta_parametros_efectivos(p_company uuid)
      returns table (despacho boolean, vat_cash_basis boolean, vat_cash_basis_origen text, sii boolean, sii_origen text, vat_prorata boolean, vat_prorata_pct numeric, vat_prorata_origen text,
                     despacho_vat_cash_basis boolean, despacho_sii boolean, despacho_vat_prorata boolean, despacho_vat_prorata_pct numeric)
      language sql stable set search_path = public as $q$
        select false, coalesce(tp.vat_cash_basis, false), 'empresa', coalesce(tp.sii, false), 'empresa', coalesce(tp.vat_prorata, false), tp.vat_prorata_pct, 'empresa',
               null::boolean, null::boolean, null::boolean, null::numeric
          from public.company c left join public.company_tax_profile tp on tp.company_id = c.id where c.id = p_company $q$ $f$;
  end if;
end $$;
set local statement_timeout = '120s';

create temporary table modt1_huellas (firma text, md5 text, cuando text);
create function pg_temp.huellas(p_cuando text) returns void language sql as $f$
  insert into modt1_huellas select p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid)), p_cuando from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_traer_erp10', 'conta_estimacion_traer_erp10_ingresos', 'conta_alta_erp10_codigo', 'conta_impuesto_reglas',
     'conta_impuesto_cadencia_de', '_conta_traida_libros_vivas', '_conta_traida_libros_presentado', 'conta_erp10_traida_libros_ver', 'conta_erp10_cuadre_por_cuadrar') $f$;
-- Staging ya la tiene puesta cuando esta prueba se pasa por segunda vez: la huella de «antes» sale entonces del respaldo, y no se compara.
create temporary table modt1_ya as select strpos(pg_get_functiondef('public.conta_impuesto_reglas(uuid)'::regprocedure), 'MODT1') > 0 as ya;
select pg_temp.huellas('antes');
\i supabase/migrations/20261223T1700_x304ln_traer_modulos.sql
\i supabase/migrations/20261223T1700_x304ln_traer_modulos.sql

insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial) values ('ingresos', '01', 'VENTAS', 'Ingresos'), ('gastos', '14', 'GASTO DE PRUEBA', 'Otros gastos') on conflict do nothing;

-- La propuesta de la función conta-erp10-alta, con lo elegido.
create function pg_temp.propuesta(p_codigo text, p_nif text, p_regimen text, p_propuesto text, p_iva text, p_modelos jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('ok', true, 'frenos', '[]'::jsonb, 'avisos', '[]'::jsonb,
    'ficha', jsonb_build_object('legal_name', 'PRUEBA MODT1 ' || p_codigo, 'trade_name', 'Prueba MODT1', 'tax_id', p_nif, 'poblacion', 'Madrid', 'provincia', 'Madrid'),
    'perfil', jsonb_build_object('tax_regime_propuesto', p_propuesto, 'puede_elegir_simplificada', p_propuesto <> 'modulos', 'vat_scheme_code', p_iva),
    'actividades', jsonb_build_array(jsonb_build_object('erp10_number', 1, 'erp10_epigrafe', '722', 'description', 'Transporte de prueba', 'iae_code', '1_722', 'kind', 'business',
      'started_on', '2020-01-01', 'ended_on', null, 'income_group', '01', 'expense_group', '14', 'vat_regime', p_iva, 'is_main', true)),
    'salida', jsonb_build_object('codigo_erp10', p_codigo, 'encendida', true, 'libro_sola', false, 'largo_subcuenta', 8),
    'elegido', jsonb_build_object('codigo', p_codigo, 'regimen', p_regimen, 'modelos', p_modelos, 'territorio', 'peninsula_baleares')) $f$;

do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  ses constant text := '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
  x jsonb; emp uuid; rec uuid; dir uuid; soc uuid; act uuid; acts jsonb; recibidas jsonb; emitidas jsonb; otros jsonb; n int; v_antes int; t text; v_caso text[];
begin
  -- a · El alta.
  x := public.conta_alta_erp10_codigo(d, pg_temp.propuesta('TM51', 'X0000051M', 'modulos', 'modulos', 'simplificado', '["303","131"]'), adm);
  if (x->>'hecho')::boolean is not true then raise exception 'PRUEBA MODT1 · a: no da de alta en módulos: %', x; end if;
  emp := (x->>'company_id')::uuid;
  if not exists (select 1 from public.company_tax_profile where company_id = emp and tax_regime = 'objetiva' and vat_scheme_code = 'simplificado' and vat_period = 'quarterly') then
    raise exception 'PRUEBA MODT1 · a: el perfil no es de módulos: %', (select to_jsonb(p) from public.company_tax_profile p where p.company_id = emp); end if;
  if not public._conta_303_simplificada(emp) then raise exception 'PRUEBA MODT1 · a: su 303 no sale en el simplificado.'; end if;
  if (select string_agg(form_code || ':' || cadence, ',' order by form_code) from public.tax_obligation where company_id = emp and valid_to is null and active) is distinct from '131:quarterly,303:quarterly' then
    raise exception 'PRUEBA MODT1 · a: sus modelos: %', (select jsonb_agg(to_jsonb(o)) from public.tax_obligation o where o.company_id = emp); end if;
  x := public.conta_alta_erp10_codigo(d, pg_temp.propuesta('TM52', 'X0000052M', 'modulos', 'modulos', 'recargo_equivalencia', '["131"]'), adm);
  rec := (x->>'company_id')::uuid;
  if not exists (select 1 from public.company_tax_profile where company_id = rec and tax_regime = 'objetiva' and vat_scheme_code = 'recargo_equivalencia') then raise exception 'PRUEBA MODT1 · a: el de recargo: %', x; end if;
  x := public.conta_alta_erp10_codigo(d, pg_temp.propuesta('TM53', 'X0000053M', 'simplificada', 'simplificada', null, '["303","390","130"]'), adm);
  dir := (x->>'company_id')::uuid;
  if not exists (select 1 from public.company_tax_profile where company_id = dir and tax_regime = 'directa_simplificada' and vat_scheme_code is null) then raise exception 'PRUEBA MODT1 · a: el de directa ha cambiado: %', x; end if;

  -- b · Lo que no se deja, y sin escribir.
  select count(*) into v_antes from public.company where account_id = d;
  foreach v_caso slice 1 in array array[['modulos', 'simplificada', 'simplificado', 'ERP10 no la lleva en módulos'], ['simplificada', 'modulos', 'simplificado', 'Está en módulos en ERP10'],
      ['normal', 'modulos', 'simplificado', 'Está en módulos en ERP10'], ['modulos', 'modulos', 'general', 'el I.V.A. es el simplificado'], ['otra', 'modulos', 'simplificado', 'Elige la modalidad']] loop
    begin
      perform public.conta_alta_erp10_codigo(d, pg_temp.propuesta('TM54', 'X0000054M', v_caso[1], v_caso[2], v_caso[3], '["303"]'), adm);
      raise exception 'PRUEBA MODT1 · b: el caso % debía parar.', v_caso;
    exception when sqlstate '22023' then get stacked diagnostics t = message_text;
      if strpos(t, v_caso[4]) = 0 then raise exception 'PRUEBA MODT1 · b: % dice «%».', v_caso, t; end if;
    end;
  end loop;
  begin
    perform public.conta_alta_erp10_codigo(d, pg_temp.propuesta('TM54', 'X0000054M', 'modulos', 'modulos', null, '["303"]'), adm);
    raise exception 'PRUEBA MODT1 · b: módulos sin su I.V.A. debía parar.';
  exception when sqlstate '22023' then null; end;
  if (select count(*) from public.company where account_id = d) <> v_antes then raise exception 'PRUEBA MODT1 · b: un alta parada ha escrito.'; end if;

  -- c · «Traer de ERP10».
  select id into act from public.company_activity where company_id = emp;
  acts := jsonb_build_array(jsonb_build_object('numero', 1, 'actividad_id', act));
  recibidas := jsonb_build_array(jsonb_build_object('ejercicio', 2026, 'actividad', 1, 'numero', 1, 'fecha', '2026-02-03', 'proveedor', 'PROVEEDOR INVENTADO', 'nif', 'B00000440', 'factura', 'MOD-1', 'grupo', '14',
    'tramos', '[{"base":100,"pct":21,"cuota":21}]'::jsonb, 'recargo', 0, 'retencion', null, 'total', 121));
  emitidas := jsonb_build_array(jsonb_build_object('ejercicio', 2026, 'actividad', 1, 'numero', 1, 'fecha', '2026-02-28', 'cliente', 'CLIENTE INVENTADO', 'nif', 'B00000432', 'factura', 'E-1', 'grupo', '01', 'concepto', 'Portes',
    'tramos', '[{"base":1000,"pct":21,"cuota":210}]'::jsonb, 'recargo', 0, 'retencion', '{"base":1000,"pct":1,"importe":10}'::jsonb, 'total', 1200, 'suplido', 0, 'cobrada', null, 'importe_cobrado', null));
  otros := jsonb_build_array(jsonb_build_object('ejercicio', 2026, 'actividad', 1, 'numero', 5, 'fecha', '2026-01-31', 'proveedor', 'INVENTADO', 'nif', null, 'grupo', '14', 'concepto', 'Cuota de prueba', 'importe', 300, 'pagada', null));
  perform set_config('request.jwt.claims', ses, true);
  set local role authenticated;   -- como el botón, con su sesión
  x := public.conta_estimacion_traer_erp10(emp, recibidas, otros, acts, false, 'Prueba MODT1');
  reset role;
  if (select count(*) from public.supplier_invoice where company_id = emp and grand_total = 121) <> 1 or (select count(*) from public.conta_otro_movimiento where company_id = emp) <> 1 then
    raise exception 'PRUEBA MODT1 · c: las recibidas y los otros gastos no han entrado: %', x; end if;
  set local role authenticated;
  x := public.conta_estimacion_traer_erp10_ingresos(emp, emitidas, '[]'::jsonb, acts, false, 'Prueba MODT1');
  reset role;
  if (select count(*) from public.conta_estimacion_emitida where company_id = emp) <> 1 then raise exception 'PRUEBA MODT1 · c: la emitida no ha entrado: %', x; end if;
  select count(*) into n from public.conta_estimacion_erp10 where company_id = emp;
  perform public.conta_estimacion_traer_erp10(emp, recibidas, otros, acts, false, 'Prueba MODT1');
  perform public.conta_estimacion_traer_erp10_ingresos(emp, emitidas, '[]'::jsonb, acts, false, 'Prueba MODT1');
  if n <> 3 or (select count(*) from public.conta_estimacion_erp10 where company_id = emp) <> 3 or (select count(*) from public.supplier_invoice where company_id = emp) <> 1 then
    raise exception 'PRUEBA MODT1 · c: la segunda vez no deja lo mismo (% y %).', n, (select count(*) from public.conta_estimacion_erp10 where company_id = emp); end if;
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (d, 'SOCIEDAD DE PRUEBA MODT1', 'B00000556', 'nif_es', 'company', true) returning id into soc;
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (soc, d, 'plan_general');
  foreach t in array array['conta_estimacion_traer_erp10', 'conta_estimacion_traer_erp10_ingresos'] loop
    begin
      execute format('select public.%I($1, ''[]'', ''[]'', ''[]'', true, ''Prueba MODT1'')', t) using soc;
      raise exception 'PRUEBA MODT1 · c: % deja traer a una sociedad.', t;
    exception when sqlstate '22023' then if sqlerrm not like '%no lleva estimación%' then raise exception 'PRUEBA MODT1 · c: % dice «%».', t, sqlerrm; end if; end;
  end loop;

  -- d · Las reglas de los modelos.
  if (select string_agg(k.form_code || case when k.active then ' sí ' else ' no ' end || k.cadence, ',' order by k.form_code) from public.conta_impuesto_reglas(emp) k where k.form_code in ('130', '131')) is distinct from '130 no quarterly,131 sí quarterly' then
    raise exception 'PRUEBA MODT1 · d: en módulos: %', (select jsonb_agg(k) from public.conta_impuesto_reglas(emp) k where k.form_code in ('130', '131')); end if;
  if (select string_agg(k.form_code || case when k.active then ' sí' else ' no' end, ',' order by k.form_code) from public.conta_impuesto_reglas(dir) k where k.form_code in ('130', '131')) is distinct from '130 sí' then
    raise exception 'PRUEBA MODT1 · d: en directa ha cambiado: %', (select jsonb_agg(k) from public.conta_impuesto_reglas(dir) k where k.form_code in ('130', '131')); end if;
  if exists (select 1 from public.conta_impuesto_reglas(soc) k where k.form_code in ('130', '131')) then raise exception 'PRUEBA MODT1 · d: a una sociedad le sale el 130 o el 131.'; end if;
  perform public.conta_impuesto_obligaciones_calcular(emp);
  perform public.conta_impuesto_obligaciones_calcular(dir);
  if (select string_agg(form_code, ',' order by form_code) from public.tax_obligation where company_id = emp and valid_to is null and active and form_code in ('130', '131', '303', '390')) is distinct from '131,303' then
    raise exception 'PRUEBA MODT1 · d: al recalcular, sus modelos: %', (select jsonb_agg(to_jsonb(o)) from public.tax_obligation o where o.company_id = emp and o.valid_to is null); end if;
  perform public.conta_impuesto_obligaciones_calcular(rec);
  if (select string_agg(form_code, ',' order by form_code) from public.tax_obligation where company_id = rec and valid_to is null and active) is distinct from '131' then
    raise exception 'PRUEBA MODT1 · d: el de recargo, solo el 131: %', (select jsonb_agg(to_jsonb(o)) from public.tax_obligation o where o.company_id = rec and o.valid_to is null); end if;
  -- El de directa pasa a módulos, y vuelve: el 130 y el 131 se cambian el sitio.
  update public.company_tax_profile set tax_regime = 'objetiva', vat_scheme_code = 'simplificado' where company_id = dir;
  perform public.conta_impuesto_obligaciones_calcular(dir);
  if (select string_agg(form_code || active, ',' order by form_code) from public.tax_obligation where company_id = dir and valid_to is null and form_code in ('130', '131')) is distinct from '130false,131true' then
    raise exception 'PRUEBA MODT1 · d: al pasar a módulos: %', (select jsonb_agg(to_jsonb(o)) from public.tax_obligation o where o.company_id = dir and o.valid_to is null); end if;
  update public.company_tax_profile set tax_regime = 'directa_simplificada', vat_scheme_code = null where company_id = dir;
  perform public.conta_impuesto_obligaciones_calcular(dir);
  if (select string_agg(form_code || active, ',' order by form_code) from public.tax_obligation where company_id = dir and valid_to is null and form_code in ('130', '131')) is distinct from '130true,131false' then
    raise exception 'PRUEBA MODT1 · d: al volver a directa: %', (select jsonb_agg(to_jsonb(o)) from public.tax_obligation o where o.company_id = dir and o.valid_to is null); end if;

  -- e · La noche.
  insert into public.conta_erp10_traida_libros_cuenta (account_id, modo) values (d, 'mirar') on conflict (account_id) do update set modo = 'mirar';
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (soc, d, true, 'TM59', 8, current_date);
  if not exists (select 1 from public._conta_traida_libros_vivas() v where v.company_id = emp) or not exists (select 1 from public._conta_traida_libros_vivas() v where v.company_id = dir)
     or exists (select 1 from public._conta_traida_libros_vivas() v where v.company_id = soc) then raise exception 'PRUEBA MODT1 · e: la traída sola no mira a quien toca.'; end if;
  set local role authenticated;
  x := public.conta_erp10_traida_libros_ver(emp);
  reset role;
  if not (x->>'autonomo')::boolean or not (x->>'se_mira')::boolean or (x->>'cuantos')::int < 3 then raise exception 'PRUEBA MODT1 · e: lo que se ve de la traída: %', x; end if;
  if (public.conta_erp10_traida_libros_ver(soc)->>'autonomo')::boolean then raise exception 'PRUEBA MODT1 · e: una sociedad sale como autónomo.'; end if;
  if not exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(current_date) c where c.company_id = emp) then raise exception 'PRUEBA MODT1 · e: el cuadre no lo mira.'; end if;
  if exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(current_date) c where c.company_id = soc) then raise exception 'PRUEBA MODT1 · e: el cuadre de autónomos mira a una sociedad.'; end if;
  x := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', emp, 'origen', 'ahora', 'ejercicios', '[2026]'::jsonb, 'niveles', '[1]'::jsonb, 'libros', '["emitida","recibida","otro_ingreso","otro_gasto"]'::jsonb, 'recuentos', '{"emitida.sumied":1}'::jsonb), '[]'::jsonb);
  if x->>'estado' is distinct from 'cuadra' then raise exception 'PRUEBA MODT1 · e: una pasada solo de libros no se guarda: %', x; end if;
  if public._conta_traida_libros_presentado(emp, '2026-02-03', '2026-03-01') is not null then raise exception 'PRUEBA MODT1 · e: el 1T parece presentado sin estarlo.'; end if;
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas, presentado_el, presentado_en)
  values (d, emp, '131', 2026, 1, 'presentado', 'erp10', '{"15": 0}', '2026-04-10', '2026-04-10');
  if public._conta_traida_libros_presentado(emp, '2026-02-03', '2026-03-01') is distinct from 'El 131 del 1T de 2026 ya está presentado.' or public._conta_traida_libros_presentado(emp, '2026-05-03', '2026-05-04') is not null then
    raise exception 'PRUEBA MODT1 · e: con el 131 presentado: %', public._conta_traida_libros_presentado(emp, '2026-02-03', '2026-03-01'); end if;
end $$;

-- f · La vuelta atrás.
\i supabase/vuelta-atras/20261223T1700_x304ln_traer_modulos.down.sql
select pg_temp.huellas('despues');
do $$ begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and strpos(p.prosrc, 'MODT1') > 0) then raise exception 'PRUEBA MODT1 · f: queda algo del MODT1 tras la vuelta atrás.'; end if;
  if not (select ya from modt1_ya) and exists (select 1 from modt1_huellas a join modt1_huellas b on b.firma = a.firma and b.cuando = 'despues' where a.cuando = 'antes' and a.md5 <> b.md5) then
    raise exception 'PRUEBA MODT1 · f: alguna función no ha quedado como estaba.'; end if;
  if (select count(*) from modt1_huellas where cuando = 'despues') <> 9 then raise exception 'PRUEBA MODT1 · f: no son nueve funciones: %', (select count(*) from modt1_huellas where cuando = 'despues'); end if;
  if not exists (select 1 from public.tax_form where code = '131') then raise exception 'PRUEBA MODT1 · f: se ha borrado el 131 con obligaciones suyas.'; end if;
  raise notice 'PRUEBA MODT1: todo bien.';
end $$;
rollback;
