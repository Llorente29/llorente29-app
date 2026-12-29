-- supabase/staging/sql/20261229_lfbg0u_dos_del_despacho_iva_al_gasto_prueba.sql
--
-- Las dos del despacho con su IVA al gasto: dejan de deducirse en el 303, la factura no cambia, no se pasa dos veces, y la vuelta atrás lo deja como estaba.
-- Todo inventado (menos los dos identificadores, que son los de la migración), en ROLLBACK. sin usuario: lo aplica la tanda.
begin;
\i supabase/migrations/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.sql
do $$ begin
  if exists (select 1 from public.conta_estimacion_erp10 where documento_id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8')) then raise exception 'Dos · 0: sin las facturas no tenía que hacer nada'; end if;
end $$;
do $$
declare
  a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); u uuid := 'a56041bc-c279-4184-b951-595c76702402'; d uuid := 'd1bedb95-6911-492b-9dc5-c5577b9880b8';
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130) values ('gastos', '14', 'PROFESIONALES', '14', '02') on conflict do nothing;  -- en local no está
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'dosg-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (c, a, 'Inventada Prueba', 'B00000001');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c, a, 'directa_simplificada');
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Asesora Inventada SA', 'A99999998');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total)
  values (u, a, c, s, 'invoice', 'INV-1', '2026-11-30', 'aprobada', 'ocr', 60, 12.6, 63.6), (d, a, c, s, 'invoice', 'INV-2', '2026-12-08', 'aprobada', 'ocr', 60, 12.6, 63.6);
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, c, 'recibida', u, '14', 41), (a, c, 'recibida', d, '14', 42);
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, ejercicio, actividad, numero, doc_tabla, doc_id, origen, estado)
  values (a, c, 'estimacion', 'recibida', 2026, 1, 41, 'supplier_invoice', u, 'sumied', 'vinculado');
end $$;
create temp table deduce on commit drop as
  select 'antes'::text cuando, v.id, (select count(*) from public.conta_estimacion_erp10 x where x.documento_id = v.id) enlaces, to_jsonb(v) f from public.supplier_invoice v where v.id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8');
-- Falta el documento 42: no toca nada.
\set ON_ERROR_STOP off
savepoint falta;
\i supabase/migrations/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.sql
rollback to savepoint falta;
\set ON_ERROR_STOP on
do $$ begin
  if exists (select 1 from public.conta_estimacion_erp10 x join deduce b on b.id = x.documento_id) then raise exception 'Dos · 1: con una sin su documento de Cegid ha tocado algo'; end if;
end $$;
insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, ejercicio, actividad, numero, doc_tabla, doc_id, origen, estado)
  select account_id, company_id, 'estimacion', 'recibida', 2026, 1, 42, 'supplier_invoice', id, 'sumied', 'vinculado' from public.supplier_invoice where id = 'd1bedb95-6911-492b-9dc5-c5577b9880b8';
create temp table libro on commit drop as
  select 'antes'::text cuando, ap.* from (select distinct company_id from public.supplier_invoice v join deduce b on b.id = v.id) e cross join lateral public.conta_impuesto_303_apuntes(e.company_id, 2026, '4T') ap;
\i supabase/migrations/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.sql
insert into libro select 'con', ap.* from (select distinct company_id from public.supplier_invoice v join deduce b on b.id = v.id) e cross join lateral public.conta_impuesto_303_apuntes(e.company_id, 2026, '4T') ap;
do $$
declare v_antes numeric; v_con numeric;
begin
  select coalesce(sum(deductible_amount), 0) into v_antes from libro where cuando = 'antes';
  select coalesce(sum(deductible_amount), 0) into v_con from libro where cuando = 'con';
  if v_antes <> 25.20 or v_con <> 0 then raise exception 'Dos · 2: se deducían % (25,20) y ahora % (0)', v_antes, v_con; end if;
  if (select count(*) from public.conta_estimacion_erp10_tipo t join public.conta_estimacion_erp10 x using (company_id, ejercicio, actividad, numero) join deduce b on b.id = x.documento_id where t.gasto = 72.60 and t.iva_gasto = 12.60) <> 2 then raise exception 'Dos · 3: no llevan 72,60 al gasto'; end if;
  if exists (select 1 from public.supplier_invoice v join deduce b on b.id = v.id where to_jsonb(v) <> b.f) then raise exception 'Dos · 4: la factura ha cambiado'; end if;
end $$;
\set ON_ERROR_STOP off
savepoint otra;
\i supabase/migrations/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.sql
rollback to savepoint otra;
\set ON_ERROR_STOP on
\i supabase/vuelta-atras/20261229T1930_lfbg0u_dos_del_despacho_iva_al_gasto.down.sql
do $$ begin
  if exists (select 1 from public.conta_estimacion_erp10 x join deduce b on b.id = x.documento_id) or exists (select 1 from public.conta_estimacion_erp10_tipo t join public.supplier_invoice v on v.company_id = t.company_id join deduce b on b.id = v.id) then raise exception 'Dos · 5: la vuelta atrás deja algo'; end if;
  raise notice 'Las dos del despacho: todo bien';
end $$;
rollback;
