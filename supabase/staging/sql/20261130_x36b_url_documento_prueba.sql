-- supabase/staging/sql/20261130_x36b_url_documento_prueba.sql
--
-- SOLO STAGING. Prueba del X36b (20261130T2012): el PDF de cada emitida que sale a ERP10, por «Url documento». Todo en
-- una transacción con ROLLBACK. Nombra los objetos que cambian: public.conta_pdf_servir y public.conta_pdf_retirar.
-- En la gestoría del núcleo (semilla K02), con su usuario, todo inventado (T11):
--   1. Una factura emitida con su PDF lleva llave (una sola, aunque se pida dos veces); una sin PDF y una en borrador, no.
--   2. Servir: la llave da el PDF de la factura (su ruta y su nombre) y queda apuntado; una llave que no existe, no.
--   3. Anulada la factura, no se sirve. Retirada la llave (con conta_pdf_retirar, como las de Diez), tampoco.
--   4. La vuelta atrás: servir y retirar de antes, sin lo nuevo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X36b-PDF: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_erp10_pdf_enlaces(uuid,uuid[])') is null then raise exception 'PRUEBA X36b-PDF · 0: falta la 20261130T2012.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_y uuid;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-04' between starts_on and ends_on;
  if v_y is null then raise exception 'PRUEBA X36b-PDF: la empresa del núcleo no tiene ejercicio 2026 (semilla K02).'; end if;
  insert into public.party (id, account_id, name) values ('c0f36b00-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba X36b, S.L.');
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason) values
    ('c0f36b00-0000-4000-8000-0000000000e1', a, emp, v_y, 1, '2026-11-29', 'X36B/1', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36b'),
    ('c0f36b00-0000-4000-8000-0000000000e2', a, emp, v_y, 1, '2026-11-29', 'X36B/2', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36b'),
    ('c0f36b00-0000-4000-8000-0000000000e3', a, emp, v_y, 1, '2026-11-29', 'X36B/3', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36b');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text,
                                       issue_date, party_id, base, tax, total, entry_id, pdf_path) values
    ('c0f36b00-0000-4000-8000-0000000000c1', a, emp, 'emitida', 'factura', 'automatica', 'X36B', 2026, 1, 'X36B/1', '2026-11-29', 'c0f36b00-0000-4000-8000-0000000000b1', 100, 21, 121, 'c0f36b00-0000-4000-8000-0000000000e1', 'prueba-x36b/X36B-1.pdf'),
    ('c0f36b00-0000-4000-8000-0000000000c2', a, emp, 'emitida', 'factura', 'automatica', 'X36B', 2026, 2, 'X36B/2', '2026-11-29', 'c0f36b00-0000-4000-8000-0000000000b1', 100, 21, 121, 'c0f36b00-0000-4000-8000-0000000000e2', null),
    ('c0f36b00-0000-4000-8000-0000000000c3', a, emp, 'borrador', 'factura', 'automatica', 'X36B', 2026, null, null, '2026-11-29', 'c0f36b00-0000-4000-8000-0000000000b1', 100, 21, 121, 'c0f36b00-0000-4000-8000-0000000000e3', 'prueba-x36b/X36B-3.pdf');
end $$;

set local role authenticated;
create temp table _x36b_llave (llave text) on commit drop;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_ids uuid[] := array['c0f36b00-0000-4000-8000-0000000000e1', 'c0f36b00-0000-4000-8000-0000000000e2', 'c0f36b00-0000-4000-8000-0000000000e3']::uuid[];
  n int; l1 text; l2 text;
begin
  select count(*), min(llave) into n, l1 from public.conta_erp10_pdf_enlaces(emp, v_ids);
  if n <> 1 or l1 !~ '^[0-9a-f]{32}$' then raise exception 'PRUEBA X36b-PDF · 1: solo la emitida con PDF lleva llave (% · %).', n, l1; end if;
  select min(llave) into l2 from public.conta_erp10_pdf_enlaces(emp, v_ids);
  if l2 <> l1 then raise exception 'PRUEBA X36b-PDF · 1: pedida otra vez, la misma llave.'; end if;
  insert into _x36b_llave values (l1);
  raise notice 'PRUEBA X36b-PDF · 1: una llave, solo para la emitida con su PDF, y la misma si se pide otra vez.';
end $$;

reset role;
do $$
declare l text := (select llave from _x36b_llave); r record;
begin
  select * into r from public.conta_pdf_servir(l, 'abcdef0123456789');
  if r.resultado <> 'servido' or r.storage_path <> 'prueba-x36b/X36B-1.pdf' or r.file_name <> 'X36B-1.pdf' then raise exception 'PRUEBA X36b-PDF · 2: sirve el PDF de la factura: %', r; end if;
  if (select count(*) from public.conta_pdf_acceso a join public.conta_erp10_pdf_llave k on k.id = a.erp10_llave_id where k.llave = l and a.resultado = 'servido') <> 1
     or (select accesos from public.conta_erp10_pdf_llave where llave = l) <> 1 then
    raise exception 'PRUEBA X36b-PDF · 2: el acceso queda apuntado.';
  end if;
  select * into r from public.conta_pdf_servir(repeat('0', 32), null);
  if r.resultado <> 'no_existe' then raise exception 'PRUEBA X36b-PDF · 2: una llave que no existe no sirve nada.'; end if;
  -- 3 · Anulada, no; y retirada, tampoco.
  -- (una anulada no vuelve atrás: se mira dentro de un bloque que se deshace)
  begin
    update public.customer_invoice set status = 'anulada' where id = 'c0f36b00-0000-4000-8000-0000000000c1';
    raise exception 'x36b_deshacer:%', (select resultado from public.conta_pdf_servir(l, null));
  exception when others then
    if sqlerrm <> 'x36b_deshacer:anulado' then raise exception 'PRUEBA X36b-PDF · 3: anulada la factura, no se sirve (%).', sqlerrm; end if;
  end;
  raise notice 'PRUEBA X36b-PDF · 2: sirve el PDF de su factura y lo apunta; una llave que no existe, no. Anulada, no se sirve.';
end $$;
set local role authenticated;
do $$ begin
  if public.conta_pdf_retirar('c0e20000-0000-4000-8000-0000000000e2', 'c0f36b00-0000-4000-8000-0000000000e1', 'Prueba X36b') <> 1 then
    raise exception 'PRUEBA X36b-PDF · 3: se retira la llave de ese asiento.';
  end if;
end $$;
reset role;
do $$ begin
  if (select resultado from public.conta_pdf_servir((select llave from _x36b_llave), null)) <> 'retirada' then raise exception 'PRUEBA X36b-PDF · 3: retirada, no se sirve.'; end if;
  raise notice 'PRUEBA X36b-PDF · 3: retirada (como las de Diez), no se sirve.';
end $$;

-- 4 · La vuelta atrás (con llaves para: primero se quitan, como haría una persona).
delete from public.conta_pdf_acceso where erp10_llave_id is not null;
delete from public.conta_erp10_pdf_llave;
\i supabase/vuelta-atras/20261130T2012_x36b_url_documento.down.sql
do $$ begin
  if to_regclass('public.conta_erp10_pdf_llave') is not null or to_regprocedure('public.conta_erp10_pdf_enlaces(uuid,uuid[])') is not null
     or strpos(pg_get_functiondef('public.conta_pdf_servir(text,text)'::regprocedure), 'conta_erp10_pdf_llave') > 0
     or exists (select 1 from information_schema.columns where table_name = 'conta_pdf_acceso' and column_name = 'erp10_llave_id') then
    raise exception 'PRUEBA X36b-PDF · 4: la vuelta atrás tiene que dejar servir y retirar de antes, sin lo nuevo.';
  end if;
  raise notice 'PRUEBA X36b-PDF · 4: vuelta atrás: servir y retirar del B01r26, sin la tabla, la columna ni la función nuevas.';
end $$;

rollback;
