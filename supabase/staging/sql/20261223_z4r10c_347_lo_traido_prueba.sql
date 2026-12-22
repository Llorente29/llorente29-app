-- supabase/staging/sql/20261223_z4r10c_347_lo_traido_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1000 y la 20261223T1130 (el 347 de una sociedad cuenta lo traído de ERP10) y de su vuelta atrás, con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Una gestoría inventada, año 2026, con apuntes «migrated» sin N.I.F. (así los deja la traída):
--   VENTAS   V1 B00000010 3.000 + 630 · V2 el mismo escrito «b-0000.0010», 100 + 21 y 50 de suplidos (no cuentan) · V3 su abono, −100 − 21
--            y uno nativo, «ESB00000010», 100 + 21 → B 3.751,00, un solo tercero · V4 B00000013 5.000 + 1.050, cliente marcado «fuera del 347»
--            V5 B00000018, 4.000 exenta: contabilizada y sin libro → B 4.000,00 · V6 B00000021, solo suplidos, con base en su ficha: no cuenta
--   COMPRAS  C1 B00000011, mixta: el libro solo lleva 1.000 + 210 y la factura, 4.000 de base → A 4.210,00
--            C2 V00000001 (de fuera de la UE), autoliquidada: 5.000 + 1.050 → A 5.000,00, con un N.I.F. que no vale
--            C3 B00000012, con 4751 en el asiento y la ficha sin retención → fuera por retención
--            C4 B00000014, 4.000 exenta: contabilizada y sin libro → A 4.000,00
--            C5 FR00000000001, autoliquidada: fuera (va al 349) · C6 B00000015, factura marcada «fuera del 347»
--            C7 B00000016, dos tipos en dos apuntes y 500 sin I.V.A.: 2.000 + 420 + 2.000 + 200 + 500 → A 5.120,00 (una vez, no dos)
--            C8 B00000017, suelta (sin asiento): no cuenta · C9 abono de B00000014 con sus importes en positivo: −100 − 21 → A 3.879,00
--            C10 dos facturas vivas en un asiento: no se adivina de quién es, «sin_nif» · la ficha de B00000011 lleva «B-00000011»: da su provincia
-- Los caminos: antes (todo «sin_nif», cero declarados), después, el cálculo entero con «Lo comprobado», y la vuelta atrás.
--
-- sin usuario: la función la llama el cálculo del 347, que ya prueba la ANU1c con el suyo.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA z4r10c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

set local session_replication_role = replica;
do $$
declare
  a constant uuid := 'a3470000-0000-4000-8000-0000000000a0'; e constant uuid := 'a3470000-0000-4000-8000-0000000000e0';
  y uuid := gen_random_uuid(); c4751 uuid := gen_random_uuid(); c477 uuid := gen_random_uuid(); c629 uuid := gen_random_uuid(); c705 uuid := gen_random_uuid(); c555 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  r record; j uuid; f uuid; k int := 0;
begin
  insert into public.accounts (id, name, slug) values (a, 'Gestoría de Prueba 347', 'prueba-347-z4r10c');
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e, a, 'Gestoría de Prueba 347', 'Gestoría 347', 'B00000000');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (y, a, e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason, valid_from)
  select a, e, '347', 'annual', true, 'added', 'Prueba 347', 'Prueba 347', date '2026-01-01';
  insert into public.party (id, account_id, name, tax_id) values (p2, a, 'Cliente Marcado', 'B00000013');
  insert into public.customer_fiscal (party_id, account_id, exclude_347, exclude_347_reason) values (p2, a, true, 'Prueba 347');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c4751, a, e, 'pymes', '47510000', '4751', 'Retenciones', 'own', 'manual'), (c477, a, e, 'pymes', '47700021', '477', 'IVA repercutido', 'own', 'manual'),
    (c629, a, e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual'),
    (c705, a, e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual'), (c555, a, e, 'pymes', '55500000', '555', 'Suplidos', 'own', 'manual');
  for r in select * from (values
      -- caso, libro, día, N.I.F., base y cuota de la factura, suplidos, base/cuota/tipo del libro (hasta dos apuntes), contra
      ('V1', 'issued',   date '2026-02-10', 'B00000010',     3000::numeric, 630::numeric, 0::numeric, 3000::numeric, 630::numeric, null::numeric, null::numeric, null::text),
      ('V2', 'issued',   date '2026-05-10', 'b-0000.0010',    100,  21, 50,  100,  21, null, null, null),
      ('V3', 'issued',   date '2026-08-10', 'B00000010',     -100, -21,  0, -100, -21, null, null, null),
      ('V4', 'issued',   date '2026-02-11', 'B00000013',     5000, 1050, 0, 5000, 1050, null, null, null),
      ('C1', 'received', date '2026-03-10', 'B00000011',     4000, 210,  0, 1000, 210, null, null, null),
      ('C2', 'received', date '2026-04-10', 'V00000001',     5000, 1050, 0, 5000, 1050, null, null, '477'),
      ('C3', 'received', date '2026-04-11', 'B00000012',     5000, 1050, 0, 5000, 1050, null, null, '4751'),
      ('C4', 'received', date '2026-07-10', 'B00000014',     4000, 0,    0, null, null, null, null, null),
      ('C9', 'received', date '2026-08-11', 'B00000014',     -100, -21,  0, -100, -21, null, null, null),
      ('C10', 'received', date '2026-08-12', 'B00000019',    5000, 1050, 0, 5000, 1050, null, null, null),
      ('V5', 'issued',   date '2026-03-11', 'B00000018',     4000, 0,    0, null, null, null, null, null),
      ('V6', 'issued',   date '2026-03-12', 'B00000021',     4000, 0,    0, null, null, null, null, null),
      ('C5', 'received', date '2026-07-11', 'FR00000000001', 5000, 1050, 0, 5000, 1050, null, null, '477'),
      ('C6', 'received', date '2026-07-12', 'B00000015',     5000, 1050, 0, 5000, 1050, null, null, null),
      ('C7', 'received', date '2026-10-10', 'B00000016',     4500, 620,  0, 2000, 420, 2000, 200, null),
      ('C8', 'received', date '2026-10-11', 'B00000017',     9000, 1890, 0, null, null, null, null, 'suelta')
    ) t(caso, libro, dia, nif, base, cuota, sup, b1, c1, b2, c2, contra) loop
    k := k + 1; j := null; f := gen_random_uuid();
    if r.contra is distinct from 'suelta' then
      j := gen_random_uuid();
      insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash, external_program)
      values (j, a, e, y, 8, k, r.dia, r.caso || '-Prueba', 'migrated', 'validado', now(), 'Prueba 347', k, 'x', 'erp10');
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) values (a, e, j, 1, case when r.caso = 'V6' then c555 when r.libro = 'issued' then c705 else c629 end, greatest(r.base, 0), greatest(-r.base, 0));
      if r.contra is not null then
        insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
        values (a, e, j, 2, case r.contra when '477' then c477 else c4751 end, 0, 750);
      end if;
      insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, number, issue_date, operation_key, tax_base, tax_rate, tax_amount, total, source_type)
      select a, e, j, r.libro, 'F1', r.caso, r.dia, '01', z.b, z.t, z.c, z.b + z.c, 'migrated' from (values (r.b1, r.c1, 21), (r.b2, r.c2, 10)) z(b, c, t) where z.b is not null;
    end if;
    if r.libro = 'issued' then
      insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, withholding_amount, total, entry_id, corrects_id, correction_kind)
      values (f, a, e, 'emitida', case when r.base < 0 then 'rectificativa' else 'factura' end, 'traida', '20261', 2026, k, r.caso, r.dia, case when r.caso = 'V4' then p2 end,
              jsonb_build_object('nombre', 'Cliente ' || r.caso, 'nif', r.nif), r.base, r.cuota, 0, r.base + r.cuota + r.sup, j,
              case when r.base < 0 then f end, case when r.base < 0 then 'importes' end);
    else
      insert into public.supplier_invoice (id, account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind, source, journal_entry_id, exclude_from_347)
      values (f, a, e, r.caso, r.dia, r.nif, 'Proveedor ' || r.caso, abs(r.base), abs(r.cuota), case when r.contra = '477' then r.base else abs(r.base + r.cuota) end, 'aprobada',
              case when r.base < 0 then 'credit_note' else 'invoice' end, 'traida', j, r.caso = 'C6');
      if r.caso = 'C10' then
        insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind, source, journal_entry_id)
        values (a, e, 'C10b', r.dia, 'B00000020', 'Proveedor C10b', 100, 21, 121, 'aprobada', 'invoice', 'traida', j);
      end if;
    end if;
  end loop;
  insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, number, issue_date, counterpart_tax_id, counterpart_name, operation_key, tax_base, tax_rate, tax_amount, total, source_type)
  values (a, e, gen_random_uuid(), 'issued', 'F1', 'N1', '2026-11-10', 'ESB00000010', 'Cliente V1', '01', 100, 21, 21, 121, 'customer_invoice');
  insert into public.supplier (account_id, name, tax_id, country_code, fiscal_postal_code) values (a, 'Proveedor C1', 'B-00000011', 'ES', '28001');
end $$;
set local session_replication_role = origin;

create temp table _antes on commit drop as
select pg_get_functiondef('public.conta_libro_apuntes_347(uuid,integer)'::regprocedure) as def, pg_get_functiondef('public.conta_impuesto_347_calcular(uuid,integer)'::regprocedure) as def2, public.conta_347_desde_los_libros('a3470000-0000-4000-8000-0000000000e0', 2026) as r,
       (select md5(string_agg(to_jsonb(v)::text, ';' order by v.id)) from public.vat_book_entry v where v.company_id = 'a3470000-0000-4000-8000-0000000000e0') as libro;
do $$ declare x jsonb := (select r from _antes); begin
  if jsonb_array_length(x -> 'terceros') <> 0 or (x -> 'fuera' ->> 'sin_nif')::int <> 13 then raise exception 'PRUEBA z4r10c · 0: antes tenía que dar cero declarados y 13 sin N.I.F.: %', x; end if;
end $$;

\i supabase/migrations/20261223T1000_z4r10c_347_lo_traido_con_su_nif.sql
\i supabase/migrations/20261223T1130_z4r10c_347_sin_los_suplidos.sql

do $$
declare e constant uuid := 'a3470000-0000-4000-8000-0000000000e0'; x jsonb; y jsonb; r record;
begin
  -- a · Los declarados, uno a uno, con sus trimestres.
  x := public.conta_347_desde_los_libros(e, 2026);
  for r in select * from (values ('B', 'B00000010', 3751.00, 3630.00, 121.00, -121.00, 121.00), ('B', 'B00000018', 4000.00, 4000.00, 0, 0, 0), ('A', 'B00000011', 4210.00, 4210.00, 0, 0, 0), ('A', 'V00000001', 5000.00, 0, 5000.00, 0, 0),
                                 ('A', 'B00000014', 3879.00, 0, 0, 3879.00, 0), ('A', 'B00000016', 5120.00, 0, 0, 0, 5120.00)) t(clave, nif, total, t1, t2, t3, t4) loop
    if not exists (select 1 from jsonb_array_elements(x -> 'terceros') t where t ->> 'clave' = r.clave and t ->> 'nif' = r.nif and (t ->> 'total')::numeric = r.total
                      and (t ->> 't1')::numeric = r.t1 and (t ->> 't2')::numeric = r.t2 and (t ->> 't3')::numeric = r.t3 and (t ->> 't4')::numeric = r.t4) then
      raise exception 'PRUEBA z4r10c · a: % % no sale con % y sus trimestres: %', r.clave, r.nif, r.total, x -> 'terceros';
    end if;
  end loop;
  if jsonb_array_length(x -> 'terceros') <> 6 then raise exception 'PRUEBA z4r10c · a: tenían que ser 6 declarados: %', x -> 'terceros'; end if;
  -- b · Lo que queda fuera, y por qué. «sin_nif», solo el asiento con dos facturas.
  if x -> 'fuera' <> '{"con_retencion": 1, "fuera_de_espana": 1, "marcada": 1, "cliente_marcado": 1, "sin_nif": 1}'::jsonb then raise exception 'PRUEBA z4r10c · b: lo de fuera no es lo esperado: %', x -> 'fuera'; end if;
  if (x -> 'retenidos' -> 0 ->> 'nif') <> 'B00000012' or (x -> 'retenidos' -> 0 ->> 'total')::numeric <> 6050 then raise exception 'PRUEBA z4r10c · b: la retención del asiento no se ve: %', x -> 'retenidos'; end if;
  -- c · El cálculo entero: cuadra con el libro, y el N.I.F. que no vale se dice.
  y := public.conta_impuesto_347_calcular(e, 2026);
  if (y ->> 'declarados')::int <> 6 or (y -> 'casillas' ->> '02')::numeric <> 25960 then raise exception 'PRUEBA z4r10c · c: el cálculo no da 6 declarados y 25.960,00: %', y; end if;
  if not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'sum_347_vs_book' and result = 'ok')
     or not exists (select 1 from public.tax_return_check c where c.tax_return_id = (y ->> 'declaracion')::uuid and c.check_key = 'payees_347_nif' and c.result = 'error'
                       and c.detail -> 'terceros' @> '[{"nif": "V00000001"}]') then
    raise exception 'PRUEBA z4r10c · c: «Lo comprobado» no dice lo suyo: %', (select jsonb_agg(jsonb_build_array(check_key, result, title)) from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid);
  end if;
  if (select l.frozen ->> 'provincia' from public.tax_return_line l where l.tax_return_id = (y ->> 'declaracion')::uuid and l.frozen ->> 'nif' = 'B00000011') is distinct from '28' then
    raise exception 'PRUEBA z4r10c · c: la ficha «B-00000011» no da su provincia.';
  end if;
  -- d · El N.I.F. y el país.
  for r in select * from (values ('ESB00000010', null, 'B00000010', 'ES'), (' b-0000.0010 ', 'ES', 'B00000010', 'ES'), ('FR00000000001', 'ES', 'FR00000000001', 'FR'), ('YB0000000', null, 'YB0000000', 'ES'),
                                 ('00000001X', 'us', '00000001X', 'US'), ('', null, null, 'ES'), (null, null, null, 'ES')) t(nif, ficha, sale, pais) loop
    if not exists (select 1 from public._conta_347_nif(r.nif, r.ficha) n where n.nif is not distinct from r.sale and n.pais = r.pais) then raise exception 'PRUEBA z4r10c · d: «%» no sale como «%» de %', r.nif, r.sale, r.pais; end if;
  end loop;
  -- e · El libro no se ha tocado.
  if (select libro from _antes) <> (select md5(string_agg(to_jsonb(v)::text, ';' order by v.id)) from public.vat_book_entry v where v.company_id = e) then raise exception 'PRUEBA z4r10c · e: el libro ha cambiado.'; end if;
end $$;

-- f · La vuelta atrás: las dos funciones, idénticas; y el 347, el de antes.
\i supabase/vuelta-atras/20261223T1130_z4r10c_347_sin_los_suplidos.down.sql
\i supabase/vuelta-atras/20261223T1000_z4r10c_347_lo_traido_con_su_nif.down.sql
do $$ begin
  if (select def from _antes) <> pg_get_functiondef('public.conta_libro_apuntes_347(uuid,integer)'::regprocedure) or (select def2 from _antes) <> pg_get_functiondef('public.conta_impuesto_347_calcular(uuid,integer)'::regprocedure)
     or to_regprocedure('public._conta_347_nif(text,text)') is not null or to_regprocedure('public._conta_347_nif_limpio(text)') is not null
     or (select r from _antes) <> public.conta_347_desde_los_libros('a3470000-0000-4000-8000-0000000000e0', 2026) then
    raise exception 'PRUEBA z4r10c · f: la vuelta atrás no lo deja como estaba.';
  end if;
  raise notice 'PRUEBA z4r10c: en verde (de la a a la f).';
end $$;
rollback;
