-- supabase/staging/sql/20261230_lfbg0u_qbo_soltar_ocho_emitidas_prueba.sql
--
-- Soltar los ocho envíos de QBO: sin la empresa no hace nada; con una factura cambiada, para sin tocar nada; suelta solo los parados; dos veces da lo mismo; y la vuelta
-- atrás los deja parados. Todo inventado (menos los identificadores, que son los de la migración), en ROLLBACK. sin usuario: lo aplica la tanda.
begin;
\i supabase/migrations/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.sql
do $$
declare a uuid := gen_random_uuid(); e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; r record; i uuid; j uuid; k int := 0;
begin
  if exists (select 1 from public.company where id = e) then raise exception 'Ocho · 0: aquí ya está la empresa: esta prueba no vale'; end if;
  perform set_config('session_replication_role', 'replica', true);  -- solo hacen falta las filas
  insert into public.accounts (id, name, slug) values (a, 'Cuenta inventada', 'ocho-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Inventada Prueba', 'B00000001');
  for r in select * from (values ('e8c7752b-42b7-4080-943b-8631e711b9c8'::uuid, '2026/1/3150', 242.00, 'no_pudo', 3, 'sola'), ('971f5ada-fbef-46d2-b74b-9a808966957f', '2026/1/3159', 375.10, 'no_pudo', 4, 'sola'),
      ('a7a7b2b3-e179-4602-86d3-f5e06bbc764e', '2026/1/3162', 88.70, 'no_pudo', 3, 'sola'), ('f05c3445-c1cc-4463-af91-b4478664061f', '2026/1/3168', 183.50, 'no_pudo', 3, 'sola'),
      ('7c471953-29f1-4949-9dca-e7315e115e31', '2026/1/3173', 60.50, 'no_pudo', 3, 'sola'), ('6251b626-7f57-44e1-82d9-cd9b8796aff7', '2026/1/3178', 60.50, 'no_pudo', 3, 'sola'),
      ('0e7d637f-b508-4717-9b08-574552cce6c4', '2026/1/3181', 48.40, 'no_pudo', 3, 'sola'), ('99658099-0229-443a-81c5-6f9f485ec753', '2026/3/157', 24.21 /* cambiada */, 'en_erp10', 4, 'sola'),
      ('aaaaaaaa-0000-4000-8000-00000000000a', '2026/1/9999', 10, 'no_pudo', 3, 'sola')) t(envio, numero, total, estado, intentos, como) loop
    i := gen_random_uuid(); j := gen_random_uuid(); k := k + 1;
    insert into public.customer_invoice (id, account_id, company_id, status, fiscal_year, series_code, number, number_text, issue_date, issued_at, customer, base, tax, total, origin)
      values (i, a, e, 'emitida', 2026, '1', 9000 + k, r.numero, '2026-12-29', now(), '{}', r.total, 0, r.total, 'a_mano');
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, status, validated_at, hash, chain_seq)
    values (j, a, e, gen_random_uuid(), 1, k, '2026-12-29', 'prueba', 'customer_invoice', i, 'validado', now(), 'x' || k, k);
    insert into public.conta_erp10_envio (id, account_id, company_id, entry_id, clase, estado, intentos, como, motivo, erp10_documento, cambiado_en)
    values (r.envio, a, e, j, 'emitida', r.estado, r.intentos, r.como, 'Signal timed out.', case when r.estado = 'en_erp10' then 77 end, now() - interval '3 hours');
  end loop;
  perform set_config('session_replication_role', 'origin', true);
end $$;
\set ON_ERROR_STOP off
savepoint cambiada;
\i supabase/migrations/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.sql
\set ha_parado :ERROR
rollback to savepoint cambiada;
\set ON_ERROR_STOP on
\if :ha_parado
\else
  do $$ begin raise exception 'Ocho · 1: con una factura cambiada no ha parado'; end $$;
\endif
do $$ begin
  perform set_config('session_replication_role', 'replica', true);
  update public.customer_invoice set total = 24.20 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number_text = '2026/3/157';
  perform set_config('session_replication_role', 'origin', true);
end $$;
create temp table antes on commit drop as select id, to_jsonb(v) f from public.conta_erp10_envio v where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
\i supabase/migrations/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.sql
do $$ begin
  if (select count(*) from public.conta_erp10_envio where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'no_pudo' and intentos = 1 and como = 'sola' and cambiado_en < now() - interval '5 minutes') <> 7 then
    raise exception 'Ocho · 2: tenían que quedar siete sueltos (el octavo ya entró)'; end if;
  if exists (select 1 from public.conta_erp10_envio v join antes b using (id) where v.id in ('99658099-0229-443a-81c5-6f9f485ec753', 'aaaaaaaa-0000-4000-8000-00000000000a') and to_jsonb(v) <> b.f) then
    raise exception 'Ocho · 3: ha tocado el que ya entró o uno que no es de los ocho'; end if;
end $$;
drop table _ocho;
create temp table una on commit drop as select id, to_jsonb(v) f from public.conta_erp10_envio v where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
\i supabase/migrations/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.sql
do $$ begin
  if exists (select 1 from public.conta_erp10_envio v join una b using (id) where to_jsonb(v) <> b.f) then raise exception 'Ocho · 3b: la segunda pasada cambia algo'; end if;
end $$;
\i supabase/vuelta-atras/20261230T0045_lfbg0u_qbo_soltar_ocho_emitidas.down.sql
do $$ begin
  if exists (select 1 from public.conta_erp10_envio where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'no_pudo' and intentos < 3) then raise exception 'Ocho · 4: la vuelta atrás deja alguno suelto'; end if;
  raise notice 'Ocho: todo bien';
end $$;
rollback;
