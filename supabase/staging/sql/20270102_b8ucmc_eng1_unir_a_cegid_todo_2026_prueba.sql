-- supabase/staging/sql/20270102_b8ucmc_eng1_unir_a_cegid_todo_2026_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1200 (ENG1 · el documento que llega tarde se une a su apunte, en todo 2026) y de su vuelta atrás. Todo en una transacción con ROLLBACK. Todo inventado.
-- sin usuario: son funciones internas, solo del servicio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ENG1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026.sql
\i supabase/migrations/20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026.sql
set local session_replication_role = replica;

insert into public.accounts (id, name, slug) values ('7a0e1000-0000-4000-8000-0000000000a0', 'Gestoría de Prueba ENG1', 'prueba-eng1');
insert into public.company (id, account_id, legal_name, trade_name, tax_id) values
  ('7a0e1000-0000-4000-8000-0000000000b0', '7a0e1000-0000-4000-8000-0000000000a0', 'Zapatos Ficticios D, S.L.', null, 'B00000034'),
  ('7a0e1000-0000-4000-8000-0000000000c0', '7a0e1000-0000-4000-8000-0000000000a0', 'Zapatos Ficticios E, S.L.', null, 'B00000042');
insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type, delivers_goods) values
  ('7a0e1000-0000-4000-8000-000000000001', '7a0e1000-0000-4000-8000-0000000000a0', 'Gestiones Imaginarias, S.L.', 'B00000018', 'ES', 'nif_es', false),
  ('7a0e1000-0000-4000-8000-000000000002', '7a0e1000-0000-4000-8000-0000000000a0', 'Programas Sueltos, S.L.', 'B00000026', 'ES', 'nif_es', false);

create temp table _f (k text primary key, id uuid);
-- Una compra: «c» traída de Cegid (contabilizada, sin papel); «l» leída (por revisar, con papel).
create function pg_temp.pon(p_k text, p_que text, p_num text, p_f date, p_total numeric, p_prov int, p_emp text default 'b0') returns void language plpgsql as $$
declare a constant uuid := '7a0e1000-0000-4000-8000-0000000000a0'; e uuid := ('7a0e1000-0000-4000-8000-0000000000' || p_emp)::uuid; i uuid := gen_random_uuid(); j uuid;
begin
  if p_que = 'c' then
    j := gen_random_uuid();
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, status, source_type, source_id, external_program, external_series, external_number, validated_at, hash, chain_seq)
    values (j, a, e, gen_random_uuid(), '2', (select count(*) + 1 from _f), p_f, 'compra inventada', 'validado', 'migrated', i, 'erp10', '3', (select count(*) + 1 from _f), now(), 'h' || j, (select count(*) + 1 from _f));
  end if;
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, doc_kind, tax_base_total, tax_total, grand_total, status, source, journal_entry_id, raw_document_url)
  values (i, a, e, ('7a0e1000-0000-4000-8000-00000000000' || p_prov)::uuid, p_num, p_f, 'invoice', p_total, 0, p_total, case p_que when 'c' then 'aprobada' else 'en_revision' end,
          case p_que when 'c' then 'traida' else 'ocr' end, j, case p_que when 'l' then 'x/' || p_k || '.pdf' end);
  insert into _f values (p_k, i);
end $$;
create function pg_temp.par(p text) returns text language sql as $$ select g.k from _f f left join _f g on g.id = public._conta_recibida_en_cegid(f.id) where f.k = p $$;

-- 1 · Por el final del número, aunque el proveedor esté en otra ficha y con días de diferencia.
select pg_temp.pon('C1', 'c', '1326', '2026-11-10', 121.00, 1), pg_temp.pon('L1', 'l', '0(061)/(2026)011326', '2026-11-12', 121.00, 2);
-- 2 · Sin número que sirva: la misma fecha y el mismo N.I.F.
select pg_temp.pon('C2', 'c', '0033', '2026-11-20', 20.00, 1), pg_temp.pon('L2', 'l', 'UQ244000', '2026-11-20', 20.00, 1);
-- 3 · Otro total, otra empresa, más de 7 días o antes de 2026: no. De septiembre, sí.
select pg_temp.pon('C3', 'c', '777', '2026-11-05', 50.00, 1), pg_temp.pon('L3_total', 'l', 'A-777', '2026-11-05', 50.01, 1), pg_temp.pon('L3_empresa', 'l', 'A-777', '2026-11-05', 50.00, 1, 'c0'),
       pg_temp.pon('L3_dias', 'l', 'A-777', '2026-11-13', 50.00, 1);
select pg_temp.pon('C4', 'c', '888', '2026-09-30', 60.00, 1), pg_temp.pon('L4', 'l', 'A-888', '2026-09-30', 60.00, 1);
select pg_temp.pon('C4x', 'c', '889', '2025-12-31', 61.00, 1), pg_temp.pon('L4x', 'l', 'A-889', '2025-12-31', 61.00, 1);
-- 5 · Dos en Cegid que valen, o dos leídas iguales ese día sin número que las distinga: ninguna.
select pg_temp.pon('C5a', 'c', '555', '2026-10-05', 70.00, 1), pg_temp.pon('C5b', 'c', '1555', '2026-10-06', 70.00, 1), pg_temp.pon('L5', 'l', 'F-1555', '2026-10-05', 70.00, 1);
select pg_temp.pon('C6', 'c', '12', '2026-10-15', 4.49, 1), pg_temp.pon('L6a', 'l', 'T-900', '2026-10-15', 4.49, 1), pg_temp.pon('L6b', 'l', 'T-901', '2026-10-15', 4.49, 1);
-- 7 · Lo mismo de otro proveedor, sin número: no. 8 · La que alguien ha dicho que no es repetida: no.
select pg_temp.pon('C7', 'c', '33', '2026-12-01', 19.99, 1), pg_temp.pon('L7', 'l', '010902030771', '2026-12-01', 19.99, 2);
select pg_temp.pon('C8', 'c', '4321', '2026-12-02', 33.00, 1), pg_temp.pon('L8', 'l', 'A-4321', '2026-12-02', 33.00, 1);
update public.supplier_invoice set not_duplicate_confirmed_at = now() where id = (select id from _f where k = 'L8');
-- 9 · La misma factura leída dos veces: el papel es de una, y la otra se queda.
select pg_temp.pon('C9', 'c', '0999', '2026-12-05', 90.00, 1), pg_temp.pon('L9a', 'l', 'A-0999', '2026-12-05', 90.00, 1), pg_temp.pon('L9b', 'l', 'copia 0999', '2026-12-05', 90.00, 1);

set local session_replication_role = origin;   -- desde aquí, con sus disparadores
create temp table _antes as select f.k, to_jsonb(v) - 'updated_at' j from _f f join public.supplier_invoice v on v.id = f.id;
do $$
declare r record; n int;
begin
  for r in select * from (values ('L1', 'C1'), ('L2', 'C2'), ('L3_total', null), ('L3_empresa', null), ('L3_dias', null), ('L4', 'C4'), ('L4x', null), ('L5', null), ('L6a', null), ('L6b', null), ('L7', null), ('L8', null),
                                 ('L9a', 'C9'), ('L9b', 'C9'), ('C1', null)) t(k, sale) loop
    if pg_temp.par(r.k) is distinct from r.sale then raise exception 'PRUEBA ENG1 · % casa con % y tenía que ser %.', r.k, pg_temp.par(r.k), r.sale; end if;
  end loop;
  n := public._conta_recibidas_unir_a_cegid('7a0e1000-0000-4000-8000-0000000000b0');
  if n <> 4 then raise exception 'PRUEBA ENG1 · une % y son 4.', n; end if;
  if public._conta_recibidas_unir_a_cegid('7a0e1000-0000-4000-8000-0000000000b0') <> 0 then raise exception 'PRUEBA ENG1 · la segunda pasada une algo más.'; end if;
  -- La contabilizada se queda igual, con el papel. La leída, apartada con el motivo que entiende la marca de Drive.
  if exists (select 1 from _antes a join _f f on f.k = a.k join public.supplier_invoice v on v.id = f.id where a.k like 'C%' and to_jsonb(v) - 'updated_at' - 'raw_document_url' <> a.j - 'raw_document_url') then
    raise exception 'PRUEBA ENG1 · ha cambiado algo de una contabilizada, además de su papel.'; end if;
  if (select string_agg(f.k || '=' || v.raw_document_url, ' ' order by f.k) from _f f join public.supplier_invoice v on v.id = f.id where f.k like 'C%' and v.raw_document_url is not null)
     not in ('C1=x/L1.pdf C2=x/L2.pdf C4=x/L4.pdf C9=x/L9a.pdf', 'C1=x/L1.pdf C2=x/L2.pdf C4=x/L4.pdf C9=x/L9b.pdf') then raise exception 'PRUEBA ENG1 · los papeles no están donde tenían que estar.'; end if;
  if (select count(*) from _f f join public.supplier_invoice v on v.id = f.id where v.status = 'descartada' and v.status_before_discard = 'en_revision' and v.discard_reason ~ '^Ya está en Cegid: el asiento ') <> 4
    then raise exception 'PRUEBA ENG1 · las leídas no quedan apartadas con su motivo.'; end if;
  if has_function_privilege('authenticated', 'public._conta_recibidas_unir_a_cegid(uuid)', 'execute') then raise exception 'PRUEBA ENG1 · la puede llamar cualquiera.'; end if;
  raise notice 'PRUEBA ENG1: une 4, deja las dudosas y no cambia nada más.';
end $$;

\i supabase/vuelta-atras/20270102T1200_b8ucmc_eng1_unir_a_cegid_todo_2026.down.sql
do $$ begin
  if pg_get_functiondef('public._conta_recibida_en_cegid(uuid)'::regprocedure) !~ '2026-10-01' or pg_get_functiondef('public._conta_recibidas_unir_a_cegid(uuid)'::regprocedure) !~ '2026-10-01'
    then raise exception 'PRUEBA ENG1 · la vuelta atrás no deja la fecha de antes.'; end if;
end $$;
select 'PRUEBA ENG1: bien.' as resultado;
rollback;
