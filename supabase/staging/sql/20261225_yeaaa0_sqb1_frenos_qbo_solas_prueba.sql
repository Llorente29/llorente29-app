-- supabase/staging/sql/20261225_yeaaa0_sqb1_frenos_qbo_solas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T0100 (SQB1 · los frenos del guardado solo en una sociedad que manda sus asientos a Cegid) y de su vuelta atrás. Todo en una
-- transacción con ROLLBACK. Todo inventado: una sociedad C con la salida a Cegid encendida y otra L sin ella, con los mismos proveedores.
--   B · la buena: proveedor de siempre, de España, con IVA → segura en las dos (función entera _conta_factura_segura).
--   Cada freno, con una factura que solo cambia en eso → a una persona en C; en L, ninguno frena.
--   Cegid sin leer hace 45 minutos, o con error, o con la lectura apagada → espera.
--   La vuelta atrás deja la función de antes.
-- sin usuario: son las funciones internas de la pasada de cada media hora, que no son de ninguna persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SQB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261225T0100_yeaaa0_sqb1_frenos_qbo_solas.sql
\i supabase/migrations/20261225T0100_yeaaa0_sqb1_frenos_qbo_solas.sql
set local session_replication_role = replica;

create temp table _f (k text primary key, c uuid, l uuid);
create temp table _s (k text, emp uuid, id uuid);
-- Una factura en las dos empresas, con su línea de IVA.
create function pg_temp.pon(k text, prov text, num text, f date, base numeric, pct numeric, clase text default 'invoice', op text default null) returns void language plpgsql as $$
declare a constant uuid := '5b100000-0000-4000-8000-0000000000a0'; e uuid; i uuid; s uuid; v_c uuid; v_l uuid;
begin
  foreach e in array array['5b100000-0000-4000-8000-0000000000c0', '5b100000-0000-4000-8000-0000000000d0']::uuid[] loop
    i := gen_random_uuid(); select x.id into s from _s x where x.k = prov and x.emp = e;
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, doc_kind, vat_operation, tax_base_total, tax_total, grand_total, status, source, reading_confidence, reading)
    values (i, a, e, s, case when e = '5b100000-0000-4000-8000-0000000000c0' then num else 'L-' || num || 'L' end, f, clase, op, base, round(base * pct / 100, 2), base + round(base * pct / 100, 2), 'en_revision', 'ocr', 'seguro',
            jsonb_build_object('confianza', 'seguro', 'factura', jsonb_build_object('proveedor', jsonb_build_object('nif', (select tax_id from public.supplier where id = s)),
              'destinatario', jsonb_build_object('nif', (select tax_id from public.company where id = e)))));
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values (a, i, pct, base, round(base * pct / 100, 2));
    if e = '5b100000-0000-4000-8000-0000000000c0' then v_c := i; else v_l := i; end if;
  end loop;
  insert into _f values (k, v_c, v_l);
end $$;
-- Un asiento validado en las dos: gasto al debe y la subcuenta del proveedor al haber.
create function pg_temp.asiento(prov text, f date, total numeric, doc text) returns void language plpgsql as $$
declare a constant uuid := '5b100000-0000-4000-8000-0000000000a0'; e uuid; j uuid; n int;
begin
  foreach e in array array['5b100000-0000-4000-8000-0000000000c0', '5b100000-0000-4000-8000-0000000000d0']::uuid[] loop
    j := gen_random_uuid(); select count(*) + 1 into n from public.journal_entry where company_id = e;
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, number, document_ref, external_program, external_series, external_number, validated_at, hash, chain_seq)
    values (j, a, e, gen_random_uuid(), 2, f, 'traído', 'migrated', 'validado', n, doc, 'cegid', '2', (400 + n)::text, now(), 'h' || n, n);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    select a, e, j, 1, x.id, total, 0 from public.company_account x where x.company_id = e and x.code = '62900001'
    union all select a, e, j, 2, k.company_account_id, 0, total from public.company_account_link k join _s s on s.id::text = k.entity_id and s.k = prov and s.emp = e where k.company_id = e and k.role = 'principal';
  end loop;
end $$;

do $$
declare
  a constant uuid := '5b100000-0000-4000-8000-0000000000a0'; e uuid; r record; s uuid; ca uuid; cg uuid; c4 uuid; n int; t uuid;
begin
  insert into public.accounts (id, name, slug) values (a, 'Gestoría de Prueba SQB1', 'prueba-sqb1');
  foreach e in array array['5b100000-0000-4000-8000-0000000000c0', '5b100000-0000-4000-8000-0000000000d0']::uuid[] loop
    insert into public.company (id, account_id, legal_name, tax_id) values (e, a, 'Sociedad inventada, S.L.', case when e = '5b100000-0000-4000-8000-0000000000c0' then 'B00000034' else 'B00000042' end);
    cg := gen_random_uuid(); c4 := gen_random_uuid(); n := 0;
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
      (cg, a, e, 'general', '62900001', '629', 'Gastos', 'own', 'manual'), (c4, a, e, 'general', '47200021', '472', 'IVA soportado 21', 'own', 'manual');
    select id into t from public.tax_rate x where x.tax_system = 'iva' and x.code like 'iva\_%' and x.rate = 21 and x.valid_to is null and x.is_system limit 1;
    if t is null then raise exception 'PRUEBA SQB1: no hay tipo de IVA del 21.'; end if;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, e, c4, 'tax_rate', t::text, 'soportado', 'manual');
    -- SIEMPRE: de España y conocido. NUEVO: de España, sin nada este año. FUERA: sin NIF español, con la ficha de España. UE: de Irlanda.
    for r in select * from (values ('SIEMPRE', 'B00000018', 'ES'), ('NUEVO', 'B00000026', 'ES'), ('FUERA', 'EU000000000', 'ES'), ('UE', 'IE0000000X', 'IE')) x(k, nif, pais) loop
      n := n + 1; ca := gen_random_uuid(); s := coalesce((select x.id from _s x where x.k = r.k limit 1), gen_random_uuid());
      insert into _s values (r.k, e, s);
      insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type, delivers_goods) values (s, a, r.k, r.nif, r.pais, case when r.pais = 'ES' then 'nif_es' else 'vat_eu' end, false) on conflict (id) do nothing;
      insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (ca, a, e, 'general', '4000000' || n, '400', r.k, 'own', 'manual');
      insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values
        (a, e, ca, 'supplier', s::text, 'principal', 'manual'), (a, e, cg, 'supplier', s::text, 'gasto', 'manual');
    end loop;
  end loop;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values ('5b100000-0000-4000-8000-0000000000c0', a, true, '99999', 8, date '2026-10-26');
  insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_en, ultima_bien_en) values ('5b100000-0000-4000-8000-0000000000c0', a, true, now(), now());
end $$;

-- Lo de antes en los libros. SIEMPRE, FUERA y UE son conocidos; NUEVO solo tiene algo de hace más de un año.
select pg_temp.asiento('SIEMPRE', date '2026-09-10', 60.50, 'S-1');
select pg_temp.asiento('SIEMPRE', date '2026-11-05', 242.00, 'S-2');
select pg_temp.asiento('FUERA', date '2026-10-05', 18.30, 'F-1');
select pg_temp.asiento('UE', date '2026-10-05', 18.30, 'U-1');
select pg_temp.asiento('NUEVO', date '2025-08-16', 73.60, 'N-1');

select pg_temp.pon('BUENA',      'SIEMPRE', 'A-700101', date '2026-12-10', 100, 21);
select pg_temp.pon('ABONO',      'SIEMPRE', 'A-700102', date '2026-12-10', -50, 21, 'credit_note');
select pg_temp.pon('FUERA',      'FUERA',   'A-700103', date '2026-12-10', 20, 0);
select pg_temp.pon('UE',         'UE',      'A-700104', date '2026-12-10', 20, 0);
select pg_temp.pon('OPERACION',  'SIEMPRE', 'A-700105', date '2026-12-10', 33, 21, 'invoice', 'isp_interior');
select pg_temp.pon('SIN_IVA',    'SIEMPRE', 'A-700106', date '2026-12-10', 34, 0);
select pg_temp.pon('NUEVO',      'NUEVO',   'A-700107', date '2026-12-10', 35, 21);
select pg_temp.pon('ANTES',      'SIEMPRE', 'A-700108', date '2026-10-20', 36, 21);
select pg_temp.pon('OTRO_ANIO',  'SIEMPRE', 'A-700109', date '2025-12-20', 37, 21);
select pg_temp.pon('EN_CEGID',   'SIEMPRE', 'A-700110', date '2026-11-07', 200, 21);   -- 242,00 a 2 días del asiento S-2
select pg_temp.pon('PARECIDA',   'SIEMPRE', 'A-700111', date '2026-11-22', 200, 21);   -- 242,00 a 17 días
select pg_temp.pon('OTRO_MES',   'SIEMPRE', 'A-700112', date '2026-12-05', 200, 21);   -- 242,00 a 30 días: la de cada mes, segura
select pg_temp.pon('CORTO',      'SIEMPRE', 'A-704321', date '2026-12-11', 41, 21);
select pg_temp.pon('CORTO_HAY',  'SIEMPRE', '4321',     date '2026-12-11', 77, 21);
select pg_temp.pon('SIN_ENTRAR', 'SIEMPRE', 'A-700113', date '2026-12-12', 300, 21);
insert into public.conta_erp10_traida_sola_doc (company_id, account_id, clave, fecha, numero, factura, importe, estado)
values ('5b100000-0000-4000-8000-0000000000c0', '5b100000-0000-4000-8000-0000000000a0', '2026|2|900', date '2026-12-14', '2/900', 'X', 363.00, 'espera');

create function pg_temp.r(p_k text, p_emp text default 'c') returns text language sql as $$
  select coalesce(x ->> 'motivo', 'SEGURA') from (select public._conta_factura_segura(case when p_emp = 'c' then f.c else f.l end) x from _f f where f.k = p_k) y $$;
do $$
declare r record; t text;
begin
  for r in select * from (values
    ('BUENA', 'SEGURA'), ('OTRO_MES', 'SEGURA'),
    ('ABONO', 'Es un abono%'), ('FUERA', 'Su proveedor es de fuera%'), ('UE', 'Su proveedor es de fuera%'), ('OPERACION', 'Su proveedor es de fuera%'),
    ('SIN_IVA', 'No lleva IVA%'), ('NUEVO', 'No hay nada contabilizado%'), ('ANTES', 'Es de antes del 26/10/2026%'), ('OTRO_ANIO', 'Es de antes del 26/10/2026%'),
    ('EN_CEGID', 'Ya está en Cegid%'), ('PARECIDA', 'Hay otra de este proveedor con el mismo total%'), ('CORTO', 'Hay otra de este proveedor que acaba%'),
    ('SIN_ENTRAR', 'Puede estar ya en Cegid%')) v(k, debe) loop
    t := pg_temp.r(r.k);
    if t not like r.debe then raise exception 'PRUEBA SQB1 · % en la empresa de Cegid: %, y debía «%»', r.k, t, r.debe; end if;
  end loop;
  raise notice 'PRUEBA SQB1 · 1: las 2 buenas, seguras; las otras 12, a una persona, cada una por lo suyo.';
  -- La empresa sin Cegid: ningún freno nuevo.
  if exists (select 1 from _f f where public._conta_factura_freno_cegid(f.l, '40000001', false) is not null) then raise exception 'PRUEBA SQB1 · 2: frena en una empresa sin Cegid.'; end if;
  if pg_temp.r('BUENA', 'l') <> 'SEGURA' or pg_temp.r('PARECIDA', 'l') <> 'SEGURA' or pg_temp.r('ABONO', 'l') <> 'SEGURA' then
    raise exception 'PRUEBA SQB1 · 2: la empresa sin Cegid ha cambiado: % · % · %', pg_temp.r('BUENA', 'l'), pg_temp.r('PARECIDA', 'l'), pg_temp.r('ABONO', 'l'); end if;
  raise notice 'PRUEBA SQB1 · 2: la empresa sin salida a Cegid, como antes.';
  -- El IVA que no se deduce.
  if public._conta_factura_freno_cegid((select c from _f where k = 'BUENA'), '40000001', true) not like 'Su IVA no se deduce%' then raise exception 'PRUEBA SQB1 · 3: el IVA no deducible no frena.'; end if;
  -- Cegid sin leer.
  update public.conta_erp10_traida_sola set ultima_bien_en = now() - interval '50 minutes' where company_id = '5b100000-0000-4000-8000-0000000000c0';
  if pg_temp.r('BUENA') not like 'No consta leído Cegid%' then raise exception 'PRUEBA SQB1 · 3: 50 minutos sin leer y no espera: %', pg_temp.r('BUENA'); end if;
  update public.conta_erp10_traida_sola set ultima_bien_en = now(), error = 'no contesta' where company_id = '5b100000-0000-4000-8000-0000000000c0';
  if pg_temp.r('BUENA') not like 'No consta leído Cegid%' then raise exception 'PRUEBA SQB1 · 3: con error y no espera.'; end if;
  update public.conta_erp10_traida_sola set error = null, encendida = false where company_id = '5b100000-0000-4000-8000-0000000000c0';
  if pg_temp.r('BUENA') not like 'No consta leído Cegid%' then raise exception 'PRUEBA SQB1 · 3: con la lectura apagada y no espera.'; end if;
  update public.conta_erp10_traida_sola set encendida = true where company_id = '5b100000-0000-4000-8000-0000000000c0';
  if pg_temp.r('BUENA') <> 'SEGURA' then raise exception 'PRUEBA SQB1 · 3: leído otra vez, y no vuelve a ser segura: %', pg_temp.r('BUENA'); end if;
  raise notice 'PRUEBA SQB1 · 3: IVA no deducible frena; sin leer Cegid, con error o apagado, espera.';
  -- Un proveedor cuya cuenta es un bien de inversión.
  update public.company_account set code = '21700001', template_code = '217' where company_id = '5b100000-0000-4000-8000-0000000000c0' and code = '62900001';
  if pg_temp.r('BUENA') not like 'Su cuenta no es de gasto corriente%' then raise exception 'PRUEBA SQB1 · 3: un bien de inversión no frena: %', pg_temp.r('BUENA'); end if;
  update public.company_account set code = '62900001', template_code = '629' where company_id = '5b100000-0000-4000-8000-0000000000c0' and code = '21700001';
  -- «No es repetida», dicho por una persona, salta el parecido.
  update public.supplier_invoice set not_duplicate_confirmed_at = now() where id = (select c from _f where k = 'PARECIDA');
  if pg_temp.r('PARECIDA') <> 'SEGURA' then raise exception 'PRUEBA SQB1 · 4: «No es repetida» no la suelta: %', pg_temp.r('PARECIDA'); end if;
  if has_function_privilege('authenticated', 'public._conta_factura_freno_cegid(uuid,text,boolean)', 'execute') or has_function_privilege('anon', 'public._conta_factura_freno_cegid(uuid,text,boolean)', 'execute') then
    raise exception 'PRUEBA SQB1 · 4: la función nueva no es solo del servicio.'; end if;
  raise notice 'PRUEBA SQB1 · 4: «No es repetida» la suelta; la función es solo del servicio.';
end $$;

\i supabase/vuelta-atras/20261225T0100_yeaaa0_sqb1_frenos_qbo_solas.down.sql
do $$ begin
  if to_regprocedure('public._conta_factura_freno_cegid(uuid,text,boolean)') is not null then raise exception 'PRUEBA SQB1 · 5: queda la función nueva.'; end if;
  if position('SQB1' in pg_get_functiondef('public._conta_factura_segura(uuid)'::regprocedure)) > 0 or pg_temp.r('ABONO') <> 'SEGURA' then raise exception 'PRUEBA SQB1 · 5: la función no es la de antes.'; end if;
  raise notice 'PRUEBA SQB1 · 5: vuelta atrás, como estaba.';
end $$;
rollback;
