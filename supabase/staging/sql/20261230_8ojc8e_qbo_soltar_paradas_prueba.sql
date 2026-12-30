-- supabase/staging/sql/20261230_8ojc8e_qbo_soltar_paradas_prueba.sql
--
-- Soltar las paradas de QBO (0931, la primera; 0932, las otras seis): sin la empresa no hacen nada; la 0932 para si la primera no está en ERP10; con un importe cambiado,
-- paran sin tocar nada; sueltan solo lo suyo y lo que sigue parado; dos veces dan lo mismo; y las vueltas atrás las dejan paradas. Todo inventado (menos los
-- identificadores, que son los de las migraciones), en ROLLBACK. sin usuario: lo aplica la tanda.
\set ON_ERROR_STOP 1
begin;
\i supabase/migrations/20261230T0931_8ojc8e_qbo_soltar_la_primera.sql
\i supabase/migrations/20261230T0932_8ojc8e_qbo_soltar_las_seis.sql
set local session_replication_role = replica;
do $$
declare a uuid := gen_random_uuid(); e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; r record; j uuid; c4 uuid := gen_random_uuid(); c43 uuid := gen_random_uuid(); k int := 0;
begin
  if exists (select 1 from public.company where id = e) then raise exception 'Paradas · 0: aquí ya está la empresa: esta prueba no vale'; end if;
  insert into public.accounts (id, name, slug) values (a, 'Cuenta inventada', 'paradas-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Inventada Prueba', 'B00000001');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c4, a, e, 'pymes', '41000018', '410', 'Inventado', 'own', 'manual'), (c43, a, e, 'pymes', '43000001', '430', 'Inventado', 'own', 'manual');
  for r in select * from (values ('ebf4eac2-2a02-466f-a33b-559672fc83c8'::uuid, 2, 51, 'recibida', 281.04), ('cc72eead-0d98-469f-91f8-9c6c2ef29b9e', 2, 52, 'recibida', 304.80),
      ('20dbd1b0-dc7f-4af5-916c-5c19615c52c9', 2, 53, 'recibida', 293.73), ('eba437d5-8361-4bed-9edf-27bf981eb70a', 1, 422, 'emitida', 244.38), ('3e314b08-44a3-4310-9895-093860aadcbd', 2, 26, 'recibida', 300.00),
      ('57d5590a-c6da-488e-b0db-d661c219079b', 2, 34, 'recibida', 152.79), ('399b7471-0f87-48d3-a43b-5183f1a8324b', 1, 442, 'emitida', 1401.41 /* cambiada */),
      ('aaaaaaaa-0000-4000-8000-00000000000a', 2, 99, 'recibida', 10)) t(envio, serie, num, clase, total) loop
    j := gen_random_uuid(); k := k + 1;
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, status, validated_at, hash, chain_seq)
    values (j, a, e, gen_random_uuid(), r.serie, r.num, '2026-12-29', 'prueba', case when r.clase = 'emitida' then 'customer_invoice' else 'supplier_invoice' end, gen_random_uuid(), 'validado', now(), 'x' || k, k);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    values (a, e, j, 1, case when r.clase = 'emitida' then c43 else c4 end, case when r.clase = 'emitida' then r.total else 0 end, case when r.clase = 'emitida' then 0 else r.total end);
    if r.num = 51 then
      insert into public.supplier_invoice (code, account_id, company_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, journal_entry_id, needs_review)
      values ('PA-51', a, e, 'F-51', '2026-10-08', 'pagada', 'ocr', r.total + 1, 0, r.total + 1, j, false);
    end if;
    insert into public.conta_erp10_envio (id, account_id, company_id, entry_id, clase, estado, intentos, como, motivo, cambiado_en)
    values (r.envio, a, e, j, r.clase, 'no_pudo', 1, 'excel', 'Parada.', now() - interval '3 hours');
  end loop;
end $$;
set local session_replication_role = origin;
create or replace function pg_temp.sueltos() returns text language sql as $$
  select coalesce(string_agg(j.series || '/' || j.number, ' ' order by j.series, j.number), '') from public.conta_erp10_envio v join public.journal_entry j on j.id = v.entry_id
   where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.estado = 'no_pudo' and v.como = 'sola' and v.intentos = 1 and v.cambiado_en < now() - interval '5 minutes' $$;

savepoint g;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0931_8ojc8e_qbo_soltar_la_primera.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint g;
select 'Paradas · 1: la primera, con otro importe: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
set local session_replication_role = replica;
update public.supplier_invoice set grand_total = 281.04 where code = 'PA-51' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
set local session_replication_role = origin;
\i supabase/migrations/20261230T0931_8ojc8e_qbo_soltar_la_primera.sql
\i supabase/migrations/20261230T0931_8ojc8e_qbo_soltar_la_primera.sql
do $$ begin if pg_temp.sueltos() <> '2/51' then raise exception 'Paradas · 2: tenía que quedar suelta solo la primera: %', pg_temp.sueltos(); end if; end $$;
savepoint g;
\i supabase/vuelta-atras/20261230T0931_8ojc8e_qbo_soltar_la_primera.down.sql
do $$ begin if pg_temp.sueltos() <> '' or (select como from public.conta_erp10_envio where id = 'ebf4eac2-2a02-466f-a33b-559672fc83c8') <> 'excel' then raise exception 'Paradas · 3: la vuelta atrás de la primera no la para'; end if; end $$;
rollback to savepoint g;

savepoint g;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0932_8ojc8e_qbo_soltar_las_seis.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint g;
select 'Paradas · 4: con la primera sin entrar: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
update public.conta_erp10_envio set estado = 'en_erp10', erp10_documento = 500 where id = 'ebf4eac2-2a02-466f-a33b-559672fc83c8';
savepoint g;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261230T0932_8ojc8e_qbo_soltar_las_seis.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint g;
select 'Paradas · 5: una con otro importe: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
set local session_replication_role = replica;
update public.journal_line set debit = 1401.40 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and debit = 1401.41;
set local session_replication_role = origin;
\i supabase/migrations/20261230T0932_8ojc8e_qbo_soltar_las_seis.sql
do $$ begin
  if pg_temp.sueltos() <> '1/422 1/442 2/26 2/34 2/52 2/53' then raise exception 'Paradas · 6: no son las seis: %', pg_temp.sueltos(); end if;
  if (select count(*) from public.conta_erp10_envio where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and motivo = 'Parada.') <> 1 then raise exception 'Paradas · 6: ha tocado una que no es de estas'; end if;
end $$;
-- Una ya entró: la segunda pasada no la toca, y la vuelta atrás tampoco.
drop table _seis;
update public.conta_erp10_envio set estado = 'en_erp10', erp10_documento = 501 where id = 'cc72eead-0d98-469f-91f8-9c6c2ef29b9e';
\i supabase/migrations/20261230T0932_8ojc8e_qbo_soltar_las_seis.sql
\i supabase/vuelta-atras/20261230T0932_8ojc8e_qbo_soltar_las_seis.down.sql
do $$ begin
  if pg_temp.sueltos() <> '' or (select count(*) from public.conta_erp10_envio where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'en_erp10') <> 2 then raise exception 'Paradas · 7: la vuelta atrás no las deja paradas'; end if;
  raise notice 'Paradas: todo bien';
end $$;
rollback;
