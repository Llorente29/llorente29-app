-- supabase/staging/sql/20261222_ca48ee_alta_territorio_por_cp_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con datos INVENTADOS (T11). Prueba de 20261222T2350_ca48ee_alta_territorio_por_cp.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA territorio: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261222T2350_ca48ee_alta_territorio_por_cp.sql
\i supabase/migrations/20261222T2350_ca48ee_alta_territorio_por_cp.sql
do $$
declare v_a constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_p uuid; v text;
begin
  insert into public.party (account_id, name, tax_id) values (v_a, 'PRUEBA TERRITORIO', 'X0009471Z') returning id into v_p;
  insert into public.customer_fiscal (party_id, account_id, fiscal_postal_code) values (v_p, v_a, '28001') on conflict (party_id) do update set fiscal_postal_code = '28001';
  insert into public.conta_despacho_empresa (account_id, codigo, party_id, origen) values (v_a, '9471', v_p, 'erp10');
  select string_agg(fuente || ' ' || cp, ', ') into v from public.conta_alta_erp10_codigos_postales(v_a, '9471', 'x-0009471-z');
  if v is distinct from 'ficha del cliente 28001' then raise exception 'por NIF debía dar su CP: %', v; end if;
  select string_agg(fuente || ' ' || cp, ', ') into v from public.conta_alta_erp10_codigos_postales(v_a, '09471', null);
  if v is distinct from 'ficha del cliente 28001' then raise exception 'sin NIF, por su ficha enlazada: %', v; end if;
  if exists (select 1 from public.conta_alta_erp10_codigos_postales(gen_random_uuid(), '9471', 'X0009471Z')) then raise exception 'otra cuenta no debía ver nada.'; end if;
  update public.customer_fiscal set fiscal_postal_code = '99999' where party_id = v_p;
  if exists (select 1 from public.conta_alta_erp10_codigos_postales(v_a, '9471', 'X0009471Z')) then raise exception 'un CP que no existe no vale.'; end if;
  if has_function_privilege('authenticated', 'public.conta_alta_erp10_codigos_postales(uuid,text,text)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_alta_erp10_codigos_postales(uuid,text,text)', 'execute') then raise exception 'permisos mal.'; end if;
end $$;
\i supabase/vuelta-atras/20261222T2350_ca48ee_alta_territorio_por_cp.down.sql
do $$ begin if to_regprocedure('public.conta_alta_erp10_codigos_postales(uuid,text,text)') is not null then raise exception 'la vuelta atrás no la quita.'; end if; end $$;
select 'PRUEBA territorio por CP: bien' as resultado;
rollback;
