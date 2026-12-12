-- supabase/staging/sql/20261210_k14f_cobro_paga_factura_prueba.sql
--
-- SOLO STAGING. Prueba de la K14f (20261210T2329, 2330 y 2331), con \i dentro de la transacción y ROLLBACK: staging no
-- cambia. Lo que añade: conta_banco_cobro.paga_facturas. Lo que cambia: public.conta_banco_cobros_datos y
-- public.conta_banco_cobros_guardar. Sobre datos inventados (todo de ceros, T11) con los IMPORTES del caso real (QBO, 10/12):
--   cliente A (código 159 en ERP10) con cuatro cuotas devueltas (05/10 193,60; 05/10 96,80; 29/10 145,20; 04/11 96,80) y una
--   factura de ERP10 del 17/11 por 537,60 € (80 + 160 + 1,65 de recargo + 82,65 + 120, más IVA); otra suya del 01/09 (fuera
--   de la ventana); una transferencia suya del 12/11 de 537,60 € y otra del 20/11 de 96,80 € (sin factura).
--   1. conta_banco_cobros_datos (como el servidor): trae la factura del 17/11 con su cliente y sus líneas con el IVA
--      (96,80 / 193,60 / 2,00 recargo / 100,01 / 145,20), no la del 01/09; y «pagan» con lo que decidió una persona.
--   2. Lo que escribe el motor nuevo: la de 537,60 paga la factura (paga_facturas), tres cuotas, recargo 2,00, cobro 0; la
--      de 96,80, sin factura: la regla del 26/11 (la cuota más antigua de ese importe). Lo que lee «Facturar el mes»
--      (paga_facturas y cobro): la de 537,60 no se vuelve a facturar; la de 96,80 sí, entera como cobro de su cuota.
--   3. La 2331 y su vuelta atrás, de ida y vuelta, con las dos entradas medidas en producción puestas con sus mismos
--      identificadores (empresa y movimientos; nada personal) en una cuenta inventada: la cuenta de la tanda
--      (scripts/conta/produccion/cuentas/k14f-cobro-paga-factura.sql) y la huella de cada fila, antes, después de la 2331
--      (cambian) y después de su vuelta atrás (exactamente las de antes, como pide el ensayo de producción).
--   4. La vuelta atrás: las dos funciones de antes (byte a byte) y sin la columna.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA K14F: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_banco_cobros_datos(uuid)') is null or to_regclass('public.conta_cegid_factura') is null then
    raise exception 'PRUEBA K14F: faltan la K14 (20261126T0915) o la Q10 (20261125T1840).';
  end if;
end $$;
set local statement_timeout = '120s';

set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('14f00000-0000-4000-8000-0000000000c1', 'Cuenta K14f de Prueba', 'k14f-prueba-cuenta');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000c1', 'GESTORIA K14F DE PRUEBA SL', 'B00000000');
insert into public.party (id, account_id, name, tax_id) values
  ('14f00000-0000-4000-8000-0000000000a1', '14f00000-0000-4000-8000-0000000000c1', 'CLIENTE INVENTADO ALFA SL', 'B00000001');
insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values ('14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000c1', 'pruebas');
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values
  ('14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000a1', '14f00000-0000-4000-8000-0000000000c1', 159);
insert into public.conta_gc_cliente (account_id, company_id, gc_id, nombre, party_id) values
  ('14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', 'CU-K14F-1', 'CLIENTE INVENTADO ALFA SL', '14f00000-0000-4000-8000-0000000000a1');
insert into public.conta_gc_mandato (account_id, company_id, gc_id, gc_cliente_id) values
  ('14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', 'MD-K14F-1', 'CU-K14F-1');
insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, descripcion) values
  ('14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', 'PM-K14F-LAB', 'MD-K14F-1', 'failed', date '2026-10-05', 193.60, 'GESTION LABORAL'),
  ('14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', 'PM-K14F-GOCT', 'MD-K14F-1', 'failed', date '2026-10-05', 96.80, 'GESTORIA MENSUAL'),
  ('14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', 'PM-K14F-APL', 'MD-K14F-1', 'failed', date '2026-10-29', 145.20, 'APLAZAMIENTO'),
  ('14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', 'PM-K14F-GNOV', 'MD-K14F-1', 'failed', date '2026-11-04', 96.80, 'GESTORIA MENSUAL');
insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept) values
  ('14f00000-0000-4000-8000-0000000000d1', '14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000e1',
   '14f00000-0000-4000-8000-0000000000e2', date '2026-11-12', date '2026-11-12', 537.60, 'k14f-1', 'k14f-1', 'TRANSFER INMEDIATA, CLIENTE INVENTADO ALFA SL, Pago'),
  ('14f00000-0000-4000-8000-0000000000d2', '14f00000-0000-4000-8000-0000000000c1', '14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000e1',
   '14f00000-0000-4000-8000-0000000000e2', date '2026-11-20', date '2026-11-20', 96.80, 'k14f-2', 'k14f-2', 'TRANSFER INMEDIATA, CLIENTE INVENTADO ALFA SL, Pago');
insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, nif, fecha_cegid, base, iva, total, lineas) values
  ('14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000c1', 2026, '1', 2746, 159, 'CLIENTE INVENTADO ALFA SL', 'B00000001', 20261117, 444.30, 93.30, 537.60,
   '[{"linea": 1, "codigoConcepto": "00010", "tituloConcepto": "SERVICIOS CONTABLES MES DE OCTUBRE", "importe": 80, "total": 80, "porcentajeIva": 0, "cantidad": 1, "esSuplido": false},
     {"linea": 2, "codigoConcepto": "0008", "tituloConcepto": "GESTION LABORAL MES DE OCTUBRE", "importe": 160, "total": 160, "porcentajeIva": 0, "cantidad": 1, "esSuplido": false},
     {"linea": 3, "codigoConcepto": "0018", "tituloConcepto": "Recargo Aplicado cobro devuelto", "importe": 1.65, "total": 1.65, "porcentajeIva": 0, "cantidad": 1, "esSuplido": false},
     {"linea": 4, "codigoConcepto": "0019", "tituloConcepto": "ABONO IMPUESTO A SOCIEDADES M200", "importe": 82.65, "total": 82.65, "porcentajeIva": 0, "cantidad": 1, "esSuplido": false},
     {"linea": 5, "codigoConcepto": "00001", "tituloConcepto": "APLAZAMIENTO DE DEUDA CON LA SEGURIDAD SOCIAL", "importe": 120, "total": 120, "porcentajeIva": 0, "cantidad": 1, "esSuplido": false}]'::jsonb),
  ('14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000c1', 2026, '1', 2001, 159, 'CLIENTE INVENTADO ALFA SL', 'B00000001', 20260901, 80, 16.80, 96.80, '[]'::jsonb);
insert into public.conta_banco_decision (company_id, account_id, clave, decision, factura, quien) values
  ('14f00000-0000-4000-8000-000000000011', '14f00000-0000-4000-8000-0000000000c1', 'mov:14f00000-0000-4000-8000-0000000000d1', 'paga_factura', '1/2746', 'PERSONA DE PRUEBA');
set local session_replication_role = origin;

-- 1 · La tanda, y lo que lee el motor como el servidor ─────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261210T2329_k14f_paga_facturas_columna.sql
\i supabase/migrations/20261210T2330_k14f_cobro_paga_factura.sql
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
do $$
declare d jsonb; f jsonb; l jsonb;
begin
  d := public.conta_banco_cobros_datos('14f00000-0000-4000-8000-000000000011');
  if jsonb_array_length(d->'facturas') <> 1 then raise exception 'PRUEBA K14F 1a: solo la factura del 17/11 (la del 01/09 queda fuera): %', d->'facturas'; end if;
  f := d->'facturas'->0;
  if f->>'numero' <> '2026/1/2746' or f->'alias' <> '["1/2746"]'::jsonb or f->>'origen' <> 'erp10' or f->>'party_id' <> '14f00000-0000-4000-8000-0000000000a1'
     or f->>'fecha' <> '2026-11-17' or (f->>'total')::numeric <> 537.60 then
    raise exception 'PRUEBA K14F 1b: la factura, con su cliente: %', f - 'lineas';
  end if;
  select jsonb_agg(jsonb_build_array((x->>'total')::numeric, (x->>'recargo')::boolean) order by o) into l from jsonb_array_elements(f->'lineas') with ordinality t(x, o);
  if l <> '[[96.80, false], [193.60, false], [2.00, true], [100.01, false], [145.20, false]]'::jsonb then
    raise exception 'PRUEBA K14F 1c: las líneas con su IVA: %', l;
  end if;
  if d->'pagan' <> '[{"movement_id": "14f00000-0000-4000-8000-0000000000d1", "facturas": ["1/2746"]}]'::jsonb then
    raise exception 'PRUEBA K14F 1d: lo que decidió una persona: %', d->'pagan';
  end if;
end $$;

-- 2 · Lo que escribe el motor nuevo, y lo que lee «Facturar el mes» ─────────────────────────────────────────────────────────
do $$
declare g jsonb; b record; n int;
begin
  g := public.conta_banco_cobros_guardar('14f00000-0000-4000-8000-000000000011', jsonb_build_array(
    jsonb_build_object('movement_id', '14f00000-0000-4000-8000-0000000000d1', 'fecha', '2026-11-12', 'importe', 537.60, 'via', 'transferencia', 'estado', 'casado',
      'party_id', '14f00000-0000-4000-8000-0000000000a1', 'porque', 'NIF B00000001 en el concepto · Paga la factura 2026/1/2746, que ya existe (lo decidió una persona)',
      'recargo', 2.00, 'cobro', 0, 'facturas', jsonb_build_array('2026/1/2746'),
      'recibos', jsonb_build_array(jsonb_build_object('gc_id', 'PM-K14F-LAB', 'importe', 193.60), jsonb_build_object('gc_id', 'PM-K14F-GOCT', 'importe', 96.80),
                                   jsonb_build_object('gc_id', 'PM-K14F-APL', 'importe', 145.20))),
    jsonb_build_object('movement_id', '14f00000-0000-4000-8000-0000000000d2', 'fecha', '2026-11-20', 'importe', 96.80, 'via', 'transferencia', 'estado', 'casado',
      'party_id', '14f00000-0000-4000-8000-0000000000a1', 'porque', 'NIF B00000001 en el concepto', 'recargo', 0, 'cobro', 0, 'facturas', '[]'::jsonb,
      'recibos', jsonb_build_array(jsonb_build_object('gc_id', 'PM-K14F-GNOV', 'importe', 96.80)))), 'k14f-1');
  if (g->>'guardadas')::int <> 2 then raise exception 'PRUEBA K14F 2a: dos guardadas: %', g; end if;
  select * into b from public.conta_banco_cobro where movement_id = '14f00000-0000-4000-8000-0000000000d1';
  if b.paga_facturas is distinct from array['2026/1/2746'] or b.cobro <> 0 or b.recargo <> 2.00 then
    raise exception 'PRUEBA K14F 2b: paga la factura y no es cobro del mes: % % %', b.paga_facturas, b.cobro, b.recargo;
  end if;
  select count(*) into n from public.conta_banco_cobro_recibo where movement_id = '14f00000-0000-4000-8000-0000000000d1';
  if n <> 3 or exists (select 1 from public.conta_banco_cobro_recibo where movement_id = '14f00000-0000-4000-8000-0000000000d1' and gc_id = 'PM-K14F-GNOV') then
    raise exception 'PRUEBA K14F 2c: solo las tres cuotas que cubre la factura (la de noviembre, no): %', n;
  end if;
  select * into b from public.conta_banco_cobro where movement_id = '14f00000-0000-4000-8000-0000000000d2';
  if b.paga_facturas is not null then raise exception 'PRUEBA K14F 2d: sin factura, paga_facturas es null: %', b.paga_facturas; end if;
  if not exists (select 1 from public.conta_banco_cobro_recibo where movement_id = '14f00000-0000-4000-8000-0000000000d2' and gc_id = 'PM-K14F-GNOV') then
    raise exception 'PRUEBA K14F 2e: sin factura, la regla del 26/11 (la cuota de noviembre).';
  end if;
  -- Nunca una segunda factura: lo que «Facturar el mes» lee de cada entrada (paga_facturas) dice cuál no se factura.
  select count(*) into n from public.conta_banco_cobro
   where company_id = '14f00000-0000-4000-8000-000000000011' and mes = date '2026-11-01' and estado = 'casado' and coalesce(cardinality(paga_facturas), 0) = 0;
  if n <> 1 then raise exception 'PRUEBA K14F 2f: solo la de 96,80 € sale a facturar: %', n; end if;
end $$;
select set_config('request.jwt.claims', '', true);

-- 3 · La corrección de lo ya hecho, de ida y vuelta, con la cuenta de la tanda ──────────────────────────────────────────────
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('14f00000-0000-4000-8000-0000000000c2', 'Cuenta K14f de Prueba Dos', 'k14f-prueba-cuenta-dos');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('58e574ec-012a-4483-9f5b-3501cc023ba4', '14f00000-0000-4000-8000-0000000000c2', 'GESTORIA K14F COMO QBO SL', 'B00000009');
insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept) values
  ('279a729e-320c-48a2-a66c-8465b2a6fbc8', '14f00000-0000-4000-8000-0000000000c2', '58e574ec-012a-4483-9f5b-3501cc023ba4', '14f00000-0000-4000-8000-0000000000e1',
   '14f00000-0000-4000-8000-0000000000e2', date '2026-11-12', date '2026-11-12', 537.60, 'k14f-a', 'k14f-a', 'TRANSFER INMEDIATA, CLIENTE INVENTADO ALFA SL, Pago'),
  ('fc696dc7-319d-4393-801a-9a661468c49e', '14f00000-0000-4000-8000-0000000000c2', '58e574ec-012a-4483-9f5b-3501cc023ba4', '14f00000-0000-4000-8000-0000000000e1',
   '14f00000-0000-4000-8000-0000000000e2', date '2026-11-05', date '2026-11-05', 356.95, 'k14f-b', 'k14f-b', 'TRANSFER INMEDIATA, CLIENTE INVENTADO BETA SL, Pago');
insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, recargo, cobro, mes, motor, calculado_en, ordenante) values
  ('279a729e-320c-48a2-a66c-8465b2a6fbc8', '14f00000-0000-4000-8000-0000000000c2', '58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-12', 537.60, 'transferencia', 'casado',
   '14f00000-0000-4000-8000-0000000000a1', 'El que paga: «CLIENTE INVENTADO ALFA SL»', 5.20, 0, date '2026-11-01', 'k14-1', timestamptz '2026-12-10 03:19:00+01', 'CLIENTE INVENTADO ALFA SL'),
  ('fc696dc7-319d-4393-801a-9a661468c49e', '14f00000-0000-4000-8000-0000000000c2', '58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-05', 356.95, 'transferencia', 'casado',
   '14f00000-0000-4000-8000-0000000000a1', 'El que paga: «CLIENTE INVENTADO BETA SL»', 0, 356.95, date '2026-11-01', 'k14-1', timestamptz '2026-12-10 03:19:00+01', 'CLIENTE INVENTADO BETA SL');
insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe) values
  ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'PM01XW3M0S1F11G6TM407DF69FTR', '14f00000-0000-4000-8000-0000000000c2', '279a729e-320c-48a2-a66c-8465b2a6fbc8', 193.60),
  ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'PM01XW3N1BWY7DNHF83W8QRNCEJ4', '14f00000-0000-4000-8000-0000000000c2', '279a729e-320c-48a2-a66c-8465b2a6fbc8', 96.80),
  ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'PM01XY6WKXP0SB9WKJZFAQ4DXNM7', '14f00000-0000-4000-8000-0000000000c2', '279a729e-320c-48a2-a66c-8465b2a6fbc8', 145.20),
  ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'PM01XYP10X8ARJGADTP9NQGBDPVF', '14f00000-0000-4000-8000-0000000000c2', '279a729e-320c-48a2-a66c-8465b2a6fbc8', 96.80);
set local session_replication_role = origin;
-- La misma cuenta que mide el ensayo de producción, antes, y la huella de cada fila.
\set cuenta `cat scripts/conta/produccion/cuentas/k14f-cobro-paga-factura.sql`
create temp table k14f_cuenta_antes on commit drop as :cuenta
create temp view k14f_filas as
  select 'cobro ' || b.movement_id k, md5(to_jsonb(b)::text) h from public.conta_banco_cobro b where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cuota ' || r.gc_id, md5(to_jsonb(r)::text) from public.conta_banco_cobro_recibo r where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
create temp table k14f_filas_antes on commit drop as select * from k14f_filas;
\i supabase/migrations/20261210T2331_k14f_corrige_casados.sql
do $$
declare b record;
begin
  select * into b from public.conta_banco_cobro where movement_id = '279a729e-320c-48a2-a66c-8465b2a6fbc8';
  if b.recargo <> 2.00 or b.cobro <> 0 or b.paga_facturas is distinct from array['2026/1/2746'] or b.calculado_en <> timestamptz '2026-12-10 03:19:00+01' then
    raise exception 'PRUEBA K14F 3a: la entrada A tras la 2331: % % % %', b.recargo, b.cobro, b.paga_facturas, b.calculado_en;
  end if;
  if (select count(*) from public.conta_banco_cobro_recibo where movement_id = '279a729e-320c-48a2-a66c-8465b2a6fbc8') <> 3
     or exists (select 1 from public.conta_banco_cobro_recibo where gc_id = 'PM01XYP10X8ARJGADTP9NQGBDPVF') then
    raise exception 'PRUEBA K14F 3b: la cuota de noviembre ya no la paga el banco.';
  end if;
  select * into b from public.conta_banco_cobro where movement_id = 'fc696dc7-319d-4393-801a-9a661468c49e';
  if b.cobro <> 0 or b.paga_facturas is distinct from array['2026/1/2742'] then raise exception 'PRUEBA K14F 3c: la entrada B tras la 2331: % %', b.cobro, b.paga_facturas; end if;
  if (select count(*) from public.conta_k14f_respaldo) <> 6 then raise exception 'PRUEBA K14F 3d: el respaldo guarda las dos entradas y sus cuatro cuotas.'; end if;
end $$;
create temp table k14f_cuenta_medio on commit drop as :cuenta
do $$ begin
  if not exists (select * from k14f_cuenta_antes except select * from k14f_cuenta_medio) then
    raise exception 'PRUEBA K14F 3e: la cuenta no ve lo que cambia la 2331.';
  end if;
end $$;
\i supabase/vuelta-atras/20261210T2331_k14f_corrige_casados.down.sql
create temp table k14f_cuenta_despues on commit drop as :cuenta
do $$ begin
  if exists (select * from k14f_cuenta_antes except select * from k14f_cuenta_despues) or exists (select * from k14f_cuenta_despues except select * from k14f_cuenta_antes) then
    raise exception 'PRUEBA K14F 3f: la cuenta de la tanda no vuelve a ser la de antes: %',
      (select string_agg(clave || ' = ' || valor, '; ') from (select * from k14f_cuenta_antes except select * from k14f_cuenta_despues) x);
  end if;
  if exists (select * from k14f_filas_antes except select * from k14f_filas) or exists (select * from k14f_filas except select * from k14f_filas_antes) then
    raise exception 'PRUEBA K14F 3g: las filas no vuelven exactamente como estaban.';
  end if;
  if to_regclass('public.conta_k14f_respaldo') is not null then raise exception 'PRUEBA K14F 3h: la vuelta atrás deja la tabla del respaldo.'; end if;
end $$;

-- 4 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261210T2330_k14f_cobro_paga_factura.down.sql
\i supabase/vuelta-atras/20261210T2329_k14f_paga_facturas_columna.down.sql
do $$ begin
  -- _restaurar_funcion ya comprueba la huella de cada una (byte a byte) y borra su respaldo: no puede quedar ninguno.
  if exists (select 1 from public.funcion_respaldo where migracion = '20261210T2330_k14f_cobro_paga_factura') then
    raise exception 'PRUEBA K14F 4a: quedan respaldos de la 2330 (no se ha restaurado alguna función).';
  end if;
  if pg_get_functiondef('public.conta_banco_cobros_datos(uuid)'::regprocedure) like '%paga_factura%'
     or pg_get_functiondef('public.conta_banco_cobros_guardar(uuid,jsonb,text)'::regprocedure) like '%paga_facturas%' then
    raise exception 'PRUEBA K14F 4c: las funciones no son las de antes.';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_banco_cobro' and column_name = 'paga_facturas') then
    raise exception 'PRUEBA K14F 4b: la columna sigue.';
  end if;
end $$;

select 'PRUEBA K14F: todo en verde' as resultado;
rollback;
