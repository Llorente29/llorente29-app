-- supabase/staging/sql/20261222_wdpn13_cn5b_cuadre_sociedad_entero_prueba.sql
--
-- SOLO STAGING (y una base local, con la CN5a). Prueba de la 20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero (CN5b · recibidas, cobros, asientos y saldos),
-- con \i dentro de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. Las recibidas: la nacida en Sumied con su documento de ERP10, la traída, el abono en negativo, la de retención, y el asiento traído
--      de un proveedor que no está en el libro; la descartada y un pago, no cuentan como facturas del libro.
--   2. Los asientos: sus cuentas netas, sus documentos de ERP10 (también los dos del que salió en dos), y el anulado con su contraasiento.
--   3. Lo que no deja pasar una regla de la salida, con su porqué.
--   4. Los cobros sin asiento: cada uno una vez, con su porqué; ninguno con nota, casado en Bancos, o que no es un cobro.
--   5. Cerrar guarda el concepto, los saldos y lo que espera, y los rehace; una pasada sin saldos no los toca.
--   6. El correo: una cifra, su desglose que la suma, los saldos y lo que espera, aparte.
--   7. Lo nuevo es solo del servicio (los saldos se leen en su cuenta), y la vuelta atrás lo deja todo como estaba.
-- sin usuario: las funciones son solo del servicio, y el punto 7 comprueba que authenticated no las puede ejecutar.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN5b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
-- Las dos que se cambian, como están antes (si ya se aplicó, las de su respaldo).
create temp table cn5b_antes as
  select f.firma, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero' and r.firma like '%' || f.nombre || '%'),
                           md5(pg_get_functiondef(f.firma::regprocedure))) as huella
    from (values ('public.conta_erp10_cuadre_avisar(date, boolean)', 'conta_erp10_cuadre_avisar'),
                 ('public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb)', 'conta_erp10_cuadre_sociedad_cerrar')) f(firma, nombre);
\i supabase/migrations/20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero.sql
\i supabase/migrations/20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  bco constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; d1 constant date := '2026-12-04'; n constant date := '2026-12-11';
  v_y uuid; v_400 uuid; v_600 uuid; v_472 uuid; v_572 uuid; v_21 uuid; v_cli uuid; m_id uuid; r record; v jsonb; x jsonb; m text; k integer;
begin
  select id into v_y from public.fiscal_year where company_id = emp and d1 between starts_on and ends_on;
  select id into v_21 from public.tax_rate where code = 'iva_general';
  if v_y is null or v_21 is null then raise exception 'PRUEBA CN5b · 0: falta el ejercicio 2026 del núcleo (semilla K02) o el IVA general.'; end if;
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre) values (emp, a, true, '99901', 8, '2026-11-01', 'prueba CN5b')
  on conflict (company_id) do update set encendida = true, codigo_erp10 = excluded.codigo_erp10;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id = emp;
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (emp, a, 'plan_general') on conflict (company_id) do update set modo = 'plan_general';
  delete from public.conta_erp10_cuadre where company_id = emp;
  delete from public.conta_erp10_envio where company_id = emp;
  v_400 := public._conta_cobro_cuenta(emp, '40000395', 'Proveedor de Prueba CN5b, S.L.', 'prueba CN5b');
  v_600 := public._conta_cobro_cuenta(emp, '62900395', 'Gastos varios', 'prueba CN5b');
  v_472 := public._conta_cobro_cuenta(emp, '47200021', 'IVA soportado', 'prueba CN5b');
  v_572 := public._conta_cobro_cuenta(emp, '57200395', 'Banco', 'prueba CN5b');

  -- 1 nacida en Sumied · 2 traída · 3 abono · 4 traída con su ficha y fuera del libro · 5 un pago nacido en Sumied, en dos documentos · 6 un pago traído
  for r in select * from (values (1, 100, null, true), (2, 200, '77', true), (3, -50, null, true), (4, 40, '78', false), (5, 121, null, null), (6, 242, '79', null)) t(n, base, doc, libro) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, document_ref, concept, source_type, status, confidence, reason,
                                      external_program, external_year, external_series, external_number)
    values (('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 1, d1, d1, 'CN5B/' || r.n, 'Prueba CN5b ' || r.n, case when r.doc is null then 'manual' else 'migrated' end, 'propuesto', 'seguro',
            'Prueba CN5b', case when r.doc is not null then 'erp10' end, case when r.doc is not null then '2026' end, case when r.doc is not null then '2' end, r.doc);
    if r.libro is null then
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
        (a, emp, ('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_400, r.base, 0, 'pago'), (a, emp, ('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_572, 0, r.base, 'pago');
    else
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book) values
        (a, emp, ('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_600, greatest(r.base, 0), greatest(-r.base, 0), 'gasto', null, null, null),
        (a, emp, ('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_472, greatest(r.base * 0.21, 0), greatest(-r.base * 0.21, 0), 'iva',
         case when r.libro then v_21 end, case when r.libro then abs(r.base) end, case when r.libro then 'received' end),
        -- El proveedor, en dos apuntes: la cuenta sale una vez, con su suma.
        (a, emp, ('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 3, v_400, greatest(-r.base, 0), greatest(r.base, 0), 'proveedor', null, null, null),
        (a, emp, ('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid, 4, v_400, greatest(-r.base * 0.21, 0), greatest(r.base * 0.21, 0), 'proveedor', null, null, null);
    end if;
    update public.journal_entry set status = 'validado', number = 990100 + r.n, validated_at = now(), hash = 'prueba-cn5b-' || r.n, chain_seq = 990100 + r.n where id = ('c5b00000-0000-4000-8000-0000000000e' || r.n)::uuid;
  end loop;
  -- La ficha de la 1 lleva su n.º y su NIF; la 2, sin ficha: salen de su asiento.
  insert into public.supplier_invoice (id, account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind, journal_entry_id)
  values ('c5b00000-0000-4000-8000-0000000000c1', a, emp, 'PROV-1', '2026-12-02', 'CN5B00000', 100, 21, 121, 'aprobada', 'invoice', 'c5b00000-0000-4000-8000-0000000000e1');
  if not exists (select 1 from public.supplier_invoice_tax where supplier_invoice_id = 'c5b00000-0000-4000-8000-0000000000c1') then
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values (a, 'c5b00000-0000-4000-8000-0000000000c1', 21, 100, 21);
  end if;
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento, cobro_serie, cobro_documento) values
    (a, emp, 'c5b00000-0000-4000-8000-0000000000e1', 'recibida', 'en_erp10', '2026', '2', 901, null, null),
    (a, emp, 'c5b00000-0000-4000-8000-0000000000e5', 'asiento', 'en_erp10', '2026', '3', 902, '3', 903);

  -- 1 · Las recibidas
  v := public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1);
  create temp table cn5b_lado on commit drop as select e as x from jsonb_array_elements(v) e where e ->> 'asientoId' like 'c5b00000%';
  if (select count(*) from cn5b_lado c where not coalesce((c.x ->> 'fueraDelLibro')::boolean, false)) <> 3 then raise exception 'PRUEBA CN5b · 1: tres del libro: %', (select jsonb_agg(z.x) from cn5b_lado z); end if;
  select c.x into x from cn5b_lado c where c.x ->> 'asientoId' like '%e1';
  if x ->> 'factura' <> 'PROV-1' or x ->> 'nif' <> 'CN5B00000' or x ->> 'documento' <> '901' or x ->> 'serie' <> '2' or x ->> 'ejercicio' <> '2026' or x ->> 'total' <> '12100' or x ->> 'origen' <> 'sumied'
     or x ->> 'fechaFactura' <> '2026-12-02' or x ->> 'fecha' <> '2026-12-04' or x -> 'tramos' <> '[{"base": 10000, "tipo": 21.00, "cuota": 2100}]'::jsonb or x ->> 'entroEn' is null
     or x ->> 'facturaId' <> 'c5b00000-0000-4000-8000-0000000000c1' then raise exception 'PRUEBA CN5b · 1: la nacida en Sumied: %', x; end if;
  select c.x into x from cn5b_lado c where c.x ->> 'asientoId' like '%e2';
  if x ->> 'documento' <> '77' or x ->> 'origen' <> 'erp10' or x ->> 'total' <> '24200' or x ->> 'factura' <> 'CN5B/2' then raise exception 'PRUEBA CN5b · 1: la traída: %', x; end if;
  select c.x into x from cn5b_lado c where c.x ->> 'asientoId' like '%e3';
  if x ->> 'total' <> '-6050' or x -> 'tramos' <> '[{"base": -5000, "tipo": 21.00, "cuota": -1050}]'::jsonb or x ->> 'documento' is not null then raise exception 'PRUEBA CN5b · 1: el abono: %', x; end if;
  select c.x into x from cn5b_lado c where c.x ->> 'documento' = '78';
  if not coalesce((x ->> 'fueraDelLibro')::boolean, false) then raise exception 'PRUEBA CN5b · 1: la que está fuera del libro: %', x; end if;
  -- Descartada, su ficha ya no manda.
  update public.supplier_invoice set status = 'descartada', discarded_at = now(), discard_reason = 'prueba CN5b', status_before_discard = 'aprobada' where id = 'c5b00000-0000-4000-8000-0000000000c1';
  select e into x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) e where e ->> 'asientoId' like 'c5b00000%e1';
  if x ->> 'factura' <> 'CN5B/1' or x ->> 'total' <> '12100' then raise exception 'PRUEBA CN5b · 1: con la ficha descartada, lo del asiento: %', x; end if;
  update public.supplier_invoice set status = 'aprobada', discarded_at = null, discard_reason = null, status_before_discard = null where id = 'c5b00000-0000-4000-8000-0000000000c1';
  raise notice 'PRUEBA CN5b · 1 OK';

  -- 2 · Los asientos
  v := public.conta_erp10_cuadre_sociedad_asientos(emp, d1, d1);
  select e into x from jsonb_array_elements(v) e where e ->> 'id' like 'c5b00000%e1';
  if x -> 'claves' <> '["2026|2|901"]'::jsonb or x -> 'lineas' <> '[["40000395", -12100], ["47200021", 2100], ["62900395", 10000]]'::jsonb or x ->> 'origen' <> 'sumied' or x ->> 'facturaId' <> 'c5b00000-0000-4000-8000-0000000000c1'
     or x ->> 'emitidaEn' is null or x ->> 'entroEn' is null or x ->> 'numero' <> '1/990101' then raise exception 'PRUEBA CN5b · 2: la recibida: %', x; end if;
  select e into x from jsonb_array_elements(v) e where e ->> 'id' like 'c5b00000%e5';
  if x -> 'claves' <> '["2026|3|902", "2026|3|903"]'::jsonb or x -> 'lineas' <> '[["40000395", 12100], ["57200395", -12100]]'::jsonb then raise exception 'PRUEBA CN5b · 2: el que salió en dos: %', x; end if;
  select e into x from jsonb_array_elements(v) e where e ->> 'id' like 'c5b00000%e6';
  if x -> 'claves' <> '["2026|2|79"]'::jsonb or x ->> 'origen' <> 'erp10' or x ->> 'emitidaEn' is not null then raise exception 'PRUEBA CN5b · 2: el traído: %', x; end if;
  -- Uno sin validar no es del diario.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, concept, source_type, status, confidence, reason)
  values ('c5b00000-0000-4000-8000-0000000000e8', a, emp, v_y, 1, d1, d1, 'Prueba CN5b sin validar', 'manual', 'propuesto', 'seguro', 'Prueba CN5b');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
    (a, emp, 'c5b00000-0000-4000-8000-0000000000e8', 1, v_600, 5, 0, 'x'), (a, emp, 'c5b00000-0000-4000-8000-0000000000e8', 2, v_572, 0, 5, 'x');
  if exists (select 1 from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_asientos(emp, d1, d1)) e where e ->> 'id' like 'c5b00000%e8') then raise exception 'PRUEBA CN5b · 2: el que no está validado no es del diario.'; end if;
  select e into x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_cobros(emp, d1, d1)) e where e ->> 'clave' = 'propuesto:c5b00000-0000-4000-8000-0000000000e8';
  if x ->> 'importe' <> '500' or (x ->> 'falta')::boolean or x ->> 'motivo' not like '%sin validar%' then raise exception 'PRUEBA CN5b · 2: pero se dice que espera: %', x; end if;
  raise notice 'PRUEBA CN5b · 2 OK';

  -- 3 · Lo que no deja pasar una regla de la salida
  insert into public.conta_erp10_facturas_fuera (company_id, account_id, encendido) values (emp, a, true) on conflict (company_id) do update set encendido = true;
  v := public.conta_erp10_cuadre_sociedad_frenados(emp, array['c5b00000-0000-4000-8000-0000000000e1', 'c5b00000-0000-4000-8000-0000000000e2', 'c5b00000-0000-4000-8000-0000000000e5']::uuid[]);
  if jsonb_array_length(v) <> 1 or v -> 0 ->> 'id' not like '%e1' or v -> 0 ->> 'motivo' not like '%sus facturas no pasen%' then raise exception 'PRUEBA CN5b · 3: solo la factura nacida en Sumied, con su porqué: %', v; end if;
  update public.conta_erp10_facturas_fuera set encendido = false where company_id = emp;
  if public.conta_erp10_cuadre_sociedad_frenados(emp, array['c5b00000-0000-4000-8000-0000000000e1']::uuid[]) <> '[]'::jsonb then raise exception 'PRUEBA CN5b · 3: sin la regla, no espera nada.'; end if;
  raise notice 'PRUEBA CN5b · 3 OK';

  -- 4 · Los cobros sin asiento (en la empresa del extracto del núcleo)
  insert into public.party (account_id, name) values (a, 'Cliente de Prueba CN5b') returning id into v_cli;
  delete from public.conta_erp10_cobro_asiento where company_id = bco;
  delete from public.conta_banco_cobro where company_id = bco;
  delete from public.conta_gc_asiento where company_id = bco;
  delete from public.conta_gc_cobro where company_id = bco;
  -- 1 de un cliente · 2 sin saber de quién · 3 una devolución de una compra · 4 «no es un cobro» · 5 preparado con nota · 6 preparado por su GoCardless
  for r in select * from (values (1, 'transferencia', 'casado', false), (2, 'transferencia', 'por_confirmar', false), (3, 'otra', 'sin_cliente', false), (4, 'transferencia', 'sin_cliente', true),
                                 (5, 'transferencia', 'casado', false), (6, 'transferencia', 'casado', false)) t(n, via, estado, ninguno) loop
    insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (('c5b00000-0000-4000-8000-0000000000a' || r.n)::uuid, a, bco, 'c0e20000-0000-4000-8000-0000000000b0', 'c0e20000-0000-4000-8000-0000000000b1', d1, d1, 10 * r.n, 'cn5b-' || r.n, 'cn5b-' || r.n, 'PRUEBA CN5B');
    insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro, decidido_ninguno)
    values (('c5b00000-0000-4000-8000-0000000000a' || r.n)::uuid, a, bco, d1, 10 * r.n, r.via, r.estado, 'prueba CN5b', '2026-12-01', 'prueba', case when r.estado = 'casado' then v_cli end, 0, 0, r.ninguno);
  end loop;
  insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, pendiente, nota) values
    (bco, a, 'mov:c5b00000-0000-4000-8000-0000000000a5', 'banco', d1, 50, '{}', 'Ya casado en Bancos'),
    (bco, a, 'cobro:PM-CN5B-6', 'banco', d1, 60, array['Falta su factura.'], null);
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, origen_clave)
  values (bco, a, 'PM-CN5B-6', '2026-12', 1, 'prueba', '1', 'prueba CN5b', 60, 60, 'mandada', 'mov:c5b00000-0000-4000-8000-0000000000a6');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, importe, fecha) values
    (bco, 'PM-CN5B-7', a, 'paid_out', 70, d1), (bco, 'PM-CN5B-8', a, 'confirmed', 80, d1), (bco, 'PM-CN5B-9', a, 'paid_out', 90, d1), (bco, 'PM-CN5B-0', a, 'paid_out', 5, '2026-10-30');
  insert into public.conta_gc_asiento (company_id, account_id, clase, gc_id, fecha, importe, pendiente) values (bco, a, 'cobro', 'PM-CN5B-9', d1, 90, array['Falta el cliente.']);
  v := public.conta_erp10_cuadre_sociedad_cobros(bco, '2026-01-01', '2026-12-31');
  select string_agg(format('%s=%s', e ->> 'clave', e ->> 'importe'), ' ' order by e ->> 'clave') into m from jsonb_array_elements(v) e where e ->> 'clave' not like 'propuesto:%';
  if m is distinct from 'gc:cobro:PM-CN5B-7=7000 gc:cobro:PM-CN5B-9=9000 mov:c5b00000-0000-4000-8000-0000000000a1=1000 mov:c5b00000-0000-4000-8000-0000000000a2=2000 x36:cobro:PM-CN5B-6=6000' then
    raise exception 'PRUEBA CN5b · 4: cinco, cada uno una vez: %', m; end if;
  if exists (select 1 from jsonb_array_elements(v) e where (e ->> 'falta')::boolean) then raise exception 'PRUEBA CN5b · 4: sin los cobros al día, ninguno falta: esperan.'; end if;
  select string_agg(distinct e ->> 'motivo', ' | ' order by e ->> 'motivo') into m from jsonb_array_elements(v) e where e ->> 'clave' not like 'propuesto:%';
  if m <> 'Falta el cliente. | Falta saber de qué cliente es. | Falta su factura. | Los cobros pasan a ERP10 cuando cuadra su mes.' then raise exception 'PRUEBA CN5b · 4: cada uno con su porqué: %', m; end if;
  -- Con los cobros al día (la columna la pone su propia tanda): el que tiene su cliente y lleva días, falta; los demás esperan.
  alter table public.conta_erp10_salida_empresa add column if not exists cobros_al_dia boolean not null default false;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre) values (bco, a, false, '99903', 8, '2026-11-01', 'prueba CN5b') on conflict (company_id) do nothing;
  execute 'update public.conta_erp10_salida_empresa set cobros_al_dia = true where company_id = $1' using bco;
  select string_agg(e ->> 'clave', ' ' order by e ->> 'clave') into m from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_cobros(bco, '2026-01-01', '2026-12-31')) e where (e ->> 'falta')::boolean;
  if (now() at time zone 'Europe/Madrid')::date > date '2026-12-06' and m is distinct from 'gc:cobro:PM-CN5B-7 mov:c5b00000-0000-4000-8000-0000000000a1' then raise exception 'PRUEBA CN5b · 4: faltan los dos que lo tienen todo: %', m; end if;
  raise notice 'PRUEBA CN5b · 4 OK';

  -- 5 · Cerrar, con sus saldos y lo que espera
  -- Una sociedad que se cuadra es la que emite desde Sumied: con una emitida que haya pasado a ERP10.
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento) values (a, emp, 'c5b00000-0000-4000-8000-0000000000e3', 'emitida', 'en_erp10', '2026', '1', 904);
  insert into public.party (id, account_id, name, tax_id) values ('c5b00000-0000-4000-8000-0000000000b1', a, 'Cliente emitida CN5b', 'CN5B00001');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, base, tax, total)
  values ('c5b00000-0000-4000-8000-0000000000c9', a, emp, 'emitida', 'factura', 'automatica', 'CN5B', 2026, 1, 'CN5B/1', d1, 'c5b00000-0000-4000-8000-0000000000b1', 10, 2.1, 12.1);
  v := jsonb_build_object('company_id', emp, 'noche', n, 'origen', 'noche', 'ejercicios', '[2026]'::jsonb, 'niveles', '[1]'::jsonb, 'libros', '["emitida", "recibida", "cobro", "asiento"]'::jsonb,
    'recuentos', '{"cobro.iguales": 4}'::jsonb,
    'saldos', '[{"ejercicio": 2026, "cuenta": "57200395", "sumied": 100, "erp10": 300, "por": "3/7: -2,00 €"}, {"ejercicio": 2026, "cuenta": "99999999", "sumied": 0, "erp10": 5, "por": "3/8: -0,05 €"}]'::jsonb,
    'esperan', '[{"ejercicio": 2026, "fecha": "2026-12-04", "que": "Cobro", "importe": 700, "motivo": "Su mes."}, {"ejercicio": 2026, "fecha": "2026-12-05", "que": "Cobro", "importe": 800, "motivo": "Su mes."}]'::jsonb);
  perform public.conta_erp10_cuadre_sociedad_cerrar(v,
    (select jsonb_agg(jsonb_build_object('nivel', 1, 'libro', t.l, 'ejercicio', 2026, 'clave', 'soc|' || t.f, 'campo', t.c, 'factura', t.f, 'detalle', t.d))
       from (values ('emitida', 'CN5/3', 'solo_sumied', null), ('recibida', 'PROV-1', 'distinta', null), ('recibida', 'PROV-2', 'sin_libro', null), ('cobro', '3/7', 'solo_erp10', 'Cobro de prueba'),
                    ('asiento', '1/8', 'distinta', 'Asiento de prueba')) t(l, f, c, d)));
  if (select string_agg(factura || ':' || detalle, ' ' order by factura) from public.conta_erp10_cuadre_diferencia where company_id = emp and resuelta_en is null and detalle is not null) is distinct from '1/8:Asiento de prueba 3/7:Cobro de prueba' then
    raise exception 'PRUEBA CN5b · 5: el concepto, en los suyos.'; end if;
  if (select string_agg(concat_ws(':', tipo, orden, cuenta, que, sumied, erp10, motivo), ' ' order by tipo desc, orden) from public.conta_erp10_cuadre_sociedad_detalle where company_id = emp)
     is distinct from 'saldo:1:57200395:Banco:100:300:3/7: -2,00 € saldo:2:99999999:0:5:3/8: -0,05 € espera:1:Cobro:700:Su mes. espera:2:Cobro:800:Su mes.' then
    raise exception 'PRUEBA CN5b · 5: los saldos y lo que espera: %', (select string_agg(concat_ws(':', tipo, orden, cuenta, que, sumied, erp10, motivo), ' ' order by tipo desc, orden) from public.conta_erp10_cuadre_sociedad_detalle where company_id = emp); end if;
  raise notice 'PRUEBA CN5b · 5 OK';

  -- 6 · El correo
  v := public.conta_erp10_cuadre_avisar(n);
  if not (v ->> 'enviado')::boolean or (v ->> 'facturas_sociedad')::int <> 5 or (v ->> 'con_diferencias')::int <> 0 then raise exception 'PRUEBA CN5b · 6: el correo sale con cinco: %', v; end if;
  select subject || E'\n' || message into m from public.system_alert_queue where kind = 'cuadre_erp10' and debounce_kind = 'cuadre_erp10-2026-12-11';
  if position('Cuadre con ERP10: 5 diferencias de sociedades' in m) = 0 or position('5 diferencias con ERP10: 1 factura emitida, 2 recibidas, 1 cobro o pago, 1 asiento más (nuevas 5,' in m) = 0
     or position('· Recibidas, no coinciden: 1 (PROV-1)' in m) = 0 or position('· Recibidas, con su asiento en Sumied pero fuera del libro: 1 (PROV-2)' in m) = 0
     or position('· Cobros y pagos, están en ERP10 y no en Sumied: 1 (3/7)' in m) = 0 or position('Por eso no son iguales los saldos de 2 cuentas (57200395, 99999999).' in m) = 0
     or position('Aparte, 2 esperan a pasar a ERP10 (no son diferencias): Su mes.' in m) = 0 then raise exception 'PRUEBA CN5b · 6: el texto del correo: %', m; end if;
  -- La noche siguiente cuadra: se resuelven, y los saldos y las esperas se rehacen. Una pasada sin saldos no los toca.
  perform public.conta_erp10_cuadre_sociedad_cerrar(jsonb_build_object('company_id', emp, 'noche', n + 1, 'origen', 'noche', 'ejercicios', '[2026]'::jsonb, 'niveles', '[1]'::jsonb, 'libros', '["emitida"]'::jsonb), '[]'::jsonb);
  select count(*) into k from public.conta_erp10_cuadre_sociedad_detalle where company_id = emp;
  if k <> 4 then raise exception 'PRUEBA CN5b · 6: sin saldos en la pasada, los de antes siguen (%).', k; end if;
  perform public.conta_erp10_cuadre_sociedad_cerrar(jsonb_build_object('company_id', emp, 'noche', n + 2, 'origen', 'noche', 'ejercicios', '[2026]'::jsonb, 'niveles', '[1]'::jsonb,
    'libros', '["emitida", "recibida", "cobro", "asiento"]'::jsonb, 'saldos', '[]'::jsonb, 'esperan', '[]'::jsonb), '[]'::jsonb);
  if exists (select 1 from public.conta_erp10_cuadre_sociedad_detalle where company_id = emp) or exists (select 1 from public.conta_erp10_cuadre_diferencia where company_id = emp and resuelta_en is null) then
    raise exception 'PRUEBA CN5b · 6: al cuadrar no queda nada.'; end if;
  if (public.conta_erp10_cuadre_avisar(n + 2) ->> 'enviado')::boolean then raise exception 'PRUEBA CN5b · 6: sin diferencias no hay correo.'; end if;
  raise notice 'PRUEBA CN5b · 6 OK';

  -- 7 · Permisos
  select string_agg(p.oid::regprocedure::text, ', ') into m from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'conta_erp10_cuadre_sociedad%'
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  if m is not null or has_table_privilege('anon', 'public.conta_erp10_cuadre_sociedad_detalle', 'select') or has_table_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_detalle', 'insert')
     or not has_table_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_detalle', 'select') or not (select relrowsecurity from pg_class where oid = 'public.conta_erp10_cuadre_sociedad_detalle'::regclass) then
    raise exception 'PRUEBA CN5b · 7: abierto a quien no debe: %', m; end if;
  raise notice 'PRUEBA CN5b · 7 OK';
end $$;

\i supabase/vuelta-atras/20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero.down.sql
do $$ begin
  if exists (select 1 from cn5b_antes x where md5(pg_get_functiondef(x.firma::regprocedure)) is distinct from x.huella)
     or to_regclass('public.conta_erp10_cuadre_sociedad_detalle') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_cuadre_diferencia' and column_name = 'detalle')
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('conta_erp10_cuadre_sociedad_recibidas', 'conta_erp10_cuadre_sociedad_asientos', 'conta_erp10_cuadre_sociedad_frenados', 'conta_erp10_cuadre_sociedad_cobros')) then
    raise exception 'PRUEBA CN5b · 7: la vuelta atrás tiene que dejar las dos funciones como estaban y quitar lo nuevo.';
  end if;
  raise notice 'PRUEBA CN5b: comprobaciones en verde';
end $$;
rollback;
