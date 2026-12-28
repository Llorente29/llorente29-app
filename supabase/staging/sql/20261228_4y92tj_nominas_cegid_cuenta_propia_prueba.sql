-- supabase/staging/sql/20261228_4y92tj_nominas_cegid_cuenta_propia_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1900 (LAB3j · empresas con su propia cuenta en Sumied) y de su vuelta atrás. Necesita la 20261228T1800.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LAB3j: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select to_regprocedure('public._lab_nominas_cegid_cuenta(uuid, uuid)') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1900_4y92tj_nominas_cegid_cuenta_propia.down.sql
\endif
create temp table antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261228T1900_4y92tj_nominas_cegid_cuenta_propia.sql
\i supabase/vuelta-atras/20261228T1900_4y92tj_nominas_cegid_cuenta_propia.down.sql
create temp table despues on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
do $$ begin
  if exists ((select * from antes except select * from despues) union all (select * from despues except select * from antes)) then raise exception 'LAB3j: la vuelta atrás no lo deja como estaba'; end if;
end $$;
\i supabase/migrations/20261228T1900_4y92tj_nominas_cegid_cuenta_propia.sql
\i supabase/migrations/20261228T1900_4y92tj_nominas_cegid_cuenta_propia.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3d400000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA LAB3j · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
create function pg_temp.cola() returns text language sql as $$ select string_agg(codigo, ',' order by codigo) from public._lab_nominas_cegid_cola(true) where account_id = pg_temp.i('a0') $$;
-- Nada de sociedades ni de trabajadores en marcha: la prueba no depende de lo que haya en staging.
update public.conta_alta_sociedad set estado = 'anulada', reservada_en = null where estado in ('pendiente', 'en_curso');
do $$ begin if to_regclass('public.lab_cegid_vuelta') is not null then update public.lab_cegid_vuelta set turno_en = null; end if; end $$;

-- El despacho, un cliente con su cuenta de Sumied y otro con cuenta de Folvy (sin marca).
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB3j', 'prueba-lab3j', 'sumied'),
  (pg_temp.i('a1'), 'Cliente Inventado Con Cuenta', 'prueba-lab3j-1', 'sumied'), (pg_temp.i('a2'), 'Cliente Inventado De Folvy', 'prueba-lab3j-2', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c0'), pg_temp.i('a0'), 'Empresa Del Despacho Inventada, S.L.', 'B00000111', true), (pg_temp.i('c1'), pg_temp.i('a1'), 'Empresa Con Cuenta Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c2'), pg_temp.i('a2'), 'Empresa De Folvy Inventada, S.L.', 'B00000333', true);
insert into public.employees (id, account_id, company_id, name, dni) values (pg_temp.i('10'), pg_temp.i('a0'), pg_temp.i('c0'), 'Persona Inventada Cero', '00000007F'),
  (pg_temp.i('12'), pg_temp.i('a2'), pg_temp.i('c2'), 'Persona Inventada Dos', '00000012N');
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (pg_temp.i('a0'), '9100', pg_temp.i('c0')), (pg_temp.i('a0'), '9101', pg_temp.i('c1')), (pg_temp.i('a0'), '9102', pg_temp.i('c2'));
insert into public.account_connector (account_id, connector_id, scope) select pg_temp.i('a0'), c.id, 'account' from public.connector c where c.code = 'erp10_laboral';

select pg_temp.igual('sin gente en la del cliente, solo se pide la del despacho', public._lab_nominas_cegid_pedir(pg_temp.i('a0'))::text, '1');
insert into public.employees (id, account_id, company_id, name, dni) values (pg_temp.i('11'), pg_temp.i('a1'), pg_temp.i('c1'), 'Persona Inventada Uno', '00000001R');
select pg_temp.igual('con gente en su cuenta, también la del cliente; la de Folvy no', public._lab_nominas_cegid_pedir(pg_temp.i('a0'))::text, '2');
select pg_temp.igual('en la cola', pg_temp.cola(), '9100,9101');
select pg_temp.igual('la cola es del despacho: suya es la conexión', (select account_id::text from public._lab_nominas_cegid_cola(true) where codigo = '9101'), pg_temp.i('a0')::text);
select pg_temp.igual('la de Folvy, ni por su nombre', public._lab_nominas_cegid_pedir(pg_temp.i('a0'), pg_temp.i('c2'))::text, '0');
select pg_temp.igual('su cuenta no la pide: no tiene la conexión', public._lab_nominas_cegid_pedir(pg_temp.i('a1'))::text, '0');

-- Leerla: el mes es del despacho; la nómina, de la cuenta de la empresa. El NIF que falta se busca allí por su código.
insert into public.lab_persona (employee_id, account_id, company_id, codigo_cegid) values (pg_temp.i('11'), pg_temp.i('a1'), pg_temp.i('c1'), '7')
  on conflict (employee_id) do update set codigo_cegid = excluded.codigo_cegid;
select pg_temp.igual('un mes por leer', public._lab_nominas_cegid_indice(pg_temp.i('c1'), 1, '[{"anio": 2024, "mes": 5, "nominas": 2}]')::text, '1');
select pg_temp.igual('se guarda la suya y se cuenta la otra', (r - 'borrar')::text, '{"leidas": 2, "sin_nif": 0, "guardadas": 1, "sin_persona": 1}') from public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2024, 5,
  '[{"trabajador": 7, "contrato": 1, "recibo": 1, "liquidacion": false, "nif": "", "liquido": 100}, {"trabajador": 8, "contrato": 1, "recibo": 1, "liquidacion": false, "nif": "00000012N", "liquido": 100}]') r;
select pg_temp.igual('la nómina, en la cuenta de la empresa', (select account_id::text || nif from public.lab_nomina_cegid where company_id = pg_temp.i('c1')), pg_temp.i('a1')::text || '00000001R');
select pg_temp.igual('el mes, en la del despacho', (select account_id::text from public.lab_nomina_cegid_mes where company_id = pg_temp.i('c1')), pg_temp.i('a0')::text);
select pg_temp.igual('el estado del despacho la cuenta', (select (e ->> 'nominas') || '/' || (e ->> 'sin_pdf') || '/' || (e ->> 'sin_persona') from public._lab_nominas_cegid_estado(pg_temp.i('a0')) e), '1/1/1');
select pg_temp.igual('la ficha la encuentra', (select count(*)::text from public._lab_nominas_cegid_filas(pg_temp.i('c1'), '00000001R')), '1');
-- Si después entra la otra persona en su cuenta, ese mes se vuelve a leer.
insert into public.employees (id, account_id, company_id, name, dni, created_at) values (pg_temp.i('13'), pg_temp.i('a1'), pg_temp.i('c1'), 'Persona Inventada Tres', '00000012N', now() + interval '1 minute');
select pg_temp.igual('entra quien faltaba: se relee', public._lab_nominas_cegid_indice(pg_temp.i('c1'), 2, '[{"anio": 2024, "mes": 5, "nominas": 2}]')::text, '1');
-- Otro despacho que también la lleve no la lee mientras la lea el primero; si el primero la deja, sí.
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a3'), 'Otro Despacho Inventado', 'prueba-lab3j-3', 'sumied');
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (pg_temp.i('a3'), '55', pg_temp.i('c1'));
insert into public.account_connector (account_id, connector_id, scope) select pg_temp.i('a3'), c.id, 'account' from public.connector c where c.code = 'erp10_laboral';
select pg_temp.igual('la lee otro despacho', public._lab_nominas_cegid_pedir(pg_temp.i('a3'))::text, '0');
select pg_temp.igual('y sigue siendo del primero', (select account_id::text from public.lab_nomina_cegid_empresa where company_id = pg_temp.i('c1')), pg_temp.i('a0')::text);
-- Una nómina guardada en otra cuenta (la empresa ha cambiado de cuenta) pasa a la suya, con su PDF.
update public.lab_nomina_cegid set account_id = pg_temp.i('a0'), pdf_ruta = 'r/x.pdf', pdf_en = now() where company_id = pg_temp.i('c1');
select public._lab_nominas_cegid_indice(pg_temp.i('c1'), 2, '[{"anio": 2024, "mes": 5, "nominas": 2}]');
select pg_temp.igual('va con su empresa', (select account_id::text || ' ' || pdf_ruta from public.lab_nomina_cegid where company_id = pg_temp.i('c1')), pg_temp.i('a1')::text || ' r/x.pdf');
delete from public.conta_despacho_empresa where account_id = pg_temp.i('a0') and company_id = pg_temp.i('c1');
select pg_temp.igual('el primero la deja: la lee el otro', public._lab_nominas_cegid_pedir(pg_temp.i('a3'))::text, '1');

-- La del despacho, como siempre.
select public._lab_nominas_cegid_indice(pg_temp.i('c0'), 1, '[{"anio": 2024, "mes": 5, "nominas": 1}]');
select public._lab_nominas_cegid_guardar(pg_temp.i('c0'), 2024, 5, '[{"trabajador": 1, "contrato": 1, "recibo": 1, "liquidacion": false, "nif": "00000007F", "liquido": 100}]');
select pg_temp.igual('la del despacho, en la suya', (select account_id::text from public.lab_nomina_cegid where company_id = pg_temp.i('c0')), pg_temp.i('a0')::text);
-- Una de Folvy no se guarda ni aunque estuviera en la cola.
insert into public.lab_nomina_cegid_empresa (company_id, account_id) values (pg_temp.i('c2'), pg_temp.i('a0'));
do $$ begin
  perform public._lab_nominas_cegid_guardar(pg_temp.i('c2'), 2024, 5, '[]');
  raise exception 'PRUEBA LAB3j: guarda nóminas en una cuenta sin marca';
exception when sqlstate 'P0001' then if sqlerrm not like 'LAB3j:%' then raise; end if; end $$;
do $$ begin
  if has_function_privilege('authenticated', 'public._lab_nominas_cegid_cuenta(uuid, uuid)', 'execute') or has_function_privilege('authenticated', 'public._lab_nominas_cegid_guardar(uuid, integer, integer, jsonb)', 'execute') then
    raise exception 'PRUEBA LAB3j: una persona puede llamar a lo del servidor'; end if;
end $$;
\echo PRUEBA LAB3j: todo bien
rollback;
