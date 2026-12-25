-- supabase/staging/sql/20261225_wloerj_frango_dias_parados_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261225T2130 (Frango · los días del TPV parados por la cuenta de un cliente) y de su vuelta atrás, con
-- \i dentro de la transacción y ROLLBACK: staging no cambia. La 2130 solo actúa en la empresa de Frango, que aquí no existe: se le ponen días, clientes y
-- envíos INVENTADOS (T11), sin claves ajenas ni disparadores.
--   1. Vuelven a la cola solo los que toca (sin clientes con NIF, o con la cuenta de todos). Su cobro sigue parado, con su clase.
--   2. Otra vez: no hace nada.
--   3. La vuelta atrás: el que no ha salido vuelve a quedar parado; el que ya está en ERP10 no se toca.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA wloerj: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
set local statement_timeout = '60s';
set local session_replication_role = replica;

create temp table _q on commit drop as
select n, que, ('00000000-0000-4000-8000-00000471' || lpad(n::text, 4, '0'))::uuid as id, ('00000000-0000-4000-8000-00000472' || lpad(n::text, 4, '0'))::uuid as cobro,
       case when frango then 'bd73d3ae-2a43-4896-a70a-73f92b62c065' else '00000000-0000-4000-8000-000004719999' end::uuid as empresa, dia, nif, alta, motivo
  from (values
    (1, 'sin clientes con NIF', true,  date '2026-11-26', null,             false, 'La factura 1 (Inventado) no tiene la cuenta de su cliente: abre otra vez la salida.'),
    (2, 'con su cuenta',        true,  date '2026-12-23', 'INVENTADO-CON',  false, 'La factura 2 (Inventado) no tiene la cuenta de su cliente: abre otra vez la salida.'),
    (3, 'aún sin cuenta',       true,  date '2026-12-01', 'INVENTADO-SIN',  false, 'La factura 3 (Inventado) no tiene la cuenta de su cliente: abre otra vez la salida.'),
    (4, 'ya pidió el alta',     true,  date '2026-12-02', null,             true,  'La factura 4 (Inventado) no tiene la cuenta de su cliente: abre otra vez la salida.'),
    (5, 'de otra empresa',      false, date '2026-12-03', null,             false, 'La factura 5 (Inventado) no tiene la cuenta de su cliente: abre otra vez la salida.'),
    (6, 'fuera de fechas',      true,  date '2026-12-25', null,             false, 'La factura 6 (Inventado) no tiene la cuenta de su cliente: abre otra vez la salida.'),
    (7, 'parado por otra cosa', true,  date '2026-12-04', null,             false, 'No cuadra (inventado).')
  ) v(n, que, frango, dia, nif, alta, motivo);

insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, entry_date, series, number, concept, source_type, status, confidence, reason, validated_at, validated_by_name, hash, chain_seq)
select x.id, 'f4e8032d-510a-4e57-914c-4b67732d8655', q.empresa, '00000000-0000-4000-8000-000004719998', q.dia, 9, 910000 + q.n * 2 + x.k, 'Inventado wloerj', x.origen, 'validado', 'seguro', 'Inventado', now(), 'Prueba wloerj',
       md5(x.id::text), 9100000 + q.n * 2 + x.k
  from _q q cross join lateral (values (q.id, 0, 'sales_day'), (q.cobro, 1, 'sales_day_payment')) x(id, k, origen);
insert into public.conta_dia_cobro (account_id, company_id, factura_entry_id, cobro_entry_id) select 'f4e8032d-510a-4e57-914c-4b67732d8655', empresa, id, cobro from _q;
insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, motivo, intentos, como, alta_pedida_en, cambiado_en)
select 'f4e8032d-510a-4e57-914c-4b67732d8655', q.empresa, x.id, 'emitida', 'no_pudo', x.motivo, 1, 'excel', case when q.alta then now() end, now()
  from _q q cross join lateral (values (q.id, q.motivo), (q.cobro, 'Es el cobro de un día de ventas (inventado).')) x(id, motivo);
insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, issue_date, tax_base, source_type, counterpart_tax_id)
select 'f4e8032d-510a-4e57-914c-4b67732d8655', empresa, id, 'issued', 'F1', dia, 10, 'sales_day', nif from _q where nif is not null;
insert into public.party (id, account_id, name, tax_id) values ('00000000-0000-4000-8000-000004730001', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'Inventado con cuenta', 'INVENTADOCON'),
  ('00000000-0000-4000-8000-000004730002', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'Inventado sin cuenta', 'INVENTADOSIN');
insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source)
values ('00000000-0000-4000-8000-000004740001', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'bd73d3ae-2a43-4896-a70a-73f92b62c065', 'pymes', '43099991', '4300', 'Inventado con cuenta', 'own', 'manual');
insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
values ('f4e8032d-510a-4e57-914c-4b67732d8655', 'bd73d3ae-2a43-4896-a70a-73f92b62c065', '00000000-0000-4000-8000-000004740001', 'customer', '00000000-0000-4000-8000-000004730001', 'principal', 'manual');

create temp table _antes on commit drop as select e.* from public.conta_erp10_envio e where e.entry_id in (select id from _q union all select cobro from _q);

-- 1 · Los que vuelven a la cola, y los que se quedan.
\i supabase/migrations/20261225T2130_wloerj_frango_dias_parados_otra_vez.sql
do $$
declare v text;
begin
  select string_agg(q.que, ', ' order by q.n) into v from _q q join public.conta_erp10_envio e on e.entry_id = q.id join _antes a on a.id = e.id where to_jsonb(e) is distinct from to_jsonb(a);
  if v is distinct from 'sin clientes con NIF, con su cuenta' then raise exception 'PRUEBA wloerj · 1: han cambiado: %', v; end if;
  if exists (select 1 from public.conta_erp10_envio e join _q q on q.id = e.entry_id where q.n in (1, 2)
              and (e.estado <> 'no_pudo' or e.como <> 'sola' or e.intentos <> 1 or e.cambiado_en > now() - interval '5 minutes')) then
    raise exception 'PRUEBA wloerj · 1: los que vuelven no han quedado para la cola.';
  end if;
  select string_agg(q.que || ' ' || e.clase || ' ' || e.como, ', ' order by q.n) into v from _q q join public.conta_erp10_envio e on e.entry_id = q.cobro where e.clase <> 'emitida' or e.como <> 'excel';
  if v is distinct from 'sin clientes con NIF asiento excel, con su cuenta asiento excel' then raise exception 'PRUEBA wloerj · 1: los cobros: %', v; end if;
  raise notice 'PRUEBA wloerj · 1: vuelven los dos que tocan, con su cobro; los otros cinco, como estaban.';
end $$;

-- 2 · Otra vez: nada.
create temp table _tras on commit drop as select e.* from public.conta_erp10_envio e join _antes a using (id);
\i supabase/migrations/20261225T2130_wloerj_frango_dias_parados_otra_vez.sql
do $$ begin
  if exists (select 1 from public.conta_erp10_envio e join _tras t using (id) where to_jsonb(e) is distinct from to_jsonb(t)) then raise exception 'PRUEBA wloerj · 2: la segunda vez ha tocado algo.'; end if;
  raise notice 'PRUEBA wloerj · 2: la segunda vez, nada.';
end $$;

-- 3 · La vuelta atrás, con uno ya salido.
update public.conta_erp10_envio set estado = 'en_erp10', erp10_ejercicio = '2026', erp10_serie = '1', erp10_documento = 400, motivo = null where entry_id = (select id from _q where n = 1);
\i supabase/vuelta-atras/20261225T2130_wloerj_frango_dias_parados_otra_vez.down.sql
do $$ begin
  if (select estado || ' ' || como from public.conta_erp10_envio where entry_id = (select id from _q where n = 1)) is distinct from 'en_erp10 sola' then raise exception 'PRUEBA wloerj · 3: ha tocado el que ya está en ERP10.'; end if;
  if (select estado || ' ' || como from public.conta_erp10_envio where entry_id = (select id from _q where n = 2)) is distinct from 'no_pudo excel' then raise exception 'PRUEBA wloerj · 3: el que no ha salido no ha vuelto a quedar parado.'; end if;
  raise notice 'PRUEBA wloerj · 3: la vuelta atrás para el que no ha salido y no toca el que ya está.';
end $$;
rollback;
