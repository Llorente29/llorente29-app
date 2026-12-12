-- supabase/staging/sql/20261211_a01_importar_empresa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T0900 (A01 · Importación empresa), con \i dentro de la transacción y ROLLBACK.
-- Con una empresa de ERP10 inventada (código 99001) en la cuenta D de las semillas:
--   1. El alta: la empresa entra INACTIVA, con su perfil (PYMES, 8 dígitos) y su lectura de ERP10 en curso.
--   2. No se duplica: el mismo código de ERP10 y el mismo N.I.F. paran, con su frase.
--   3. Ejercicios y subcuentas con las funciones de la traída de Diez; un banco y un tercero.
--   4. El final: la lectura «hecho» y el registro «importada». Un intento fallido deja reutilizar su empresa.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A01: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261211T0900_a01_importar_empresa.sql

do $$
declare
  v_cuenta uuid := 'c01d0000-0000-4000-8000-00000000000d';
  d jsonb := jsonb_build_object('codigo', 99001, 'aplicacion', 'contabilidad', 'nombre', 'EMPRESA DE PRUEBA A01, S.L.', 'nif', 'B99000017',
    'via', 'CL', 'calle', 'de la Prueba', 'numero', '1', 'cp', '28001', 'poblacion', 'MADRID', 'provincia', 'MADRID', 'digitos', 8, 'fichero', 'CONC99001.zip');
  r jsonb; v_emp uuid; v_run uuid; v_reg uuid; v_ok boolean; v_n int; v_msg text; t jsonb;
begin
  -- 1 · El alta
  r := public.conta_importar_empresa_erp10_alta(v_cuenta, d, null, 'Prueba A01');
  v_emp := (r ->> 'company_id')::uuid; v_run := (r ->> 'run_id')::uuid; v_reg := (r ->> 'registro_id')::uuid;
  select not is_active into v_ok from public.company where id = v_emp;
  if not v_ok then raise exception 'A01 1: la empresa no entra inactiva'; end if;
  if not exists (select 1 from public.company_tax_profile where company_id = v_emp and chart_kind = 'pymes' and account_digits = 8) then raise exception 'A01 1: sin perfil'; end if;
  if not exists (select 1 from public.import_run where id = v_run and program = 'erp10' and kind = 'historico' and status = 'en_curso') then raise exception 'A01 1: sin lectura'; end if;

  -- 2 · No se duplica (el mismo código; otro código con el mismo N.I.F.)
  begin
    perform public.conta_importar_empresa_erp10_alta(v_cuenta, d, null, 'Prueba A01');
    raise exception 'A01 2: el mismo código no paró';
  exception when unique_violation then get stacked diagnostics v_msg = message_text;
    if v_msg not like 'No se importa: la empresa 99001 de ERP10%' then raise exception 'A01 2: frase %', v_msg; end if;
  end;
  begin
    perform public.conta_importar_empresa_erp10_alta(v_cuenta, d || jsonb_build_object('codigo', 99002), null, 'Prueba A01');
    raise exception 'A01 2: el mismo N.I.F. no paró';
  exception when unique_violation then get stacked diagnostics v_msg = message_text;
    if v_msg not like 'No se importa: ya existe en el despacho una empresa con el N.I.F. B99000017%' then raise exception 'A01 2: frase %', v_msg; end if;
  end;

  -- 3 · Ejercicios, subcuentas, un banco y un tercero
  perform public.conta_diez_ejercicio(v_emp, '2025', '2025-01-01', '2025-12-31');
  perform public.conta_diez_ejercicio(v_emp, '2026', '2026-01-01', '2026-12-31');
  select count(*) into v_n from public.fiscal_year where company_id = v_emp;
  if v_n <> 2 then raise exception 'A01 3: % ejercicios', v_n; end if;
  t := public.conta_diez_subcuentas(v_emp, v_run, '[{"code":"40000001","nombre":"PROVEEDOR DE PRUEBA"},{"code":"57200001","nombre":"BANCO DE PRUEBA"}]'::jsonb);
  if (t ->> 'nuevas')::int + (t ->> 'estaban')::int <> 2 then raise exception 'A01 3: subcuentas %', t; end if;
  t := public.conta_importar_empresa_erp10_terceros(v_emp, v_run,
    '[{"nombre":"BANCO DE PRUEBA","iban":"ES9121000418450200051332"},{"nombre":"SIN IBAN","iban":""}]'::jsonb,
    '[{"codigo":"40000001","nombre":"PROVEEDOR DE PRUEBA","nif":"b99000025","direccion":"CL UNA, 1","codigoPostal":"28001","poblacion":"MADRID","provincia":"MADRID","telefono":""}]'::jsonb);
  if (t ->> 'bancos')::int <> 1 or (t ->> 'bancosSinIban')::int <> 1 or (t ->> 'terceros')::int <> 1 then raise exception 'A01 3: %', t; end if;
  if not exists (select 1 from public.conta_erp10_tercero_importado where company_id = v_emp and codigo = '40000001' and nif = 'B99000025') then raise exception 'A01 3: tercero'; end if;

  -- 4 · El final
  perform public.conta_importar_empresa_erp10_fin(v_reg, true, 'Dada de alta, inactiva', '{"subcuentas":2}'::jsonb);
  if not exists (select 1 from public.import_run where id = v_run and status = 'hecho' and finished_at is not null) then raise exception 'A01 4: la lectura no se cerró'; end if;
  if not exists (select 1 from public.conta_erp10_empresa_importada where id = v_reg and estado = 'importada') then raise exception 'A01 4: registro'; end if;

  -- 4b · Uno que falló deja reutilizar su empresa
  r := public.conta_importar_empresa_erp10_alta(v_cuenta, d || jsonb_build_object('codigo', 99003, 'nif', 'B99000033'), null, 'Prueba A01');
  perform public.conta_importar_empresa_erp10_fin((r ->> 'registro_id')::uuid, false, 'Falló a mitad', '{}'::jsonb);
  t := public.conta_importar_empresa_erp10_alta(v_cuenta, d || jsonb_build_object('codigo', 99003, 'nif', 'B99000033'), null, 'Prueba A01');
  if (t ->> 'company_id') <> (r ->> 'company_id') then raise exception 'A01 4b: no reutilizó la empresa del intento fallido'; end if;
  raise notice 'A01 · Importación empresa: todo bien.';
end $$;
rollback;
