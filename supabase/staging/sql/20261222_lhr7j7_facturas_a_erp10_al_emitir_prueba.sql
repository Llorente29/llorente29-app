-- supabase/staging/sql/20261222_lhr7j7_facturas_a_erp10_al_emitir_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T1700 (ESP1 · cada factura sale a ERP10 al emitirse), con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. Toca public._conta_erp10_factura_frenada y public.conta_erp10_salida_empresa.facturas_al_emitir.
-- En la gestoría del núcleo (semilla K02), todo inventado (T11): cuatro facturas de «Facturar el mes» de diciembre (con PDF,
-- sin PDF, de prueba, y una simplificada), una suelta sin PDF, y un cobro del mes. El mes no cuadra (no hay relación que lo diga).
--   1. Apagado (como llega): nada del mes sale; la suelta sin PDF, sí (como hasta hoy).
--   2. Encendido: sale la factura con PDF y la simplificada; la que no tiene PDF espera, y sale en cuanto lo tiene; la de
--      prueba no sale nunca; el cobro sigue esperando al cuadre; la suelta espera a su PDF.
--   3. Encendido, con el ajuste «las facturas las emite Cegid»: la suelta con PDF sigue frenada; la de Sumied, no.
--   4. Otra empresa, con el suyo apagado, no cambia.
--   5. La vuelta atrás: la función como estaba y sin la columna.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
-- La persona de la gestoría desde el principio: al apuntar una factura de Sumied, la relación del mes se mira con su cuenta.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
\i supabase/migrations/20261222T1700_lhr7j7_facturas_a_erp10_al_emitir.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  v_y uuid; v_430 uuid; v_705 uuid; r record;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  if v_y is null then raise exception 'PRUEBA ESP1: la empresa del núcleo no tiene ejercicio 2026 (semilla K02).'; end if;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99999', 8, '2026-11-01', 'prueba ESP1')
  on conflict (company_id) do update set encendida = true, desde = '2026-11-01';
  if (select facturas_al_emitir from public.conta_erp10_salida_empresa where company_id = emp) then raise exception 'PRUEBA ESP1 · 0: tiene que llegar apagado.'; end if;
  delete from public.conta_erp10_facturas_fuera where company_id = emp;
  insert into public.party (id, account_id, name) values ('e5910000-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba ESP1, S.L.');
  v_430 := public._conta_cobro_cuenta(emp, '43000391', 'Cliente de Prueba ESP1, S.L.', 'prueba ESP1');
  v_705 := public._conta_cobro_cuenta(emp, '70500000', 'Prestaciones de servicios', 'prueba ESP1');
  for r in select * from (values
      (1, 'customer_invoice', 'prueba-esp1/1.pdf'), (2, 'customer_invoice', null), (3, 'customer_invoice', 'prueba-esp1/3.pdf'),
      (4, 'customer_invoice', 'prueba-esp1/4.pdf'), (5, 'customer_invoice', null), (6, 'customer_payment', null)) t(n, origen, pdf) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason) values
      (('e5910000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 1, '2026-12-04', 'ESP1/' || r.n, r.origen, 'propuesto', 'seguro', 'Prueba ESP1');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, ('e5910000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_430, 10, 0, 'ESP1/' || r.n),
      (a, emp, ('e5910000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_705, 0, 10, 'ESP1/' || r.n);
    if r.origen = 'customer_invoice' then
      insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text,
                                           issue_date, party_id, base, tax, total, entry_id, pdf_path) values
        (('e5910000-0000-4000-8000-0000000000c' || r.n)::uuid, a, emp, 'emitida', 'factura', 'automatica', 'ESP1', 2026, r.n, 'ESP1/' || r.n,
         '2026-12-04', 'e5910000-0000-4000-8000-0000000000b1', 10, 0, 10, ('e5910000-0000-4000-8000-0000000000e' || r.n)::uuid, r.pdf);
    end if;
  end loop;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por, prueba) values
    (emp, a, '2026-12', 'ESP1', 391, 'e5910000-0000-4000-8000-0000000000c1', 'prueba ESP1', false),
    (emp, a, '2026-12', 'ESP1', 392, 'e5910000-0000-4000-8000-0000000000c2', 'prueba ESP1', false),
    (emp, a, '2026-12', 'ESP1', 393, 'e5910000-0000-4000-8000-0000000000c3', 'prueba ESP1', true);
  insert into public.conta_qbo_simplificada_emitida (company_id, account_id, clave, mes, invoice_id, cent, pdf_datos, emitida_por) values
    (emp, a, 'mov:esp1', '2026-12', 'e5910000-0000-4000-8000-0000000000c4', 1000, '{}'::jsonb, 'prueba ESP1');
  insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, entry_id) values
    (emp, a, 'cobro:esp1', 'banco', '2026-12-05', 10, 'e5910000-0000-4000-8000-0000000000e6');
end $$;

create function pg_temp.frenadas() returns text language sql as $$
  select string_agg(n::text, ',' order by n) from generate_series(1, 6) n
   where public._conta_erp10_factura_frenada('c0e20000-0000-4000-8000-0000000000e2', ('e5910000-0000-4000-8000-0000000000e' || n)::uuid) $$;
create function pg_temp.espera(p_paso text, p_que text) returns void language plpgsql as $$
begin
  if pg_temp.frenadas() is distinct from p_que then raise exception 'PRUEBA ESP1 · %: frenadas %, y se esperaba %.', p_paso, pg_temp.frenadas(), p_que; end if;
  raise notice 'PRUEBA ESP1 · %: frenadas %. OK', p_paso, coalesce(p_que, 'ninguna');
end $$;

select pg_temp.espera('1 · apagado, todo el mes espera al cuadre y la suelta sale', '1,2,3,4,6');
update public.conta_erp10_salida_empresa set facturas_al_emitir = true where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
select pg_temp.espera('2 · encendido, esperan las que no tienen PDF, la de prueba y el cobro', '2,3,5,6');
update public.customer_invoice set pdf_path = 'prueba-esp1/x.pdf' where id in ('e5910000-0000-4000-8000-0000000000c2', 'e5910000-0000-4000-8000-0000000000c5');
select pg_temp.espera('2 · con su PDF salen; quedan la de prueba y el cobro', '3,6');
insert into public.conta_erp10_facturas_fuera (company_id, account_id, encendido, cambiado_por_nombre)
values ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', true, 'prueba ESP1');
select pg_temp.espera('3 · con las facturas de Cegid fuera, la suelta sigue frenada', '3,5,6');
delete from public.conta_erp10_facturas_fuera where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
update public.conta_erp10_salida_empresa set facturas_al_emitir = (company_id <> 'c0e20000-0000-4000-8000-0000000000e2');
select pg_temp.espera('4 · encendido en las demás empresas y apagado en esta, como en el 1', '1,2,3,4,6');

\i supabase/vuelta-atras/20261222T1700_lhr7j7_facturas_a_erp10_al_emitir.down.sql
select pg_temp.espera('5 · la vuelta atrás, como antes de la tanda', '1,2,3,4,6');
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_salida_empresa' and column_name = 'facturas_al_emitir')
     or strpos((select prosrc from pg_proc where oid = 'public._conta_erp10_factura_frenada(uuid,uuid)'::regprocedure), 'facturas_al_emitir') > 0 then
    raise exception 'PRUEBA ESP1 · 5: la vuelta atrás tiene que quitar la columna y dejar la función como estaba.';
  end if;
  raise notice 'PRUEBA ESP1 · 5: la vuelta atrás, sin la columna y con la función como estaba. OK';
end $$;
rollback;
