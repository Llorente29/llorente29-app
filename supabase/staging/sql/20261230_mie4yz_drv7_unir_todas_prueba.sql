-- supabase/staging/sql/20261230_mie4yz_drv7_unir_todas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261230T1700 (DRV7 · la unión con Cegid en todas las sociedades traídas, y cada hora) y de su vuelta atrás. Todo en una transacción con ROLLBACK.
-- Todo inventado. La regla de cuándo se unen se prueba en la de la DRV5; aquí, a qué empresas llega. sin usuario: son funciones internas, solo del servicio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DRV7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261230T1500_mie4yz_drv5_unir_a_cegid.sql
\i supabase/migrations/20261230T1700_mie4yz_drv7_unir_todas.sql
\i supabase/migrations/20261230T1700_mie4yz_drv7_unir_todas.sql
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('7a0d7000-0000-4000-8000-0000000000a0', 'Gestoría de Prueba DRV7', 'prueba-drv7');
-- B y C son sociedades traídas de Cegid; D no lo es; E lo es y ya no está activa.
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  ('7a0d7000-0000-4000-8000-0000000000b0', '7a0d7000-0000-4000-8000-0000000000a0', 'Zapatos Ficticios D, S.L.', 'B00000034', true),
  ('7a0d7000-0000-4000-8000-0000000000c0', '7a0d7000-0000-4000-8000-0000000000a0', 'Zapatos Ficticios E, S.L.', 'B00000042', true),
  ('7a0d7000-0000-4000-8000-0000000000d0', '7a0d7000-0000-4000-8000-0000000000a0', 'Zapatos Ficticios F, S.L.', 'B00000059', true),
  ('7a0d7000-0000-4000-8000-0000000000e0', '7a0d7000-0000-4000-8000-0000000000a0', 'Zapatos Ficticios G, S.L.', 'B00000067', false);
insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type, delivers_goods) values
  ('7a0d7000-0000-4000-8000-000000000001', '7a0d7000-0000-4000-8000-0000000000a0', 'Gestiones Imaginarias, S.L.', 'B00000018', 'ES', 'nif_es', false);
insert into public.conta_alta_sociedad (account_id, company_id, codigo, orden, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto)
select '7a0d7000-0000-4000-8000-0000000000a0', ('7a0d7000-0000-4000-8000-0000000000' || x)::uuid, (99000 + row_number() over ())::text, row_number() over (), '2026-10-01', '{2026}', gen_random_uuid(), 'Persona inventada', 'prueba' from unnest(array['b0', 'c0', 'e0']) x;
create temp table _f (k text primary key, id uuid);
-- En cada empresa, una compra traída de Cegid y la misma leída de su papel.
do $$
declare a constant uuid := '7a0d7000-0000-4000-8000-0000000000a0'; x text; e uuid; i uuid; l uuid; j uuid; n int := 0;
begin
  foreach x in array array['b0', 'c0', 'd0', 'e0'] loop
    n := n + 1; e := ('7a0d7000-0000-4000-8000-0000000000' || x)::uuid; i := gen_random_uuid(); l := gen_random_uuid(); j := gen_random_uuid();
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, status, source_type, source_id, external_program, external_series, external_number, validated_at, hash, chain_seq)
    values (j, a, e, gen_random_uuid(), '2', n, '2026-11-10', 'compra inventada', 'validado', 'migrated', i, 'erp10', '3', n, now(), 'h' || j, n);
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, doc_kind, tax_base_total, tax_total, grand_total, status, source, journal_entry_id, raw_document_url) values
      (i, a, e, '7a0d7000-0000-4000-8000-000000000001', (1326 + n)::text, '2026-11-10', 'invoice', 121, 0, 121, 'aprobada', 'traida', j, null),
      (l, a, e, '7a0d7000-0000-4000-8000-000000000001', 'F-' || (1326 + n), '2026-11-10', 'invoice', 121, 0, 121, 'en_revision', 'ocr', null, 'x/' || x || '.pdf');
    insert into _f values ('C' || x, i), ('L' || x, l);
  end loop;
end $$;
set local session_replication_role = origin;   -- desde aquí, con sus disparadores
create temp table _antes as select f.k, to_jsonb(v) - 'updated_at' j from _f f join public.supplier_invoice v on v.id = f.id;
do $$
declare n int;
begin
  n := public._conta_recibidas_unir_a_cegid_todas();
  if n <> 2 then raise exception 'PRUEBA DRV7 · une % y son 2.', n; end if;
  if (select string_agg(f.k, ' ' order by f.k) from _f f join public.supplier_invoice v on v.id = f.id where v.status = 'descartada') is distinct from 'Lb0 Lc0' then
    raise exception 'PRUEBA DRV7 · tenían que apartarse las leídas de las dos sociedades traídas y activas, y ninguna más.'; end if;
  if public._conta_recibidas_unir_a_cegid_todas() <> 0 then raise exception 'PRUEBA DRV7 · la segunda pasada une algo más.'; end if;
  if has_function_privilege('authenticated', 'public._conta_recibidas_unir_a_cegid_todas()', 'execute') then raise exception 'PRUEBA DRV7 · la puede llamar cualquiera.'; end if;
  raise notice 'PRUEBA DRV7: une las de las dos sociedades traídas y activas.';
end $$;
\i supabase/vuelta-atras/20261230T1700_mie4yz_drv7_unir_todas.down.sql
do $$ begin
  if exists (select 1 from _antes a join _f f on f.k = a.k join public.supplier_invoice v on v.id = f.id where to_jsonb(v) - 'updated_at' <> a.j) then raise exception 'PRUEBA DRV7 · la vuelta atrás no lo deja como estaba.'; end if;
  if exists (select 1 from public.document_activity where account_id = '7a0d7000-0000-4000-8000-0000000000a0' and detail ->> 'clase' = 'unida_a_cegid') then raise exception 'PRUEBA DRV7 · quedan apuntes.'; end if;
  if to_regprocedure('public._conta_recibidas_unir_a_cegid_todas()') is not null then raise exception 'PRUEBA DRV7 · queda la función.'; end if;
  if to_regprocedure('public._conta_recibidas_unir_a_cegid(uuid)') is null then raise exception 'PRUEBA DRV7 · se ha llevado la de la DRV5.'; end if;
  raise notice 'PRUEBA DRV7: la vuelta atrás, como estaba.';
end $$;
rollback;
