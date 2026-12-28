-- supabase/staging/sql/20261228_4y92tj_nominas_cegid_permiso_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T2000 (LAB3k · las nóminas de una empresa con su cuenta, solo con permiso del cliente) y de su vuelta atrás.
-- Necesita la 20261228T1900 de esta rama y la de kw505m. En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LAB3k: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select position('_lab_cegid_permiso' in prosrc) > 0 as ya_esta from pg_proc where oid = 'public._lab_nominas_cegid_cuenta(uuid,uuid)'::regprocedure \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T2000_4y92tj_nominas_cegid_permiso.down.sql
\endif
create temp table antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261228T2000_4y92tj_nominas_cegid_permiso.sql
\i supabase/vuelta-atras/20261228T2000_4y92tj_nominas_cegid_permiso.down.sql
create temp table despues on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
do $$ begin
  if exists ((select * from antes except select * from despues) union all (select * from despues except select * from antes)) then raise exception 'LAB3k: la vuelta atrás no lo deja como estaba'; end if;
end $$;
\i supabase/migrations/20261228T2000_4y92tj_nominas_cegid_permiso.sql
\i supabase/migrations/20261228T2000_4y92tj_nominas_cegid_permiso.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3d410000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA LAB3k · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB3k', 'prueba-lab3k', 'sumied'), (pg_temp.i('a1'), 'Cliente Inventado Con Cuenta', 'prueba-lab3k-1', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c0'), pg_temp.i('a0'), 'Empresa Del Despacho Inventada, S.L.', 'B00000111', true), (pg_temp.i('c1'), pg_temp.i('a1'), 'Empresa Con Cuenta Inventada, S.L.', 'B00000222', true);
insert into public.employees (id, account_id, company_id, name, dni) values (pg_temp.i('10'), pg_temp.i('a0'), pg_temp.i('c0'), 'Persona Inventada Cero', '00000007F'),
  (pg_temp.i('11'), pg_temp.i('a1'), pg_temp.i('c1'), 'Persona Inventada Uno', '00000001R');
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (pg_temp.i('a0'), '9200', pg_temp.i('c0')), (pg_temp.i('a0'), '9201', pg_temp.i('c1'));
insert into public.account_connector (account_id, connector_id, scope) select pg_temp.i('a0'), c.id, 'account' from public.connector c where c.code = 'erp10_laboral';

delete from public.company_tax_presenter where company_id = pg_temp.i('c1');
select pg_temp.igual('sin permiso, solo la del despacho', public._lab_nominas_cegid_pedir(pg_temp.i('a0'))::text, '1');
insert into public.company_tax_presenter (company_id, account_id, mode, advisor_account_id, advisor_basis, consented_by, consented_by_name, consented_at)
  values (pg_temp.i('c1'), pg_temp.i('a1'), 'advisor', pg_temp.i('a0'), 'social_collaborator', pg_temp.i('e1'), 'Persona Inventada', now());
select pg_temp.igual('con permiso, las dos', public._lab_nominas_cegid_pedir(pg_temp.i('a0'))::text, '2');
select public._lab_nominas_cegid_indice(pg_temp.i('c1'), 1, '[{"anio": 2024, "mes": 5, "nominas": 1}]');
create temp table f on commit drop as select '[{"trabajador": 7, "contrato": 1, "recibo": 1, "liquidacion": false, "nif": "00000001R", "liquido": 100}]'::jsonb as filas;
select public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2024, 5, filas) is not null from f;
select pg_temp.igual('guardada en su cuenta', (select account_id::text from public.lab_nomina_cegid where company_id = pg_temp.i('c1')), pg_temp.i('a1')::text);
-- Lo retira a mitad: ni se pide ni se guarda, y lo que había se queda.
update public.company_tax_presenter set revoked_at = now(), revoked_by = pg_temp.i('e1') where company_id = pg_temp.i('c1');
select pg_temp.igual('retirado, no se pide', public._lab_nominas_cegid_pedir(pg_temp.i('a0'), pg_temp.i('c1'))::text, '0');
select pg_temp.igual('ni sale en la cola', (select count(*)::text from public._lab_nominas_cegid_cola(true) where company_id = pg_temp.i('c1')), '0');
do $$ begin
  perform public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2024, 5, (select filas from f));
  raise exception 'PRUEBA LAB3k: guarda sin permiso';
exception when sqlstate 'P0001' then if sqlerrm not like 'LAB3j:%' then raise; end if; end $$;
select public._lab_nominas_cegid_indice(pg_temp.i('c1'), 1, '[{"anio": 2024, "mes": 5, "nominas": 1}]');
select pg_temp.igual('lo guardado sigue en su cuenta', (select account_id::text from public.lab_nomina_cegid where company_id = pg_temp.i('c1')), pg_temp.i('a1')::text);
\echo PRUEBA LAB3k: todo bien
rollback;
