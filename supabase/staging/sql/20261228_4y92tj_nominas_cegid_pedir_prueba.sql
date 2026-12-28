-- supabase/staging/sql/20261228_4y92tj_nominas_cegid_pedir_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1600 (LAB3h · pedir ahora las nóminas de Cegid) y de su vuelta atrás. Necesita la 20261228T1300 puesta.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LAB3h: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Ponerla, quitarla y ponerla dos veces: quitada, las funciones y la tabla quedan como estaban.
select to_regprocedure('public._lab_nominas_cegid_pedir(uuid, uuid)') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1600_4y92tj_nominas_cegid_pedir.down.sql
\endif
create temp table antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all select 'columna ' || attname, '' from pg_attribute where attrelid in ('public.lab_nomina_cegid_empresa'::regclass, 'public.lab_nomina_cegid_mes'::regclass) and attnum > 0 and not attisdropped;
\i supabase/migrations/20261228T1600_4y92tj_nominas_cegid_pedir.sql
\i supabase/vuelta-atras/20261228T1600_4y92tj_nominas_cegid_pedir.down.sql
create temp table despues on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all select 'columna ' || attname, '' from pg_attribute where attrelid in ('public.lab_nomina_cegid_empresa'::regclass, 'public.lab_nomina_cegid_mes'::regclass) and attnum > 0 and not attisdropped;
do $$ begin
  if exists ((select * from antes except select * from despues) union all (select * from despues except select * from antes)) then raise exception 'LAB3h: la vuelta atrás no lo deja como estaba'; end if;
end $$;
\i supabase/migrations/20261228T1600_4y92tj_nominas_cegid_pedir.sql
\i supabase/migrations/20261228T1600_4y92tj_nominas_cegid_pedir.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3d3e0000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA LAB3h · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
-- La cola, con la hora de Madrid que toque: con p_ya para no depender del reloj.
create function pg_temp.cola() returns text language sql as $$ select string_agg(codigo || '/' || indice, ',' order by codigo) from public._lab_nominas_cegid_cola(true) where account_id = pg_temp.i('a0') $$;

insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB3h', 'prueba-lab3h', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('a0'), 'Empresa Sin Gente Inventada, S.L.', 'B00000333', true);
insert into public.employees (id, account_id, company_id, name, dni) values
  (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada Uno', '00000007F'), (pg_temp.i('12'), pg_temp.i('a0'), pg_temp.i('c2'), 'Persona Inventada Dos', '00000012N');
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values
  (pg_temp.i('a0'), '9001', pg_temp.i('c1')), (pg_temp.i('a0'), '9002', pg_temp.i('c2')), (pg_temp.i('a0'), '9003', pg_temp.i('c3'));

select pg_temp.igual('sin la conexión no hay nada que pedir', public._lab_nominas_cegid_pedir(pg_temp.i('a0'))::text, '0');
insert into public.account_connector (account_id, connector_id, scope) select pg_temp.i('a0'), c.id, 'account' from public.connector c where c.code = 'erp10_laboral';
select pg_temp.igual('apagado y sin pedir, no hay cola', pg_temp.cola(), null);
select pg_temp.igual('pedir una', public._lab_nominas_cegid_pedir(pg_temp.i('a0'), pg_temp.i('c1'))::text, '1');
select pg_temp.igual('solo esa entra, aunque esté apagado', pg_temp.cola(), '9001/true');
select pg_temp.igual('una sin gente en Sumied no se pide', public._lab_nominas_cegid_pedir(pg_temp.i('a0'), pg_temp.i('c3'))::text, '0');
select pg_temp.igual('la de otro despacho, tampoco', public._lab_nominas_cegid_pedir(pg_temp.i('b0'), pg_temp.i('c1'))::text, '0');
select pg_temp.igual('todas las del despacho', public._lab_nominas_cegid_pedir(pg_temp.i('a0'))::text, '2');
select pg_temp.igual('entran las dos', pg_temp.cola(), '9001/true,9002/true');
select pg_temp.igual('sin p_ya, solo fuera de la noche', (select (count(*) > 0)::text from public._lab_nominas_cegid_cola() where account_id = pg_temp.i('a0')), ((now() at time zone 'Europe/Madrid')::time >= '07:00')::text);
select pg_temp.igual('las dos, pendientes', public._lab_nominas_cegid_estado(pg_temp.i('a0')) ->> 'pendientes', '2');

-- Mientras se leen los trabajadores, las nóminas esperan. La tabla es de otra migración: si no está, se hace una igual para la prueba.
create table if not exists public.lab_cegid_vuelta (turno_en timestamptz);
truncate public.lab_cegid_vuelta;
select pg_temp.igual('sin turno de nadie, se lee', pg_temp.cola(), '9001/true,9002/true');
do $$ begin
  begin
    insert into public.lab_cegid_vuelta (turno_en) values (now());
  exception when others then raise notice 'la tabla de turnos pide más datos: se prueba por la función'; return; end;
  if pg_temp.cola() is not null then raise exception 'PRUEBA LAB3h: no espera a la lectura de trabajadores'; end if;
  update public.lab_cegid_vuelta set turno_en = now() - interval '5 minutes';
  if pg_temp.cola() is null then raise exception 'PRUEBA LAB3h: un turno viejo la deja parada'; end if;
  raise notice 'ok · espera a la lectura de trabajadores';
end $$;

-- Leída después de pedirla: sale de la cola. Volver a pedirla la mete otra vez, sin esperar los siete días.
update public.lab_nomina_cegid_empresa set indice_en = pedida_en + interval '1 second' where company_id = pg_temp.i('c1');
select pg_temp.igual('la leída sale', pg_temp.cola(), '9002/true');
update public.lab_nomina_cegid_empresa set indice_en = now() - interval '1 hour', fallo = 'x', fallo_en = now(), intentos = 3 where company_id = pg_temp.i('c1');
select public._lab_nominas_cegid_pedir(pg_temp.i('a0'), pg_temp.i('c1'));
select pg_temp.igual('volver a pedir la relee y olvida el fallo', pg_temp.cola(), '9001/true,9002/true');
update public.lab_nomina_cegid_empresa set reservada_en = now(), fallo = 'La lectura no llegó a acabar.', fallo_en = now(), intentos = 1 where company_id = pg_temp.i('c1');
select public._lab_nominas_cegid_pedir(pg_temp.i('a0'), pg_temp.i('c1'));
select pg_temp.igual('a la que se está leyendo no se le quita su intento', (select intentos::text from public.lab_nomina_cegid_empresa where company_id = pg_temp.i('c1')), '1');
update public.lab_nomina_cegid_empresa set reservada_en = null, fallo = null, fallo_en = null, intentos = 0, indice_en = now(), pedida_en = now() - interval '1 minute' where account_id = pg_temp.i('a0');

-- Con meses por leer o PDF por pedir sigue en la cola; lo pedido hace más de tres días ya no.
insert into public.lab_nomina_cegid_mes (company_id, anio, mes, account_id, en_cegid) values (pg_temp.i('c1'), 2026, 5, pg_temp.i('a0'), 1);
insert into public.lab_nomina_cegid (account_id, company_id, anio, mes, trabajador, contrato, recibo, nif, pdf_en, pdf_intentos) values
  (pg_temp.i('a0'), pg_temp.i('c2'), 2026, 5, 1, 1, 1, '00000012N', null, 1), (pg_temp.i('a0'), pg_temp.i('c2'), 2026, 4, 1, 1, 1, '00000012N', now(), 1);
select pg_temp.igual('quedan meses o PDF', pg_temp.cola(), '9001/false,9002/false');
select pg_temp.igual('la que tiene meses va antes que la que solo espera un PDF', (select codigo from public._lab_nominas_cegid_cola(true) where account_id = pg_temp.i('a0') limit 1), '9001');
update public.lab_nomina_cegid_empresa set indice_en = now() - interval '5 seconds' where company_id = pg_temp.i('c2');
select pg_temp.igual('aunque se mirase después', (select codigo from public._lab_nominas_cegid_cola(true) where account_id = pg_temp.i('a0') limit 1), '9001');
select pg_temp.igual('el estado', (public._lab_nominas_cegid_estado(pg_temp.i('a0')))::text,
  '{"con_pdf": 1, "nominas": 2, "sin_pdf": 1, "empresas": 2, "con_fallo": 0, "pendientes": 1, "sin_persona": 0, "pdf_por_pedir": 1}');
-- Lo que acaba de fallar espera, en la cola y en lo que falta.
select public._lab_nominas_cegid_mes_fallo(pg_temp.i('c1'), 2026, 5, 'x');
select public._lab_nominas_cegid_pdf(pg_temp.i('c2'), 2026, 5, 1, 1, null, null, 'x');
select pg_temp.igual('recién fallado, no se repite', pg_temp.cola(), null);
select pg_temp.igual('ni se vuelve a pedir su PDF', (public._lab_nominas_cegid_falta(pg_temp.i('c2')) -> 'pdf')::text, '[]');
update public.lab_nomina_cegid_mes set intento_en = now() - interval '61 minutes' where account_id = pg_temp.i('a0');
update public.lab_nomina_cegid set pdf_intento_en = now() - interval '121 minutes' where account_id = pg_temp.i('a0') and pdf_en is null;
select pg_temp.igual('pasada su espera, sí', pg_temp.cola(), '9001/false,9002/false');
update public.lab_nomina_cegid set pdf_intentos = 3 where account_id = pg_temp.i('a0') and pdf_en is null;
select pg_temp.igual('a la tercera, siete días', pg_temp.cola(), '9001/false');
update public.lab_nomina_cegid_empresa set fallo = 'x', fallo_en = now(), intentos = 1 where company_id = pg_temp.i('c1');
select pg_temp.igual('la que falla no deja el botón esperando', (select (e ->> 'pendientes') || '/' || (e ->> 'con_fallo') from public._lab_nominas_cegid_estado(pg_temp.i('a0')) e), '0/1');

-- Al llegar los días de una nómina ya guardada, su PDF se queda; si cambia un importe, no.
update public.lab_nomina_cegid_mes set en_cegid = 1 where company_id = pg_temp.i('c2');
insert into public.lab_nomina_cegid_mes (company_id, anio, mes, account_id, en_cegid) values (pg_temp.i('c2'), 2026, 4, pg_temp.i('a0'), 1);
update public.lab_nomina_cegid set pdf_ruta = 'r/x.pdf', liquido = 100 where company_id = pg_temp.i('c2') and mes = 4;
create function pg_temp.abril(liq numeric, d date) returns text language sql as $$
  select public._lab_nominas_cegid_guardar(pg_temp.i('c2'), 2026, 4, jsonb_build_array(jsonb_build_object('trabajador', 1, 'contrato', 1, 'recibo', 1, 'liquidacion', false, 'nif', '00000012N', 'desde', d, 'hasta', '2026-04-30', 'liquido', liq))) ->> 'borrar' $$;
select pg_temp.igual('llegan los días', pg_temp.abril(100, '2026-04-01'), '[]');
select pg_temp.igual('se guardan, con su PDF', (select desde || ' ' || pdf_ruta from public.lab_nomina_cegid where company_id = pg_temp.i('c2') and mes = 4), '2026-04-01 r/x.pdf');
select pg_temp.igual('si cambian unos días que ya se sabían, es otra', pg_temp.abril(100, '2026-04-02'), '["r/x.pdf"]');
update public.lab_nomina_cegid_empresa set pedida_en = now() - interval '4 days', indice_en = now() - interval '5 days' where account_id = pg_temp.i('a0');
select pg_temp.igual('lo pedido caduca', pg_temp.cola(), null);
do $$ begin
  if has_function_privilege('authenticated', 'public._lab_nominas_cegid_pedir(uuid, uuid)', 'execute') or has_function_privilege('anon', 'public._lab_nominas_cegid_estado(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._lab_nominas_cegid_cola(boolean)', 'execute') then raise exception 'PRUEBA LAB3h: una persona puede llamar a lo del servidor'; end if;
end $$;
\echo PRUEBA LAB3h: todo bien
rollback;
