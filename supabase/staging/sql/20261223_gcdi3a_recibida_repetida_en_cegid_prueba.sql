-- supabase/staging/sql/20261223_gcdi3a_recibida_repetida_en_cegid_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T0010 (conta_recibida_repetida mira también el libro de Cegid) y de su vuelta atrás, con \i dentro de
-- la transacción y ROLLBACK: staging no cambia. Una gestoría inventada con un proveedor «ACME SERVICIOS» y tres asientos «migrated» sin factura (en el concepto, un cliente: así llegan los suplidos):
--   A1 15/11, 121,00 en la 400 · A2 15/11, 50,00 · A3 01/12, 121,00 (otro mes)
-- Facturas leídas: F1 15/11 total 121,00 (debe salir repetida con A1) · F2 17/11 total 121,00 (±7 días: también) · F3 15/11 total 99,00 (no)
--                  F4 20/12 total 121,00 (a 19 días de A3: no) · F5 15/11, 121,00, «No es la misma» confirmada (no)
-- Y la vuelta atrás: con la función de antes, ninguna sale repetida.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA gcdi3a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261223T0010_gcdi3a_recibida_repetida_en_cegid.sql
set local session_replication_role = replica;
create temp table _p (k text primary key, v uuid);
do $$
declare
  a constant uuid := 'a9c10000-0000-4000-8000-0000000000a0'; e constant uuid := 'a9c10000-0000-4000-8000-0000000000e0';
  y uuid := gen_random_uuid(); ca uuid := gen_random_uuid(); cg uuid := gen_random_uuid(); s uuid := gen_random_uuid(); j uuid;
  r record; n int := 0;
begin
  insert into public.accounts (id, name, slug) values (a, 'Gestoría de Prueba gcdi3a', 'prueba-gcdi3a');
  insert into public.company (id, account_id) values (e, a);
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (ca, a, e, 'general', '40000001', '400', 'ACME SERVICIOS', 'own', 'manual'), (cg, a, e, 'general', '62900001', '629', 'Gastos', 'own', 'manual');
  insert into public.supplier (id, account_id, name) values (s, a, 'ACME SERVICIOS, S.L.');
  for r in select * from (values ('A1', date '2026-11-15', 121.00, 'h'), ('A2', date '2026-11-15', 50.00, 'h'), ('A3', date '2026-12-01', 121.00, 'h'),
                                 ('A4', date '2026-10-15', 121.00, 'd'), ('A5', date '2026-11-20', 30.00, 'd'), ('A6', date '2026-01-15', 777.00, 'h')) t(k, d, tot, lado) loop
    n := n + 1; j := gen_random_uuid();
    insert into _p values (r.k, j);
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, number, external_program, external_series, external_number, validated_at, hash, chain_seq)
      values (j, a, e, gen_random_uuid(), 2, r.d, '0099-OTRO CLIENTE SL', 'migrated', 'validado', n, 'cegid', '2', (400 + n)::text, now(), 'h' || n, n);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) values
      (a, e, j, 1, cg, case when r.lado = 'h' then r.tot else 0 end, case when r.lado = 'd' then r.tot else 0 end),
      (a, e, j, 2, ca, case when r.lado = 'd' then r.tot else 0 end, case when r.lado = 'h' then r.tot else 0 end);
    if r.k = 'A6' then update public.journal_entry set document_ref = 'X-F9' where id = j; end if;
  end loop;
  for r in select * from (values ('F1', date '2026-11-15', 121.00, false), ('F2', date '2026-11-17', 121.00, false), ('F3', date '2026-11-15', 99.00, false),
                                 ('F4', date '2026-12-20', 121.00, false), ('F5', date '2026-11-15', 121.00, true),
                                 ('F6', date '2026-10-15', 121.00, false), ('F7', date '2026-11-20', -30.00, false), ('F8', date '2026-11-20', 30.00, false),
                                 ('F9', date '2026-02-10', 5.00, false)) t(k, d, tot, conf) loop
    j := gen_random_uuid();
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, grand_total, status, not_duplicate_confirmed_at)
      values (j, a, e, s, 'X-' || r.k, r.d, r.tot, 'en_revision', case when r.conf then now() end);
    insert into _p values (r.k, j);
  end loop;
end $$;

create or replace function pg_temp.q(k text) returns text language sql as $$ select (public.conta_recibida_repetida((select v from _p where _p.k = q.k)))->>'texto' $$;
do $$
declare t text;
begin
  t := pg_temp.q('F1'); if t is null or t not like 'Ya está en Cegid: el asiento 2/401 del 15/11/2026%' then raise exception 'F1 debía salir repetida con A1: %', t; end if;
  t := pg_temp.q('F2'); if t is null or t not like '%2/401%' then raise exception 'F2 (±7 días) debía salir repetida: %', t; end if;
  if pg_temp.q('F3') is not null then raise exception 'F3 (otro total) no debía salir'; end if;
  if pg_temp.q('F4') is not null then raise exception 'F4 (a 19 días de A3) no debía salir: %', pg_temp.q('F4'); end if;
  if pg_temp.q('F5') is not null then raise exception 'F5 (No es la misma) no debía salir'; end if;
  if pg_temp.q('F6') is not null then raise exception 'F6 (el asiento es un pago, debe) no debía salir: %', pg_temp.q('F6'); end if;
  if pg_temp.q('F7') is null then raise exception 'F7 (abono −30 contra el abono de Cegid) debía salir'; end if;
  if pg_temp.q('F8') is not null then raise exception 'F8 (+30 contra un abono) no debía salir'; end if;
  if pg_temp.q('F9') is null then raise exception 'F9 (mismo número de documento a 20 días, otro importe) debía salir'; end if;
  raise notice 'OK · después: F1, F2, F7 y F9 repetidas con el libro de Cegid; F3, F4, F5, F6 y F8 no';
end $$;

-- «No es la misma» con un asiento como «otra»: se anota y F1 deja de salir.
reset session_replication_role;
-- sin usuario en la prueba: la comprobación de cuenta se deja pasar (todo va dentro del ROLLBACK).
create or replace function public.belongs_to_account(p_account_id uuid) returns boolean language sql stable as $f$ select true $f$;
do $$ declare t jsonb; begin
  t := public.conta_recibida_no_es_la_misma((select v from _p where k = 'F1'), (select v from _p where k = 'A1'), 'es de otro mes', 'prueba');
  if pg_temp.q('F1') is not null then raise exception 'F1 sigue saliendo tras «No es la misma»'; end if;
  raise notice 'OK · No es la misma con un asiento: %', t->>'texto';
end $$;
set local session_replication_role = replica;

\i supabase/vuelta-atras/20261223T0010_gcdi3a_recibida_repetida_en_cegid.down.sql
do $$ begin
  if pg_temp.q('F1') is not null then raise exception 'Con la vuelta atrás F1 no debía salir repetida'; end if;
  raise notice 'OK · vuelta atrás: ninguna sale repetida';
end $$;
rollback;
