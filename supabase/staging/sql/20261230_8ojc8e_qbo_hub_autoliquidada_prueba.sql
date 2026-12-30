-- supabase/staging/sql/20261230_8ojc8e_qbo_hub_autoliquidada_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261230T0930 (QBO · el asiento 2/26, con su inversión del sujeto pasivo) y de su vuelta atrás, con \i dentro de la transacción
-- y ROLLBACK: staging no cambia. La 0930 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la empresa con esos ids y, en
-- ellas, todo INVENTADO (T11), con el número del asiento y los importes medidos en producción el 30/12.
--   1. Sin la empresa de QBO, no hace nada.
--   2. Las guardas: PARA sin tocar nada con otro importe, con el envío ya pedido, con la cadena rota y con el 303 presentado.
--   3. La 0930: el asiento, el libro, la factura, el envío y el 303; y lo demás, sin tocar.
--   4. Otra vez: PARA.
--   5. La vuelta atrás: PARA si ya ha salido a ERP10; y, si no, todo como en el paso 0.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA 8ojc8e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
\i supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_8ojc8e_hub) then raise exception 'PRUEBA 8ojc8e · 1: sin la empresa de QBO ha tocado algo.'; end if;
  raise notice 'PRUEBA 8ojc8e · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_8ojc8e_hub;

-- 0 · Preparar (sin disparadores ni claves ajenas): el 2/26 y, antes y después de él, dos compras corrientes. -----------------
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_as constant uuid := '709c6ad6-3d2a-437f-842d-dac38f1dbad3';
  v_f uuid := gen_random_uuid(); v_s uuid := gen_random_uuid(); v_p uuid := gen_random_uuid(); c629 uuid := gen_random_uuid(); c472 uuid := gen_random_uuid(); c477 uuid := gen_random_uuid(); c400 uuid := gen_random_uuid();
  v_21 uuid; r record; v_prev text; v_id uuid; v_inv uuid;
begin
  select id into v_21 from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba 8ojc8e', 'prueba-8ojc8e-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba 8ojc8e', 'Gestoría 8ojc8e', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_f, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.supplier (id, account_id, name, tax_id, country_code) values (v_s, v_acc, 'Proveedor Inventado', 'B00000010', 'ES');
  insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Proveedor Inventado', 'B00000010');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c629, v_acc, v_e, 'pymes', '62900003', '629', 'Otros servicios', 'own', 'manual'), (c472, v_acc, v_e, 'pymes', '47200021', '472', 'IVA soportado 21 %', 'own', 'manual'),
    (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'), (c400, v_acc, v_e, 'pymes', '40000017', '400', 'Proveedor Inventado', 'own', 'manual');
  for r in select * from (values (25, date '2026-12-03', 100.00, 21.00), (26, date '2026-12-04', 300.00, 0.00), (27, date '2026-12-05', 50.00, 10.50)) x(num, dia, base, cuota) loop
    v_id := case when r.num = 26 then v_as else gen_random_uuid() end; v_inv := gen_random_uuid();
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, document_ref, party_id, status, validated_at, validated_by_name, chain_seq, hash)
    values (v_id, v_acc, v_e, v_f, 2, r.num, r.dia, 'Factura inventada ' || r.num, 'supplier_invoice', v_inv, 'F-' || r.num, v_p, 'validado', now(), 'Prueba 8ojc8e', r.num, 'x');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, tax_rate_id, tax_base, vat_book, vat_deductible, party_id)
    select v_acc, v_e, v_id, 1, c629, r.base, 0, null::uuid, null::numeric, null, null, null::uuid
    union all select v_acc, v_e, v_id, 2, c472, r.cuota, 0, v_21, r.base, 'received', 'yes', null where r.cuota > 0
    union all select v_acc, v_e, v_id, case when r.cuota > 0 then 3 else 2 end, c400, 0, r.base + r.cuota, null, null, null, null, v_p;
    insert into public.supplier_invoice (id, code, account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, journal_entry_id, needs_review, created_at)
    values (v_inv, 'OJ-' || r.num, v_acc, v_e, v_s, 'F-' || r.num, r.dia, 'pagada', 'ocr', r.base, r.cuota, r.base + r.cuota, v_id, false, timestamptz '2026-12-22 23:47+00');
    perform public.conta_vat_book_desde_asiento(v_id);
  end loop;
  insert into public.conta_erp10_envio (id, account_id, company_id, entry_id, clase, estado, como, intentos, motivo, codigo_erp10)
  values ('3e314b08-44a3-4310-9895-093860aadcbd', v_acc, v_e, v_as, 'asiento', 'no_pudo', 'excel', 1, 'Es una factura y no tiene su registro de IVA: no sale hasta que lo tenga.', '1000');
  for r in select e.id from public.journal_entry e where e.company_id = v_e order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg((to_jsonb(i) - 'updated_at')::text, ';' order by i.id) from public.supplier_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg((to_jsonb(e) - 'updated_at')::text, ';' order by e.id) from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(l)::text, ';' order by l.id) from public.journal_line l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(v)::text, ';' order by v.id) from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(v)::text, ';' order by v.id) from public.conta_erp10_envio v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _h on commit drop as select pg_temp.huella() h;

-- 2 · Las guardas: PARA (arriba, su error) sin tocar nada. Si no para, la división por cero corta la prueba. --------------------
savepoint guarda;
update public.supplier_invoice set grand_total = 300.01 where journal_entry_id = '709c6ad6-3d2a-437f-842d-dac38f1dbad3';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 8ojc8e · 2: la factura con otro importe: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
update public.conta_erp10_envio set alta_pedida_en = now() where id = '3e314b08-44a3-4310-9895-093860aadcbd';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 8ojc8e · 2: con el alta ya pedida en ERP10: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Cambiado sin encadenar' where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number = 25;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 8ojc8e · 2: la cadena rota: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2026-10-01' then '{"periodo":"4T"}'::jsonb end $f$;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 8ojc8e · 2: el 303 del 4T, presentado: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA 8ojc8e · 2: las guardas han dejado algo cambiado.'; end if;
end $$;

-- 3 · La 0930. --------------------------------------------------------------------------------------------------------------
create temp table _303 on commit drop as select public.conta_impuesto_303_desde_libro('58e574ec-012a-4483-9f5b-3501cc023ba4', 2026, '4T') x;
\i supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_as constant uuid := '709c6ad6-3d2a-437f-842d-dac38f1dbad3'; v text; x jsonb;
begin
  select string_agg(l.position || ':' || c.code || ':' || l.debit || ':' || l.credit || ':' || coalesce(t.code, '-') || ':' || coalesce(l.tax_base::text, '-'), ' ' order by l.position) into v
    from public.journal_line l join public.company_account c on c.id = l.company_account_id left join public.tax_rate t on t.id = l.tax_rate_id where l.entry_id = v_as;
  if v <> '1:62900003:300.00:0.00:-:- 2:47200021:63.00:0.00:isp:300.00 3:47700021:0.00:63.00:-:- 4:40000017:0.00:300.00:-:-' then raise exception 'PRUEBA 8ojc8e · 3: el asiento no ha quedado bien: %', v; end if;
  x := public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');
  if (x->'casillas'->>'12')::numeric <> 300 or (x->'casillas'->>'13')::numeric <> 63 or (x->'casillas'->>'29')::numeric <> 94.50 or (x->>'46')::numeric <> (select (z.x->>'46')::numeric from _303 z) then
    raise exception 'PRUEBA 8ojc8e · 3: el 303 del 4T no sale bien: %', x; end if;
  if (select vat_operation from public.supplier_invoice where journal_entry_id = v_as) <> 'isp_interior' then raise exception 'PRUEBA 8ojc8e · 3: la factura no dice su operación.'; end if;
  if (select clase || ':' || estado || ':' || como from public.conta_erp10_envio where entry_id = v_as) <> 'recibida:no_pudo:excel' then raise exception 'PRUEBA 8ojc8e · 3: el envío tiene que seguir parado, como recibida.'; end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA 8ojc8e · 3: la cadena no cuadra.'; end if;
  if (select count(*) from pg_trigger where tgname in ('trg_journal_entry_inalterable', 'trg_journal_line_inalterable') and tgenabled = 'O') <> 2 then raise exception 'PRUEBA 8ojc8e · 3: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA 8ojc8e · 3: el asiento, el libro, la factura, el envío y el 303, bien; la cadena, entera.';
end $$;

-- 4 · Otra vez. -------------------------------------------------------------------------------------------------------------
create temp table _h2 on commit drop as select pg_temp.huella() h;
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 8ojc8e · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin if pg_temp.huella() <> (select h from _h2) then raise exception 'PRUEBA 8ojc8e · 4: la segunda vez ha cambiado algo.'; end if; end $$;

-- 5 · La vuelta atrás. -------------------------------------------------------------------------------------------------------
savepoint guarda;
update public.conta_erp10_envio set alta_pedida_en = now() where id = '3e314b08-44a3-4310-9895-093860aadcbd';
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261230T0930_8ojc8e_qbo_hub_autoliquidada.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 8ojc8e · 5: si ya ha salido a ERP10: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
\i supabase/vuelta-atras/20261230T0930_8ojc8e_qbo_hub_autoliquidada.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_8ojc8e_hub') is not null then raise exception 'PRUEBA 8ojc8e · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA 8ojc8e · 5: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA 8ojc8e · 5: vuelta atrás: todo como antes y sin la tabla de respaldo.';
end $$;

rollback;
