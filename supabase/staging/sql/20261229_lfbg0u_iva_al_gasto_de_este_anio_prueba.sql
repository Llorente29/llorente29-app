-- supabase/staging/sql/20261229_lfbg0u_iva_al_gasto_de_este_anio_prueba.sql
--
-- Quién se deduce el IVA: el que el año pasado no y este año sí (cinco compras con IVA o más en Cegid y ninguna al gasto) ya no se frena; los demás, igual que hasta
-- hoy. Y la vuelta atrás deja la función como estaba. Todo inventado, en ROLLBACK. sin usuario: la función es solo del servicio.
begin;
create temp table antes on commit drop as select pg_get_functiondef('public._conta_estimacion_recibida_segura(uuid)'::regprocedure) as d;
\i supabase/migrations/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.sql
do $$
declare
  a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); g uuid; ante uuid := gen_random_uuid(); f uuid := gen_random_uuid(); r jsonb; x record;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130) values ('gastos', '18', 'OTROS SERVICIOS', '18', '02') on conflict do nothing;  -- en local no está
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'ivag-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (c, a, 'Inventada Prueba', 'B00000001');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c, a, 'directa_simplificada');
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Luz Inventada SA', 'A99999998'), (s2, a, 'Taller Inventado SL', 'B99999995');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence, reading)
  values (ante, a, c, s, 'invoice', 'LUZ-11', '2026-11-02', 'aprobada', 'ocr', 30, 6.3, 36.3, 'seguro', null),
         (f, a, c, s, 'invoice', 'LUZ-12', '2026-12-05', 'en_revision', 'ocr', 40, 8.4, 48.4, 'seguro', '{"confianza":"seguro","factura":{"proveedor":{"nif":"A99999998"},"destinatario":{"nif":"B00000001"}}}');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, c, 'recibida', ante, '18', 99);
  insert into public.conta_erp10_traida_libros (company_id, account_id, ultima_bien_en, sin_leer) values (c, a, now(), '{"recibida|2026": 0}');
  r := public._conta_estimacion_recibida_segura(f);
  if not (r ->> 'segura')::boolean then raise exception 'IVA del año · 0: sin nada de Cegid no pasa: %', r; end if;

  -- (compras de 2025, al gasto en 2025, compras de 2026 con IVA, sin IVA, al gasto) → ¿pasa sola?
  for x in select * from (values
      ('recargo en 2025 y todo deducido en 2026', 80, 74, 24, 0, 0, true),
      ('lo mismo, con cuatro compras de 2026: aún no se sabe', 80, 74, 4, 0, 0, false),
      ('lo mismo, con cuatro con IVA y seis sin él', 80, 74, 4, 6, 0, false),
      ('lo mismo, con una al gasto en 2026 (otra actividad, por ejemplo)', 80, 74, 24, 0, 1, false),
      ('la mitad al gasto en 2026', 50, 40, 6, 3, 3, false),
      ('al gasto los dos años', 10, 10, 10, 0, 10, false),
      ('una suelta al gasto este año', 0, 0, 10, 0, 1, true),
      ('solo 2025, al gasto', 10, 10, 0, 0, 0, false)) t(que, n5, g5, n6, s6, g6, pasa) loop
    delete from public.conta_estimacion_erp10_tipo where company_id = c;
    delete from public.conta_estimacion_erp10 where company_id = c;
    delete from public.supplier_invoice where company_id = c and id not in (ante, f);
    insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura, iva_gasto)
    select a, c, 2025, 1, k, 1, case when k <= x.g5 then 5 end from generate_series(1, x.n5) t(k)
    union all select a, c, 2026, 1, k, 1, case when k <= x.g6 then 5 end from generate_series(1, x.n6 + x.s6) t(k);
    for k in 1..x.n6 + x.s6 loop
      g := gen_random_uuid();
      insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total)
      values (g, a, c, s2, 'invoice', 'OTRA-' || k, '2026-02-01', 'aprobada', 'traida', 100 + k, case when k <= x.n6 then 21 else 0 end, 100 + k + case when k <= x.n6 then 21 else 0 end);
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como) values (a, c, 'recibida', 2026, 1, k, g, 'nueva');
    end loop;
    r := public._conta_estimacion_recibida_segura(f);
    if (r ->> 'segura')::boolean <> x.pasa or (not x.pasa and coalesce(r ->> 'motivo', '') !~ 'no se deduce el IVA') then raise exception 'IVA del año · 1: %, da %', x.que, r; end if;
  end loop;

  -- … ni si en Sumied alguien ha dicho este año que una compra suya no se deduce.
  update public.conta_estimacion_erp10_tipo set iva_gasto = 5 where company_id = c;
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura) select a, c, 2026, 1, k, 1 from generate_series(1, 6) t(k);
  for k in 1..6 loop
    g := gen_random_uuid();
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total)
    values (g, a, c, s2, 'invoice', 'MAS-' || k, '2026-02-01', 'aprobada', 'traida', 200 + k, 21, 221 + k);
    insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como) values (a, c, 'recibida', 2026, 1, k, g, 'nueva');
  end loop;
  if not (public._conta_estimacion_recibida_segura(f) ->> 'segura')::boolean then raise exception 'IVA del año · 1b: con seis de este año deducidas no pasa: %', public._conta_estimacion_recibida_segura(f); end if;
  update public.supplier_invoice set vat_non_deductible = true, vat_non_deductible_reason = 'otro', vat_non_deductible_note = 'inventada' where id = ante;
  if coalesce(public._conta_estimacion_recibida_segura(f) ->> 'motivo', '') !~ 'no se deduce el IVA' then raise exception 'IVA del año · 1c: con una marcada en Sumied se guardaría sola'; end if;
  update public.supplier_invoice set vat_non_deductible = false, vat_non_deductible_reason = null, vat_non_deductible_note = null where id = ante;

  -- En recargo, nunca sola, diga lo que diga Cegid.
  delete from public.conta_estimacion_erp10_tipo where company_id = c;
  update public.company_tax_profile set vat_surcharge = true where company_id = c;
  if coalesce(public._conta_estimacion_recibida_segura(f) ->> 'motivo', '') !~ 'no se deduce el IVA' then raise exception 'IVA del año · 2: en recargo se guardaría sola'; end if;
  if has_function_privilege('authenticated', 'public._conta_estimacion_recibida_segura(uuid)', 'execute') then raise exception 'IVA del año · 3: la app puede llamarla'; end if;
  raise notice 'IVA del año: todo bien';
end $$;
\i supabase/vuelta-atras/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.down.sql
do $$ begin
  if (select d from antes) <> pg_get_functiondef('public._conta_estimacion_recibida_segura(uuid)'::regprocedure) then raise exception 'IVA del año · 4: la vuelta atrás no la deja como estaba'; end if;
end $$;
rollback;
