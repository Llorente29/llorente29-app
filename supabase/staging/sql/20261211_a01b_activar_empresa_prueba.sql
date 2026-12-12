-- supabase/staging/sql/20261211_a01b_activar_empresa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T0930 (A01b · activar una empresa inactiva), con \i dentro de la transacción y
-- ROLLBACK. En la cuenta D de las semillas, tres empresas inactivas inventadas:
--   1. Una importada: se activa, queda is_active y el registro de quién y cuándo; activarla otra vez no repite nada.
--   2. Una que aún se está importando: no se activa, con su frase.
--   3. Una cuya importación falló: no se activa, con su frase.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A01b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261211T0930_a01b_activar_empresa.sql

do $$
declare
  v_cuenta uuid := 'c01d0000-0000-4000-8000-00000000000d';
  e1 uuid; e2 uuid; e3 uuid; r jsonb; v_n int; v_msg text;
begin
  insert into public.company (account_id, legal_name, tax_id, is_active) values (v_cuenta, 'PRUEBA A01B UNO, S.L.', 'B99000108', false) returning id into e1;
  insert into public.company (account_id, legal_name, tax_id, is_active) values (v_cuenta, 'PRUEBA A01B DOS, S.L.', 'B99000207', false) returning id into e2;
  insert into public.company (account_id, legal_name, tax_id, is_active) values (v_cuenta, 'PRUEBA A01B TRES, S.L.', 'B99000306', false) returning id into e3;
  insert into public.conta_erp10_empresa_importada (account_id, company_id, codigo, aplicacion, nombre, estado)
  values (v_cuenta, e1, 99101, 'contabilidad', 'PRUEBA A01B UNO, S.L.', 'importada'),
         (v_cuenta, e2, 99102, 'contabilidad', 'PRUEBA A01B DOS, S.L.', 'importando'),
         (v_cuenta, e3, 99103, 'contabilidad', 'PRUEBA A01B TRES, S.L.', 'fallida');

  -- 1 · Se activa, con su registro; otra vez, nada nuevo
  r := public.conta_activar_empresa(e1);
  if (r ->> 'ya')::boolean then raise exception 'A01b 1: dice que ya estaba activa'; end if;
  if not (select is_active from public.company where id = e1) then raise exception 'A01b 1: no queda activa'; end if;
  select count(*) into v_n from public.conta_empresa_activada where company_id = e1 and account_id = v_cuenta;
  if v_n <> 1 then raise exception 'A01b 1: % registros de activación', v_n; end if;
  r := public.conta_activar_empresa(e1);
  if not (r ->> 'ya')::boolean then raise exception 'A01b 1: la segunda vez no dice «ya»'; end if;
  select count(*) into v_n from public.conta_empresa_activada where company_id = e1;
  if v_n <> 1 then raise exception 'A01b 1: la segunda vez deja otro registro'; end if;

  -- 2 · Aún importándose
  begin
    perform public.conta_activar_empresa(e2);
    raise exception 'A01b 2: se activó una que se está importando';
  exception when object_not_in_prerequisite_state then get stacked diagnostics v_msg = message_text;
    if v_msg not like '%aún se está importando%' then raise exception 'A01b 2: frase %', v_msg; end if;
  end;
  if (select is_active from public.company where id = e2) then raise exception 'A01b 2: quedó activa'; end if;

  -- 3 · La importación falló
  begin
    perform public.conta_activar_empresa(e3);
    raise exception 'A01b 3: se activó una cuya importación falló';
  exception when object_not_in_prerequisite_state then get stacked diagnostics v_msg = message_text;
    if v_msg not like 'La importación de % falló%' then raise exception 'A01b 3: frase %', v_msg; end if;
  end;

  -- 4 · Una que no existe
  begin
    perform public.conta_activar_empresa(gen_random_uuid());
    raise exception 'A01b 4: activó una que no existe';
  exception when no_data_found then null;
  end;
  raise notice 'A01b · Activar empresa: todo bien.';
end $$;
rollback;
