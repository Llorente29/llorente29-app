-- supabase/staging/sql/20261211_x40_modificar_recibida_entera_prueba.sql
--
-- SOLO STAGING. Prueba del X40 (20261211T1200_x40_modificar_recibida_entera y 20261211T1201_x40_se_puede_modificar_erp10),
-- que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo nuevo:
-- public.conta_recibida_se_puede_modificar(uuid) (cambia: ERP10, los modelos y lo pagado),
-- public.conta_recibida_modificar_entera(uuid,jsonb,jsonb,text) y las cuatro columnas de public.conta_recibida_modificada.
--
-- En la gestoría de la cuenta del núcleo (semilla K02), como su usuario. Las recibidas, sus asientos y la caja son
-- inventados, dentro de la transacción (T11). Por sus CAMINOS (regla 10):
--   1. Dos recibidas contabilizadas (journal_entry_validar), la segunda DETRÁS en la cadena: la vara de antes (regla 31).
--   2. «Modificar» la primera ENTERA: la base 100 → 200 en dos tipos (21 % y 10 %), la fecha 10/11 → 12/11, el número,
--      el concepto y las observaciones. EL MISMO asiento (id, serie, número y eslabón), su fecha nueva, sus líneas
--      nuevas, su libro de IVA rehecho (dos filas), el saldo del proveedor nuevo, la segunda con su número de siempre, la
--      cadena íntegra y su historial (antes y después, campo a campo).
--   3. Los pagos se quedan: con 100 pagados, bajar el total a 90 no se puede (lo dice); subirlo deja la factura pagada
--      en parte («faltan …»); con pagos no se cambia el proveedor.
--   4. Lo que no se puede: un asiento que no cuadra; el proveedor sin el total; la fecha en otro ejercicio; y con el 4T
--      presentado, ni preguntar ni modificar (su frase).
--   5. La vuelta atrás: quita lo nuevo y devuelve «¿se puede?» al X26; la factura y el asiento quedan como quedaron.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X40: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_recibida_modificar_entera(uuid,jsonb,jsonb,text)') is null then raise exception 'PRUEBA X40 · 0: falta la 1200 delante.'; end if;
  if strpos(pg_get_functiondef('public.conta_recibida_se_puede_modificar(uuid)'::regprocedure), 'tax_return_line') = 0 then raise exception 'PRUEBA X40 · 0: falta la 1201 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA X40 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _x40 (clave text primary key, valor text) on commit drop;
grant all on _x40 to authenticated;

-- 1 · Dos recibidas contabilizadas: 100 + 21 = 121 cada una -----------------------------------------------------------
insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
                                     tax_base_total, tax_total, grand_total, needs_review, created_by_name)
select x.id, 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', 'c0e40000-0000-4000-8000-0000000000a1', 'invoice',
       x.num, date '2026-11-10', 'aprobada', 'manual', 100, 21, 121, false, 'prueba X40'
  from (values ('c0e70000-0000-4000-8000-0000000004a1'::uuid, 'X40-PRUEBA-1'), ('c0e70000-0000-4000-8000-0000000004a2'::uuid, 'X40-PRUEBA-2')) x(id, num);
insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, tax_rate_id, vat_pct, base, vat_amount)
select 'c0e20000-0000-4000-8000-0000000000e0', x.id, (select id from public.tax_rate where company_id is null and rate = 21 and treatment = 'taxed' order by id limit 1), 21, 100, 21
  from (values ('c0e70000-0000-4000-8000-0000000004a1'::uuid), ('c0e70000-0000-4000-8000-0000000004a2'::uuid)) x(id);
do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_y uuid; v_e uuid; v_t uuid; f record;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-10' between starts_on and ends_on;
  select id into v_t from public.tax_rate where company_id is null and rate = 21 and treatment = 'taxed' order by id limit 1;
  for f in select * from (values (1, 'c0e70000-0000-4000-8000-0000000004a1'::uuid, 'X40-PRUEBA-1'), (2, 'c0e70000-0000-4000-8000-0000000004a2'::uuid, 'X40-PRUEBA-2')) q(n, id, num) loop
    insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id, document_ref, document_date)
    values (a, emp, v_y, 2, '2026-11-10', f.num || '-Proveedor de Prueba Ficha Uno, S.L.', 'supplier_invoice', f.id, f.num, '2026-11-10')
    returning id into v_e;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, is_common, tax_rate_id, tax_base, vat_book, vat_deductible)
    select a, emp, v_e, x.p, c.id, x.d, x.h, true,
           case when x.code = '47200021' then v_t end, case when x.code = '47200021' then 100 end,
           case when x.code = '47200021' then 'received' end, case when x.code = '47200021' then 'yes' end
      from (values (1, '62800000', 100, 0), (2, '47200021', 21, 0), (3, '40000071', 0, 121)) x(p, code, d, h)
      join public.company_account c on c.company_id = emp and c.code = x.code;
    update public.supplier_invoice set journal_entry_id = v_e where id = f.id;
    insert into _x40 values ('asiento' || f.n, v_e::text);
  end loop;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.journal_entry_validar((select valor::uuid from _x40 where clave = 'asiento1'), 'Prueba X40');
  perform public.journal_entry_validar((select valor::uuid from _x40 where clave = 'asiento2'), 'Prueba X40');
end $$;
reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'conta-documentos', 'c0e20000-0000-4000-8000-0000000000e0/' || valor || '/x40.pdf', '{"size": 1234, "mimetype": "application/pdf"}' from _x40 where clave like 'asiento%';
insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes, created_by_name)
select 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', valor::uuid, 'factura_recibida',
       'c0e20000-0000-4000-8000-0000000000e0/' || valor || '/x40.pdf', 'X40.pdf', repeat('c', 64), 1234, 'automático'
  from _x40 where clave like 'asiento%';

-- La vara de la regla 31, la misma antes y después (por su empresa: regla 9).
create function pg_temp.x40_vara() returns jsonb language sql stable as $f$
  select jsonb_build_object(
    'asientos', (select count(*) from public.journal_entry where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and status = 'validado'),
    'saldo_proveedor', (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry e on e.id = l.entry_id
                         join public.company_account c on c.id = l.company_account_id
                        where e.company_id = 'c0e20000-0000-4000-8000-0000000000e3' and e.status = 'validado' and c.code = '40000071'
                          and e.id in (select valor::uuid from _x40 where clave like 'asiento%')),
    'libro_iva', (select jsonb_build_object('filas', count(*), 'base', coalesce(sum(v.tax_base), 0), 'cuota', coalesce(sum(v.tax_amount), 0))
                    from public.vat_book_entry v where v.entry_id in (select valor::uuid from _x40 where clave like 'asiento%') and v.voided_at is null),
    'numeros', (select jsonb_agg(jsonb_build_object('n', number, 'serie', series, 'eslabon', chain_seq) order by chain_seq) from public.journal_entry
                 where id in (select valor::uuid from _x40 where clave like 'asiento%')))
$f$;
insert into _x40 values ('antes', pg_temp.x40_vara()::text);
do $$ begin raise notice 'PRUEBA X40 · 1: dos contabilizadas. Antes: %', (select valor from _x40 where clave = 'antes'); end $$;

-- 2 · «Modificar» la primera entera --------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r jsonb; v_se jsonb; v_e uuid := (select valor::uuid from _x40 where clave = 'asiento1'); v_n int;
  t21 uuid := (select id from public.tax_rate where company_id is null and rate = 21 and treatment = 'taxed' order by id limit 1);
  t10 uuid := (select id from public.tax_rate where company_id is null and rate = 10 and treatment = 'taxed' order by id limit 1);
begin
  v_se := public.conta_recibida_se_puede_modificar('c0e70000-0000-4000-8000-0000000004a1');
  if not (v_se->>'puede')::boolean or (v_se->>'pagado')::numeric <> 0 then raise exception 'PRUEBA X40 · 2: debería poderse modificar, sin pagos (%)', v_se; end if;
  v_n := (select number from public.journal_entry where id = v_e);
  r := public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a1',
    jsonb_build_object('numero', 'X40-PRUEBA-1B', 'fecha', '2026-11-12', 'concepto', 'Luz de noviembre', 'observaciones', 'Corregida al ver el PDF',
      'iva', jsonb_build_array(jsonb_build_object('tipo', 21, 'base', 150, 'cuota', 31.5, 'tipo_id', t21), jsonb_build_object('tipo', 10, 'base', 50, 'cuota', 5, 'tipo_id', t10)),
      'gasto', jsonb_build_array(jsonb_build_object('cuenta', '62800000', 'importe', 200, 'comun', true))),
    jsonb_build_object('fecha', '2026-11-12', 'concepto', 'Luz de noviembre', 'documento', 'X40-PRUEBA-1B', 'lineas', jsonb_build_array(
      jsonb_build_object('cuenta', '62800000', 'debe', 200, 'haber', 0, 'comun', true),
      jsonb_build_object('cuenta', '47200021', 'debe', 31.5, 'haber', 0, 'comun', true, 'iva', jsonb_build_object('tipo_id', t21, 'base', 150, 'libro', 'received', 'deducible', 'yes')),
      jsonb_build_object('cuenta', '47200010', 'debe', 5, 'haber', 0, 'comun', true, 'iva', jsonb_build_object('tipo_id', t10, 'base', 50, 'libro', 'received', 'deducible', 'yes')),
      jsonb_build_object('cuenta', '40000071', 'debe', 0, 'haber', 236.5, 'comun', true))),
    'Prueba X40');
  if (r->>'numero')::int <> v_n then raise exception 'PRUEBA X40 · 2: otro número (% → %)', v_n, r; end if;
  if (select entry_date from public.journal_entry where id = v_e) <> date '2026-11-12' then raise exception 'PRUEBA X40 · 2: la fecha del asiento no es la nueva'; end if;
  if (select journal_entry_id from public.supplier_invoice where id = 'c0e70000-0000-4000-8000-0000000004a1') <> v_e then raise exception 'PRUEBA X40 · 2: la factura no apunta al mismo asiento'; end if;
  if (select grand_total from public.supplier_invoice where id = 'c0e70000-0000-4000-8000-0000000004a1') <> 236.5 then raise exception 'PRUEBA X40 · 2: el total de la factura no es 236,50'; end if;
  insert into _x40 values ('texto', r->>'texto');
  raise notice 'PRUEBA X40 · 2: «%»', r->>'texto';
end $$;
reset role;
do $$
declare v_antes jsonb := (select valor::jsonb from _x40 where clave = 'antes'); v_despues jsonb := pg_temp.x40_vara(); h public.conta_recibida_modificada;
begin
  if v_despues->'numeros' <> v_antes->'numeros' or v_despues->'asientos' <> v_antes->'asientos' then
    raise exception 'PRUEBA X40 · 2: los números, series o eslabones han cambiado: antes %, después %', v_antes, v_despues;
  end if;
  if (v_despues->>'saldo_proveedor')::numeric <> -357.5 then raise exception 'PRUEBA X40 · 2: el saldo del proveedor no es −357,50 (%)', v_despues; end if;
  if v_despues->'libro_iva' <> '{"filas": 3, "base": 300, "cuota": 57.5}'::jsonb then raise exception 'PRUEBA X40 · 2: el libro de IVA no es el nuevo (%)', v_despues->'libro_iva'; end if;
  if public._conta_cadena_rota('c0e20000-0000-4000-8000-0000000000e3') <> 0 then raise exception 'PRUEBA X40 · 2: la cadena de huellas no cuadra'; end if;
  select * into h from public.conta_recibida_modificada where invoice_id = 'c0e70000-0000-4000-8000-0000000004a1';
  if h.id is null or (h.factura_antes->'factura'->>'grand_total')::numeric <> 121 or (h.factura_despues->'factura'->>'grand_total')::numeric <> 236.5
     or jsonb_array_length(h.lineas_antes) <> 3 or jsonb_array_length(h.lineas_despues) <> 4 or jsonb_array_length(h.iva_antes) <> 1
     or not (h.cambios @> '[{"campo": "fecha"}, {"campo": "iva"}, {"campo": "numero"}]') then
    raise exception 'PRUEBA X40 · 2: el respaldo no dice antes y después (%)', to_jsonb(h);
  end if;
  if (select count(*) from public.supplier_invoice_change where supplier_invoice_id = 'c0e70000-0000-4000-8000-0000000004a1'
                                                                       and cambios @> '[{"campo": "modificada"}, {"campo": "iva"}]') <> 1
     or (select count(*) from public.document_activity where supplier_invoice_id = 'c0e70000-0000-4000-8000-0000000004a1' and action = 'corregida') <> 1 then
    raise exception 'PRUEBA X40 · 2: falta su historial';
  end if;
  raise notice 'PRUEBA X40 · 2 · regla 31: antes % · después %. Los mismos números y eslabones; la cadena íntegra; respaldo e historial.', v_antes, v_despues;
end $$;

-- 3 · Los pagos se quedan ---------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb; v_msg text; v_caja text; v_pago jsonb;
begin
  r := public.company_account_add('c0e20000-0000-4000-8000-0000000000e3', '570', 'Caja X40', null, null, null, 'Prueba X40', 'manual');
  v_caja := r->>'code';
  v_pago := public.conta_recibida_pago_apuntar('c0e20000-0000-4000-8000-0000000000e3', 'c0e70000-0000-4000-8000-0000000004a2', v_caja, date '2026-11-20', 100, 'Pago X40', 'Prueba X40');
  -- Bajar el total por debajo de lo pagado: no.
  begin
    perform public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a2',
      '{"iva": [{"tipo": 21, "base": 74.38, "cuota": 15.62}], "gasto": [{"cuenta": "62800000", "importe": 74.38, "comun": true}]}',
      jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('cuenta', '62800000', 'debe', 74.38, 'comun', true),
        jsonb_build_object('cuenta', '47200021', 'debe', 15.62, 'comun', true, 'iva', jsonb_build_object('tipo_id', (select id from public.tax_rate where company_id is null and rate = 21 and treatment = 'taxed' order by id limit 1), 'base', 74.38, 'libro', 'received', 'deducible', 'yes')),
        jsonb_build_object('cuenta', '40000071', 'haber', 90, 'comun', true))), 'Prueba X40');
  exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg !~ 'no puede quedar por debajo de lo pagado' then raise exception 'PRUEBA X40 · 3: bajar de lo pagado (%)', v_msg; end if;
  -- Con pagos, otro proveedor: no.
  v_msg := null;
  begin
    perform public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a2',
      jsonb_build_object('proveedor', (select id from public.supplier where account_id = 'c0e20000-0000-4000-8000-0000000000e0' and id <> 'c0e40000-0000-4000-8000-0000000000a1' order by id limit 1)),
      '{"lineas": [{"cuenta": "62800000", "debe": 121}, {"cuenta": "40000071", "haber": 121}]}', 'Prueba X40');
  exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg !~ 'no se cambia el proveedor' then raise exception 'PRUEBA X40 · 3: con pagos, otro proveedor (%)', v_msg; end if;
  -- Subir el total: los pagos se quedan y faltan 21,00.
  r := public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a2',
    '{"iva": [{"tipo": 21, "base": 117.36, "cuota": 24.64}], "gasto": [{"cuenta": "62800000", "importe": 117.36, "comun": true}]}',
    jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('cuenta', '62800000', 'debe', 117.36, 'comun', true),
      jsonb_build_object('cuenta', '47200021', 'debe', 24.64, 'comun', true, 'iva', jsonb_build_object('tipo_id', (select id from public.tax_rate where company_id is null and rate = 21 and treatment = 'taxed' order by id limit 1), 'base', 117.36, 'libro', 'received', 'deducible', 'yes')),
      jsonb_build_object('cuenta', '40000071', 'haber', 142, 'comun', true))), 'Prueba X40');
  if r->>'texto' !~ 'faltan 42,00' or (select status from public.supplier_invoice where id = 'c0e70000-0000-4000-8000-0000000004a2') <> 'aprobada' then
    raise exception 'PRUEBA X40 · 3: subir el total con un pago (%)', r;
  end if;
  raise notice 'PRUEBA X40 · 3: pagos: bajar de lo pagado no, otro proveedor no; subir: «%»', r->>'texto';
end $$;

-- 4 · Lo que no se puede -------------------------------------------------------------------------------------------------
do $$
declare v_msg text; v_h text := (select hash from public.journal_entry where id = (select valor::uuid from _x40 where clave = 'asiento1'));
begin
  begin perform public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a1', '{}',
    '{"lineas": [{"cuenta": "62800000", "debe": 200}, {"cuenta": "40000071", "haber": 236.5}]}', 'Prueba X40');
  exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg !~ '^El asiento no cuadra' then raise exception 'PRUEBA X40 · 4: un asiento que no cuadra (%)', v_msg; end if;
  v_msg := null;
  begin perform public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a1', '{}',
    '{"lineas": [{"cuenta": "62800000", "debe": 100}, {"cuenta": "40000071", "haber": 100}]}', 'Prueba X40');
  exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg !~ 'no lleva el total de la factura en el proveedor' then raise exception 'PRUEBA X40 · 4: el proveedor sin el total (%)', v_msg; end if;
  v_msg := null;
  begin perform public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a1', '{"fecha": "2027-01-05"}',
    '{"fecha": "2027-01-05", "lineas": [{"cuenta": "62800000", "debe": 236.5}, {"cuenta": "40000071", "haber": 236.5}]}', 'Prueba X40');
  exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg !~ 'tiene que quedar en el ejercicio' then raise exception 'PRUEBA X40 · 4: la fecha en otro ejercicio (%)', v_msg; end if;
  if (select hash from public.journal_entry where id = (select valor::uuid from _x40 where clave = 'asiento1')) is distinct from v_h then
    raise exception 'PRUEBA X40 · 4: lo que no se puede ha cambiado el asiento';
  end if;
  raise notice 'PRUEBA X40 · 4: no cuadra, proveedor sin el total y otro ejercicio: no, y el asiento no se mueve.';
end $$;
reset role;
insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, result_kind, amount, filed_at, filed_via, aeat_csv)
values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', '303', 2026, 'quarterly', '4T', date '2027-01-30', 'filed', 'zero', 0, now(), 'outside', 'PRUEBAX40CSV0000');
set local role authenticated;
do $$
declare v_se jsonb; v_msg text;
begin
  v_se := public.conta_recibida_se_puede_modificar('c0e70000-0000-4000-8000-0000000004a1');
  if (v_se->>'puede')::boolean or v_se->>'porque' <> 'El IVA del 4T ya está presentado: esta factura no se puede modificar.' then
    raise exception 'PRUEBA X40 · 4: con el 4T presentado (%)', v_se;
  end if;
  begin perform public.conta_recibida_modificar_entera('c0e70000-0000-4000-8000-0000000004a1', '{"numero": "OTRO"}',
    '{"lineas": [{"cuenta": "62800000", "debe": 236.5}, {"cuenta": "40000071", "haber": 236.5}]}', 'Prueba X40');
  exception when others then v_msg := sqlerrm; end;
  if v_msg is distinct from v_se->>'porque' then raise exception 'PRUEBA X40 · 4: con el 4T presentado, modificar (%)', v_msg; end if;
  raise notice 'PRUEBA X40 · 4: con el 4T presentado, «%»', v_msg;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 5 · La vuelta atrás -------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261211T1201_x40_se_puede_modificar_erp10.down.sql
\i supabase/vuelta-atras/20261211T1200_x40_modificar_recibida_entera.down.sql
do $$ begin
  if to_regprocedure('public.conta_recibida_modificar_entera(uuid,jsonb,jsonb,text)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_recibida_modificada' and column_name = 'factura_antes') then
    raise exception 'PRUEBA X40 · 5: la vuelta atrás no quita lo nuevo';
  end if;
  if strpos(pg_get_functiondef('public.conta_recibida_se_puede_modificar(uuid)'::regprocedure), 'tax_return_line') > 0 then
    raise exception 'PRUEBA X40 · 5: «¿se puede?» no ha vuelto a la del X26';
  end if;
  if public._conta_cadena_rota('c0e20000-0000-4000-8000-0000000000e3') <> 0 then raise exception 'PRUEBA X40 · 5: la cadena no cuadra después'; end if;
  raise notice 'PRUEBA X40 · 5: la vuelta atrás quita la función y las columnas y devuelve «¿se puede?» al X26; la cadena, íntegra.';
end $$;

rollback;
