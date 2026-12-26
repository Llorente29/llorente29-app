-- supabase/staging/sql/20261226_h0mkl6_303_sin_repetir_columnas_prueba.sql
--
-- SOLO STAGING. Prueba del MEM1 (20261226T0800_h0mkl6_303_sin_repetir_columnas), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo. Todo inventado (T11).
--   a. conta_impuesto_303_apuntes da fila a fila (las 50 columnas, y en el mismo orden) lo mismo que la de antes, que se vuelve a montar del respaldo
--      con otro nombre: emitidas de ERP10 con uno y dos tramos, recargo, exentas y ventas a la UE; y recibidas corrientes, abonos, autoliquidadas de la
--      UE y de fuera, con un tramo exento, con recargo, con la marca de prorrata y sin derecho a deducir. Cada clase, con filas de verdad.
--   b. El plan que se queda guardado en la conexión ocupa menos de 5 MB (antes, unos 48).
-- sin usuario: la función solo lee y no cambia ni sus permisos ni su comprobación de quién mira; aquí se comparan sus filas, no quién las ve.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA MEM1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), '(jsonb_populate_record(') > 0
     or not exists (select 1 from public.funcion_respaldo where migracion = '20261226T0800_h0mkl6_303_sin_repetir_columnas') then
    raise exception 'PRUEBA MEM1 · 0: falta la 20261226T0800 delante.';
  end if;
end $$;
set local statement_timeout = '90s';

-- La de antes, del respaldo, con otro nombre.
do $$ declare v text; begin
  select definicion into v from public.funcion_respaldo where migracion = '20261226T0800_h0mkl6_303_sin_repetir_columnas' and firma = 'public.conta_impuesto_303_apuntes(uuid,integer,text)';
  if strpos(v, '(jsonb_populate_record(') = 0 then raise exception 'PRUEBA MEM1 · 0: el respaldo no es la función de antes.'; end if;
  execute replace(v, 'FUNCTION public.conta_impuesto_303_apuntes(', 'FUNCTION pg_temp.mem1_antes(');
end $$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2c0a1-0000-4000-8000-0000000000e9';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA MEM1', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime, vat_prorata, vat_prorata_pct) values (emp, a, 'directa_simplificada', true, 60);
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, fecha, actividad_erp10, grupo, total, tramos, recargo, tipo_factura_erp10, cliente_nif, cliente_nombre, factura)
  select a, emp, 2031, i, make_date(2031, 1 + i % 3, 1 + i % 28), 1, '70', 121,
         case when i % 5 = 0 then jsonb_build_array(jsonb_build_object('base', 100 + i, 'pct', 21, 'cuota', round((100 + i) * 0.21, 2)), jsonb_build_object('base', 50, 'pct', 10, 'cuota', 5, 'recargo', 0.7))
              when i % 7 = 0 then '[{"base":80,"pct":0,"cuota":0}]'::jsonb
              else jsonb_build_array(jsonb_build_object('base', i, 'pct', 21, 'cuota', round(i * 0.21, 2))) end,
         case when i % 11 = 0 then 5.2 else 0 end, case when i % 7 = 0 then 5 else 1 end, case when i % 7 = 0 then 'FR00000000' || i else 'B0000' || (1000 + i) end, 'CLIENTE DE PRUEBA MEM1 ' || i, 'MEM1-V' || i
    from generate_series(1, 40) i;
  insert into public.supplier_invoice (id, account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, surcharge_total, doc_kind, status, vat_non_deductible)
  select ('c0e2c0a1-0000-4000-9000-' || lpad(i::text, 12, '0'))::uuid, a, emp, 'MEM1-C' || i, make_date(2031, 1 + i % 3, 1 + i % 28),
         case i % 6 when 0 then 'IE0000000' when 1 then 'US0000000' else 'B0000' || (2000 + i) end, 'PROVEEDOR DE PRUEBA MEM1 ' || i,
         100 + i, round((100 + i) * 0.21, 2), case when i % 6 < 2 then 100 + i else round((100 + i) * 1.21, 2) end, case when i % 9 = 0 then 5 end,
         case when i % 10 = 0 then 'credit_note' else 'invoice' end, 'aprobada', i % 13 = 0
    from generate_series(1, 60) i;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
  select account_id, id, 21, case when right(invoice_number, 1) = '3' then tax_base_total - 10 else tax_base_total end, tax_total from public.supplier_invoice where company_id = emp
  union all select account_id, id, 0, 10, 0 from public.supplier_invoice where company_id = emp and right(invoice_number, 1) = '3';
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select account_id, company_id, 'recibida', id, '18' from public.supplier_invoice where company_id = emp
  on conflict do nothing;
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  select account_id, company_id, 'recibida', 2031, 1, right(id::text, 4)::int, id, 'nueva' from public.supplier_invoice where company_id = emp;
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura, recargo_eq, prorrata)
  select account_id, company_id, ejercicio, actividad, numero, (array[1, 3, 5, 7])[1 + (numero / 2) % 4], numero % 16 = 0, numero % 22 = 0 from public.conta_estimacion_erp10 where company_id = emp;
end $$;

-- a · Lo mismo, fila a fila y en el mismo orden ──────────────────────────────────────────────
create temporary table mem1_antes_filas as select row_number() over () o, to_jsonb(x) j from pg_temp.mem1_antes('c0e2c0a1-0000-4000-8000-0000000000e9', 2031, '1T') x;
create temporary table mem1_ahora_filas as select row_number() over () o, to_jsonb(x) j from public.conta_impuesto_303_apuntes('c0e2c0a1-0000-4000-8000-0000000000e9', 2031, '1T') x;
-- Y otra vez, sin prorrata en la ficha: cambia lo deducible y su motivo.
update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null where company_id = 'c0e2c0a1-0000-4000-8000-0000000000e9';
insert into mem1_antes_filas select 1000 + row_number() over (), to_jsonb(x) from pg_temp.mem1_antes('c0e2c0a1-0000-4000-8000-0000000000e9', 2031, '1T') x;
insert into mem1_ahora_filas select 1000 + row_number() over (), to_jsonb(x) from public.conta_impuesto_303_apuntes('c0e2c0a1-0000-4000-8000-0000000000e9', 2031, '1T') x;
do $$ declare v int; v_n int; begin
  select count(*) into v_n from mem1_antes_filas;
  if v_n < 200 then raise exception 'PRUEBA MEM1 · a: solo % filas que comparar.', v_n; end if;
  select count(*) into v from ((table mem1_antes_filas except all table mem1_ahora_filas) union all (table mem1_ahora_filas except all table mem1_antes_filas)) d;
  if v <> 0 then raise exception 'PRUEBA MEM1 · a: % filas distintas de las de antes.', v; end if;
  -- Que cada clase esté: si no, «iguales» no diría nada.
  if (select count(*) filter (where j ->> 'exempt_cause' = 'E5') * count(*) filter (where (j ->> 'surcharge_amount')::numeric > 0) * count(*) filter (where (j ->> 'tax_base')::numeric < 0)
           * count(*) filter (where j ->> 'operation_key' = '09') * count(*) filter (where (j ->> 'reverse_charge')::boolean)
           * count(*) filter (where j ->> 'deduction_reason' = 'recargo_equivalencia') * count(*) filter (where j ->> 'deduction_reason' = 'prorrata') from mem1_ahora_filas) = 0 then
    raise exception 'PRUEBA MEM1 · a: falta alguna clase de apunte: %', (select jsonb_build_object('ue', count(*) filter (where j ->> 'exempt_cause' = 'E5'), 'recargo', count(*) filter (where (j ->> 'surcharge_amount')::numeric > 0),
      'abono', count(*) filter (where (j ->> 'tax_base')::numeric < 0), 'intra', count(*) filter (where j ->> 'operation_key' = '09'), 'isp', count(*) filter (where (j ->> 'reverse_charge')::boolean),
      'motivos', array_agg(distinct j ->> 'deduction_reason')) from mem1_ahora_filas);
  end if;
  raise notice 'MEM1 · a: % apuntes, iguales que antes en las 50 columnas y en el mismo orden.', v_n;
end $$;

-- b · El plan guardado ───────────────────────────────────────────────────────────────────────
-- La de antes se quita primero: su plan (48 MB) está en esta misma conexión.
drop function pg_temp.mem1_antes(uuid, integer, text);
discard plans;
do $$ declare v bigint; i int; begin
  for i in 1..7 loop perform count(*) from public.conta_impuesto_303_apuntes('c0e2c0a1-0000-4000-8000-0000000000e9', 2031, (1 + i % 4) || 'T'); end loop;
  select max(total_bytes) into v from pg_backend_memory_contexts where name = 'CachedPlan';
  if v is null then raise exception 'PRUEBA MEM1 · b: no hay ningún plan guardado que medir.'; end if;
  if v > 5 * 1024 * 1024 then raise exception 'PRUEBA MEM1 · b: el plan guardado más grande ocupa % (antes, 48 MB).', pg_size_pretty(v); end if;
  raise notice 'MEM1 · b: el plan guardado más grande ocupa %.', pg_size_pretty(v);
end $$;

rollback;
