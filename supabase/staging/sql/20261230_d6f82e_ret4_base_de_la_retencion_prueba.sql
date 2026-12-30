-- supabase/staging/sql/20261230_d6f82e_ret4_base_de_la_retencion_prueba.sql
--
-- La 20261230T2200 (RET4): lo que se lee para subir una recibida a ERP10 dice sobre qué base retiene. Una que retiene sobre 200 de 280, otra sobre todo y otra sin retención.
-- Lo demás de cada línea no cambia. Y la vuelta atrás. SOLO STAGING, todo inventado y en ROLLBACK. Como una persona de la cuenta A.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA RET4: esta base tiene cuentas de producción. No se toca nada.'; end if;
end $$;
set local statement_timeout = '120s';
-- Pasada dos veces: la segunda no cambia nada.
\i supabase/migrations/20261230T2200_d6f82e_ret4_base_de_la_retencion.sql
\i supabase/migrations/20261230T2200_d6f82e_ret4_base_de_la_retencion.sql

do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  c uuid; y uuid; s uuid; si uuid; e uuid; cu jsonb; k record; x record; t21 uuid; w15 uuid;
begin
  select id into t21 from public.tax_rate where is_system and code = 'iva_general' and valid_to is null;
  select id into w15 from public.withholding_rate where is_system and rate = 15 and filed_in = '111' order by sort_order limit 1;
  if t21 is null or w15 is null then raise exception 'PRUEBA RET4: faltan el IVA general o la retención del 15 %%.'; end if;
  insert into public.company (account_id, legal_name) values (a, 'Empresa Inventada RET4, S.L.') returning id into c;
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, c, '2026', '2026-01-01', '2026-12-31') returning id into y;
  for x in select * from (values ('62300000', '623', 'Servicios de profesionales', 'template'), ('47200000', '472', 'IVA soportado', 'template'),
      ('47510015', '4751', 'Retenciones 15 %', 'own'), ('40000001', '4000', 'Asesoría Inventada RET4', 'own')) v(codigo, plantilla, nombre, clase) loop
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values (a, c, 'pymes', x.codigo, x.plantilla, x.nombre, x.clase, 'manual');
  end loop;
  select jsonb_object_agg(code, id) into cu from public.company_account where company_id = c;
  insert into public.supplier (account_id, name, tax_id) values (a, 'Asesoría Inventada RET4', 'B00000000') returning id into s;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (a, c, (cu ->> '40000001')::uuid, 'supplier', s::text, 'principal', 'manual');
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  perform public.conta_erp10_salida_poner(c, true, '0014', 8, '2026-10-01');
  for k in select * from (values ('PARTE', 280.00, 58.80, 30.00, 200.00), ('TODA', 100.00, 21.00, 15.00, 100.00), ('SIN', 100.00, 21.00, 0.00, null)) v(n, base, iva, ret, base_ret) loop
    insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, tax_base_total, tax_total, grand_total, withholding_rate_id, withholding_amount, withholding_base)
    values (a, c, s, 'RET4-' || k.n, '2026-11-30', 'aprobada', k.base, k.iva, k.base + k.iva - k.ret, case when k.ret > 0 then w15 end, nullif(k.ret, 0), k.base_ret) returning id into si;
    insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id)
    values (a, c, y, 2, '2026-11-30', 'Recibida inventada RET4 ' || k.n, 'supplier_invoice', si) returning id into e;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, tax_rate_id, tax_base, vat_book, vat_deductible)
    values (a, c, e, 1, (cu ->> '62300000')::uuid, k.base, 0, null, null, null, null),
           (a, c, e, 2, (cu ->> '47200000')::uuid, k.iva, 0, t21, k.base, 'received', 'yes'),
           (a, c, e, 3, (cu ->> '40000001')::uuid, 0, k.base + k.iva - k.ret, null, null, null, null);
    if k.ret > 0 then
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, withholding_rate_id, withholding_base, withholding_model)
      values (a, c, e, 4, (cu ->> '47510015')::uuid, 0, k.ret, w15, k.base_ret, '111');
    end if;
    perform public.journal_entry_validar(e);
  end loop;
  perform set_config('ret4.c', c::text, true);
end $$;

do $$
declare c constant uuid := current_setting('ret4.c')::uuid; r jsonb; antes jsonb; v text;
begin
  r := public.conta_erp10_recibidas_por_salir(c, '2026-11-01');
  if jsonb_array_length(r -> 'recibidas') <> 3 then raise exception 'PRUEBA RET4 · 1: vienen % y son 3.', r -> 'recibidas'; end if;
  select string_agg(x -> 'factura' ->> 'numero' || ' ' || (select string_agg(l ->> 'cuenta' || '=' || coalesce((l ->> 'baseRetencion')::numeric::text, '-'), ' ' order by l ->> 'cuenta')
                      from jsonb_array_elements(x -> 'lineas') l), ' | ' order by x -> 'factura' ->> 'numero') into v from jsonb_array_elements(r -> 'recibidas') x;
  if v <> 'RET4-PARTE 40000001=- 47200000=- 47510015=200.00 62300000=- | RET4-SIN 40000001=- 47200000=- 62300000=- | RET4-TODA 40000001=- 47200000=- 47510015=100.00 62300000=-' then
    raise exception 'PRUEBA RET4 · 1: las bases son %.', v; end if;

  -- La vuelta atrás: como antes, y lo demás idéntico.
  perform public._restaurar_funcion('public.conta_erp10_recibidas_por_salir(uuid, date)', '20261230T2200_d6f82e_ret4_base_de_la_retencion');
  antes := public.conta_erp10_recibidas_por_salir(c, '2026-11-01');
  if antes::text like '%baseRetencion%' then raise exception 'PRUEBA RET4 · 2: tras la vuelta atrás sigue la base.'; end if;
  if antes is distinct from (r || jsonb_build_object('recibidas', (select jsonb_agg(x || jsonb_build_object('lineas', (select jsonb_agg(l - 'baseRetencion' order by n) from jsonb_array_elements(x -> 'lineas') with ordinality z(l, n))) order by m)
                                                                    from jsonb_array_elements(r -> 'recibidas') with ordinality w(x, m)))) then
    raise exception 'PRUEBA RET4 · 2: cambia algo más que la base: % · %', antes, r; end if;
  raise notice 'PRUEBA RET4 bien: 200 de 280, toda y sin retención; lo demás de cada línea, igual; y la vuelta atrás.';
end $$;
rollback;
