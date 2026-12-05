-- supabase/staging/sql/20261211_a02_eliminar_empresa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T1000 (A02 · Eliminar empresa), con \i dentro de la transacción y ROLLBACK.
-- En una cuenta de prueba propia (con el administrador de las semillas de la cuenta A):
--   0. Las tres guardas que la 1000 cambia (journal_entry_inalterable, journal_line_inalterable, _conta_iva_candado_libro)
--      siguen en sus disparadores y llevan la puerta.
--   1. Se importa una empresa inventada (A01: alta, ejercicio, subcuentas, dos asientos traídos, un banco, un tercero).
--   2. «Ver» dice que se puede, con sus filas. Mal escrito el nombre, para. Una empresa de las semillas (no importada) no.
--   3. Con un asiento hecho en Sumied, no: dice por qué. Quitado, sí.
--   4. Se elimina: cero filas de esa empresa en todas las tablas con company_id; la otra empresa, igual que antes;
--      la constancia en conta_empresa_eliminada; y el mismo código de ERP10 se puede volver a importar.
--   5. Fuera de su transacción, la puerta está cerrada: un asiento traído validado (y sus apuntes) sigue sin poder
--      borrarse (1b), una fila «eliminando» con otro txid no la abre, y no se abre para otra empresa.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A02: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261211T1000_a02_eliminar_empresa.sql

-- 0 · Las tres guardas que cambia la 1000 (su cabecera «cambia:»): siguen siendo las de sus disparadores y llevan la puerta.
do $$
declare g record;
begin
  for g in select * from (values
      ('public.journal_entry_inalterable()'::regprocedure, 'public.journal_entry'::regclass),
      ('public.journal_line_inalterable()'::regprocedure, 'public.journal_line'::regclass),
      ('public._conta_iva_candado_libro()'::regprocedure, 'public.vat_book_entry'::regclass)) x(f, t)
  loop
    if not exists (select 1 from pg_trigger where tgrelid = g.t and tgfoid = g.f and not tgisinternal and tgenabled <> 'D') then
      raise exception 'A02 0: % ya no es la guarda (disparador activo) de %', g.f, g.t;
    end if;
    if (select prosrc from pg_proc where oid = g.f) !~ '_conta_empresa_eliminando\(old\.company_id\)' then
      raise exception 'A02 0: % no lleva la puerta de «Eliminar empresa»', g.f;
    end if;
  end loop;
end $$;

create temp table a02 (clave text primary key, valor text) on commit drop;

do $$
declare
  v_cuenta constant uuid := 'a0200000-0000-4000-8000-00000000000a';
  v_otra constant uuid := 'a0200000-0000-4000-8000-0000000000b1';
  v_user constant text := 'c01a0000-0000-4000-8000-0000000000a1';
  d jsonb := jsonb_build_object('codigo', 99101, 'aplicacion', 'contabilidad', 'nombre', 'EMPRESA A ELIMINAR A02, S.L.', 'nif', 'B99101017',
    'cp', '28001', 'poblacion', 'MADRID', 'provincia', 'MADRID', 'digitos', 8, 'fichero', 'CONC99101.zip');
  r jsonb; v_emp uuid; v_run uuid; v_reg uuid; v jsonb; v_ok boolean; v_n bigint; v_e uuid; v_y uuid; v_antes jsonb;
  asientos jsonb := jsonb_build_array(
    jsonb_build_object('ejercicio', '2025', 'serie', 4, 'numero', 1, 'fecha', '2025-02-01', 'concepto', 'Traído A02 uno', 'tipoAsiento', 0, 'huella', 'a02-1',
      'lineas', jsonb_build_array(jsonb_build_object('posicion', 1, 'cuenta', '57200001', 'debe', 100, 'haber', 0),
                                  jsonb_build_object('posicion', 2, 'cuenta', '40000001', 'debe', 0, 'haber', 100))),
    jsonb_build_object('ejercicio', '2025', 'serie', 4, 'numero', 2, 'fecha', '2025-03-01', 'concepto', 'Traído A02 dos', 'tipoAsiento', 0, 'huella', 'a02-2',
      'lineas', jsonb_build_array(jsonb_build_object('posicion', 1, 'cuenta', '57200001', 'debe', 50, 'haber', 0),
                                  jsonb_build_object('posicion', 2, 'cuenta', '40000001', 'debe', 0, 'haber', 50))));
begin
  -- Una cuenta de prueba con su administrador y otra empresa (no importada) que no debe cambiar.
  insert into public.accounts (id, name, slug) values (v_cuenta, 'Cuenta de prueba A02', 'prueba-a02-' || substr(md5(random()::text), 1, 8));
  insert into public.user_profiles (user_id, account_id, role, active) values (v_user::uuid, v_cuenta, 'admin', true);
  insert into public.company (id, account_id, legal_name, tax_id) values (v_otra, v_cuenta, 'OTRA EMPRESA A02, S.L.', 'B99101033');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, tax_forms) values (v_otra, v_cuenta, 'pymes', 8, '{}');
  v_antes := public._conta_empresa_filas(v_otra);

  -- 1 · Importar (como la función conta-importar-empresa)
  r := public.conta_importar_empresa_erp10_alta(v_cuenta, d, null, 'Prueba A02');
  v_emp := (r ->> 'company_id')::uuid; v_run := (r ->> 'run_id')::uuid; v_reg := (r ->> 'registro_id')::uuid;
  perform public.conta_diez_ejercicio(v_emp, '2025', '2025-01-01', '2025-12-31');
  perform public.conta_diez_subcuentas(v_emp, v_run, '[{"code":"40000001","nombre":"PROVEEDOR A02"},{"code":"57200001","nombre":"BANCO A02"}]'::jsonb);
  r := public.conta_diez_importar(v_emp, v_run, asientos);
  if (r ->> 'traidos')::int <> 2 then raise exception 'A02 1: asientos %', r; end if;
  begin perform public.conta_diez_historico_traido(v_emp, '2025'); exception when others then raise notice 'A02 1: histórico sin marcar (%)', sqlerrm; end;
  perform public.conta_importar_empresa_erp10_terceros(v_emp, v_run, '[{"nombre":"BANCO A02","iban":"ES9121000418450200051332"}]'::jsonb,
    '[{"codigo":"40000001","nombre":"PROVEEDOR A02","nif":"B99101025"}]'::jsonb);
  perform public.conta_importar_empresa_erp10_fin(v_reg, true, 'Dada de alta, inactiva', '{}'::jsonb);
  select count(*) into v_n from public.journal_entry where company_id = v_emp and (number is not null or status = 'validado');
  if v_n <> 2 then raise exception 'A02 1: los traídos tendrían que quedar validados y con número (hay %)', v_n; end if;

  -- 1b · Fuera de «Eliminar empresa» la puerta está cerrada: journal_line_inalterable y journal_entry_inalterable
  --      siguen sin dejar borrar un traído validado, y _conta_empresa_eliminando dice que no.
  if public._conta_empresa_eliminando(v_emp) then raise exception 'A02 1b: la puerta está abierta sin eliminar'; end if;
  v_ok := false;
  begin delete from public.journal_line where company_id = v_emp;
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'A02 1b: journal_line_inalterable dejó borrar apuntes de un asiento validado'; end if;
  v_ok := false;
  begin delete from public.journal_entry where company_id = v_emp;
  exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'A02 1b: journal_entry_inalterable dejó borrar un asiento validado'; end if;
  -- La puerta es de ESTA transacción y de ESTA empresa: una fila «eliminando» con otro txid no la abre.
  insert into public.conta_empresa_eliminada (account_id, company_id, nombre, txid) values (v_cuenta, v_emp, 'A02 puerta ajena', txid_current() + 1);
  if public._conta_empresa_eliminando(v_emp) then raise exception 'A02 1b: la puerta se abre con el txid de otra transacción'; end if;
  delete from public.conta_empresa_eliminada where company_id = v_emp;

  -- 2 · Ver
  v := public._conta_empresa_filas(v_emp);
  if coalesce((v ->> 'journal_entry')::int, 0) <> 2 or coalesce((v ->> 'treasury_account')::int, 0) <> 1 or (v ->> 'company')::int <> 1 then
    raise exception 'A02 2: filas %', v;
  end if;
  if cardinality(public._conta_empresa_por_que_no_eliminar(v_emp)) <> 0 then
    raise exception 'A02 2: dice que no: %', public._conta_empresa_por_que_no_eliminar(v_emp);
  end if;
  if not ('Solo se eliminan empresas traídas con «Importación empresa», y esta no se trajo así.' = any (public._conta_empresa_por_que_no_eliminar(v_otra))) then
    raise exception 'A02 2: la empresa no importada se podría eliminar: %', public._conta_empresa_por_que_no_eliminar(v_otra);
  end if;

  -- 3 · Con un asiento hecho en Sumied, no; quitado, sí
  select id into v_y from public.fiscal_year where company_id = v_emp limit 1;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type)
  values (v_cuenta, v_emp, v_y, 4, '2025-06-01', 'Hecho en Sumied A02', 'manual') returning id into v_e;
  if not ('Tiene 1 asiento hecho en Sumied.' = any (public._conta_empresa_por_que_no_eliminar(v_emp))) then
    raise exception 'A02 3: no dice por qué: %', public._conta_empresa_por_que_no_eliminar(v_emp);
  end if;
  delete from public.journal_entry where id = v_e;

  insert into a02 values ('emp', v_emp::text), ('otra_antes', v_antes::text), ('d', d::text);
end $$;

-- Como el administrador de la cuenta de prueba
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:a0200000-0000-4000-8000-00000000000a', true);

do $$
declare v_emp uuid := (select valor from a02 where clave = 'emp')::uuid; v_ok boolean; r jsonb; v jsonb;
begin
  -- Ver, como lo pide la pantalla
  v := public.conta_empresa_eliminar_ver(v_emp);
  if not (v ->> 'puede')::boolean then raise exception 'A02 ver: %', v; end if;
  -- El nombre, tal cual
  v_ok := false;
  begin perform public.conta_empresa_eliminar(v_emp, 'empresa a eliminar a02, s.l.');
  exception when invalid_parameter_value then v_ok := true; end;
  if not v_ok then raise exception 'A02 nombre: con el nombre mal escrito no paró'; end if;
  -- 4 · Eliminar
  r := public.conta_empresa_eliminar(v_emp, 'EMPRESA A ELIMINAR A02, S.L.');
  raise notice 'A02 4: %', r ->> 'texto';
end $$;

select set_config('request.jwt.claims', '', true);

do $$
declare
  v_emp uuid := (select valor from a02 where clave = 'emp')::uuid; v jsonb; r jsonb;
  v_cuenta constant uuid := 'a0200000-0000-4000-8000-00000000000a';
begin
  v := public._conta_empresa_filas(v_emp);
  if v <> '{}'::jsonb then raise exception 'A02 4: quedan filas %', v; end if;
  if not exists (select 1 from public.conta_empresa_eliminada where company_id = v_emp and estado = 'eliminada' and total > 0 and filas ? 'journal_entry') then
    raise exception 'A02 4: sin constancia';
  end if;
  if public._conta_empresa_filas('a0200000-0000-4000-8000-0000000000b1') <> (select valor from a02 where clave = 'otra_antes')::jsonb then
    raise exception 'A02 4: la otra empresa ha cambiado';
  end if;
  r := public.conta_importar_empresa_erp10_alta(v_cuenta, (select valor from a02 where clave = 'd')::jsonb, null, 'Prueba A02');
  if r ->> 'company_id' is null then raise exception 'A02 4: no se puede volver a importar'; end if;
  -- 5 · En otra empresa (sin su fila «eliminando» en esta transacción), la puerta sigue cerrada
  if public._conta_empresa_eliminando((r ->> 'company_id')::uuid) then raise exception 'A02 5: la puerta está abierta para la empresa nueva'; end if;
  raise notice 'A02 · Eliminar empresa: todo bien.';
end $$;
rollback;
