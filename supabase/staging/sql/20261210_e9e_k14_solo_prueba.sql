-- supabase/staging/sql/20261210_e9e_k14_solo_prueba.sql
--
-- SOLO STAGING. Prueba de la E9e (20261210T1318_e9e_k14_solo), con \i dentro de la transacción y ROLLBACK: staging no
-- cambia. Lo que cambia: public._conta_banco_cobro_empresa, public.conta_banco_cobros_datos, public.conta_banco_cobros_guardar
-- y public.conta_recibos_cobros; lo que añade: conta_banco_cobro.ordenante y conta_cobro_gocardless.banco_cruzado_at.
-- Sobre datos inventados (todo de ceros, T11), una cuenta y una empresa nuevas con dos clientes:
--   C1 · una cuota devuelta «charged_back» y otra «chargeback_settled» (las dos, deuda), y su recibo de diciembre;
--   C2 · sin cuotas; y tres entradas del banco: una de C1 (36,30 €), una de nadie que trae justo 38,30 € (una cuota con
--        su recargo) y una de nadie de 10,00 €.
--   1. Como el servidor (service_role): conta_banco_cobros_datos lee la empresa y da las DOS cuotas (también la «settled»,
--      como la A19b); conta_banco_cobros_guardar guarda el ordenante y apunta la hora de la pasada.
--   2. conta_recibos_cobros: el recibo de C1 con sus propuestas (la de su cliente primero, luego la del importe; la de
--      10,00 € no), y la hora del cruce arriba. Una entrada ya decidida por una persona no se propone.
--   3. Un usuario de otra cuenta: P0002 en las dos. Uno de la cuenta que no es administrador: 42501 al casar.
--   4. La vuelta atrás: las cuatro funciones de antes (byte a byte) y sin las dos columnas.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E9E: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_banco_cobros_datos(uuid)') is null or to_regprocedure('public.conta_recibos_cobros(uuid,text)') is null then
    raise exception 'PRUEBA E9E: faltan la K14 (20261126T0915) o la E9b (20261210T0625).';
  end if;
end $$;
set local statement_timeout = '120s';

-- Lo inventado (dentro del ROLLBACK), sin los disparadores de alta de cuenta.
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('e9e00000-0000-4000-8000-0000000000c1', 'Cuenta E9e de Prueba', 'e9e-prueba-cuenta');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('e9e00000-0000-4000-8000-000000000011', 'e9e00000-0000-4000-8000-0000000000c1', 'GESTORIA E9E DE PRUEBA SL', 'B00000000');
insert into public.party (id, account_id, name, tax_id) values
  ('e9e00000-0000-4000-8000-0000000000a1', 'e9e00000-0000-4000-8000-0000000000c1', 'CLIENTE ZETAUNO INVENTADO SL', 'B00000001'),
  ('e9e00000-0000-4000-8000-0000000000a2', 'e9e00000-0000-4000-8000-0000000000c1', 'CLIENTE ZETADOS INVENTADO SL', 'B00000002');
insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values ('e9e00000-0000-4000-8000-000000000011', 'e9e00000-0000-4000-8000-0000000000c1', 'pruebas');
insert into public.conta_gc_cliente (account_id, company_id, gc_id, nombre, party_id) values
  ('e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'CU-E9E-1', 'CLIENTE ZETAUNO INVENTADO SL', 'e9e00000-0000-4000-8000-0000000000a1'),
  ('e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'CU-E9E-2', 'CLIENTE ZETADOS INVENTADO SL', 'e9e00000-0000-4000-8000-0000000000a2');
insert into public.conta_gc_mandato (account_id, company_id, gc_id, gc_cliente_id) values
  ('e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'MD-E9E-1', 'CU-E9E-1');
insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, descripcion) values
  ('e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'PM-E9E-1', 'MD-E9E-1', 'charged_back', date '2026-12-02', 36.30, 'GESTORIA MENSUAL'),
  ('e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'PM-E9E-2', 'MD-E9E-1', 'chargeback_settled', date '2026-12-02', 18.15, 'GESTION LABORAL');
insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept) values
  ('e9e00000-0000-4000-8000-0000000000d1', 'e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'e9e00000-0000-4000-8000-0000000000e1',
   'e9e00000-0000-4000-8000-0000000000e2', date '2026-12-05', date '2026-12-05', 36.30, 'e9e-1', 'e9e-1', 'TRANSFERENCIA, ZETAUNO INVENTADO, Cuota'),
  ('e9e00000-0000-4000-8000-0000000000d2', 'e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'e9e00000-0000-4000-8000-0000000000e1',
   'e9e00000-0000-4000-8000-0000000000e2', date '2026-12-06', date '2026-12-06', 38.30, 'e9e-2', 'e9e-2', 'TRANSFERENCIA, PAGADOR DESCONOCIDO, Pago'),
  ('e9e00000-0000-4000-8000-0000000000d3', 'e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'e9e00000-0000-4000-8000-0000000000e1',
   'e9e00000-0000-4000-8000-0000000000e2', date '2026-12-07', date '2026-12-07', 10.00, 'e9e-3', 'e9e-3', 'TRANSFERENCIA, OTRO DESCONOCIDO, Pago');
insert into public.conta_recibo_control (id, account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, forma_pago, lineas) values
  ('e9e00000-0000-4000-8000-0000000000b1', 'e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'e9e00000-0000-4000-8000-0000000000a1',
   '2026-12', 'devuelto', 5445, date '2026-12-02', 'gocardless',
   '[{"via": "gocardless", "id": "PM-E9E-1", "clase": "devuelto", "cent": 3630, "fecha": "2026-12-02", "estado_gc": "charged_back"},
     {"via": "gocardless", "id": "PM-E9E-2", "clase": "devuelto", "cent": 1815, "fecha": "2026-12-02", "estado_gc": "chargeback_settled"}]'::jsonb),
  ('e9e00000-0000-4000-8000-0000000000b2', 'e9e00000-0000-4000-8000-0000000000c1', 'e9e00000-0000-4000-8000-000000000011', 'e9e00000-0000-4000-8000-0000000000a2',
   '2026-12', 'cobrado', 0, null, 'gocardless',
   '[{"via": "gocardless", "id": "PM-E9E-9", "clase": "cobrado", "cent": 3630, "fecha": "2026-12-02", "estado_gc": "paid_out"}]'::jsonb);
set local session_replication_role = origin;

-- 1 · La 1318, y K14 como el servidor ──────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261210T1318_e9e_k14_solo.sql
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
do $$
declare d jsonb; g jsonb; v_at timestamptz; v_ord text;
begin
  d := public.conta_banco_cobros_datos('e9e00000-0000-4000-8000-000000000011');
  if not (d->>'aplica')::boolean or jsonb_array_length(d->'entradas') <> 3 then raise exception 'PRUEBA E9E 1a: el servidor lee la empresa: %', d - 'clientes'; end if;
  if jsonb_array_length(d->'recibos') <> 2 or not exists (select 1 from jsonb_array_elements(d->'recibos') r where r->>'gc_id' = 'PM-E9E-2') then
    raise exception 'PRUEBA E9E 1b: las dos devueltas, también la «settled»: %', d->'recibos';
  end if;
  -- Lo que escribiría el motor: la de C1, por confirmar (propuesta C1); la de 38,30 y la de 10,00, sin cliente.
  g := public.conta_banco_cobros_guardar('e9e00000-0000-4000-8000-000000000011', jsonb_build_array(
    jsonb_build_object('movement_id', 'e9e00000-0000-4000-8000-0000000000d1', 'fecha', '2026-12-05', 'importe', 36.30, 'via', 'transferencia', 'estado', 'por_confirmar',
      'party_id', 'e9e00000-0000-4000-8000-0000000000a1', 'porque', 'El que paga: «ZETAUNO INVENTADO» se parece, pero no basta (1 palabra)', 'ordenante', 'ZETAUNO INVENTADO'),
    jsonb_build_object('movement_id', 'e9e00000-0000-4000-8000-0000000000d2', 'fecha', '2026-12-06', 'importe', 38.30, 'via', 'transferencia', 'estado', 'sin_cliente',
      'party_id', null, 'porque', 'Ningún cliente se llama «PAGADOR DESCONOCIDO»', 'ordenante', 'PAGADOR DESCONOCIDO'),
    jsonb_build_object('movement_id', 'e9e00000-0000-4000-8000-0000000000d3', 'fecha', '2026-12-07', 'importe', 10.00, 'via', 'transferencia', 'estado', 'sin_cliente',
      'party_id', null, 'porque', 'Ningún cliente se llama «OTRO DESCONOCIDO»', 'ordenante', '  ')), 'k14-1');
  if (g->>'guardadas')::int <> 3 then raise exception 'PRUEBA E9E 1c: tres guardadas: %', g; end if;
  select ordenante into v_ord from public.conta_banco_cobro where movement_id = 'e9e00000-0000-4000-8000-0000000000d1';
  if v_ord is distinct from 'ZETAUNO INVENTADO' then raise exception 'PRUEBA E9E 1d: el ordenante guardado: %', v_ord; end if;
  select ordenante into v_ord from public.conta_banco_cobro where movement_id = 'e9e00000-0000-4000-8000-0000000000d3';
  if v_ord is not null then raise exception 'PRUEBA E9E 1e: un ordenante en blanco es null: «%»', v_ord; end if;
  select banco_cruzado_at into v_at from public.conta_cobro_gocardless where company_id = 'e9e00000-0000-4000-8000-000000000011';
  if v_at is null then raise exception 'PRUEBA E9E 1f: la pasada no ha dejado su hora.'; end if;
end $$;

-- 2 · Recibos y cobros: las propuestas de cada recibo ──────────────────────────────────────────────────────────────────
do $$
declare l jsonb; r1 jsonb; r2 jsonb; p jsonb;
begin
  l := public.conta_recibos_cobros('e9e00000-0000-4000-8000-000000000011', '2026-12');
  if l->>'banco_cruzado_at' is null then raise exception 'PRUEBA E9E 2a: falta la hora del cruce: %', l - 'recibos'; end if;
  select x into r1 from jsonb_array_elements(l->'recibos') x where x->>'id' = 'e9e00000-0000-4000-8000-0000000000b1';
  select x into r2 from jsonb_array_elements(l->'recibos') x where x->>'id' = 'e9e00000-0000-4000-8000-0000000000b2';
  p := r1->'propuestas';
  if jsonb_array_length(p) <> 2 then raise exception 'PRUEBA E9E 2b: dos propuestas para el devuelto, y salen %', p; end if;
  if p->0->>'movement_id' <> 'e9e00000-0000-4000-8000-0000000000d1' or p->0->>'por' <> 'cliente' or p->0->>'ordenante' <> 'ZETAUNO INVENTADO'
     or (p->0->>'cent')::int <> 3630 or p->0->>'fecha' <> '2026-12-05' or p->0->>'porque' not like 'Sumied cree que es de este cliente:%' then
    raise exception 'PRUEBA E9E 2c: primero la de su cliente: %', p->0;
  end if;
  if p->1->>'movement_id' <> 'e9e00000-0000-4000-8000-0000000000d2' or p->1->>'por' <> 'importe' or p->1->>'porque' <> 'Trae justo lo que debe: 38,30 €' then
    raise exception 'PRUEBA E9E 2d: luego la del importe (una cuota con su recargo): %', p->1;
  end if;
  if r2->'propuestas' <> '[]'::jsonb then raise exception 'PRUEBA E9E 2e: un recibo cobrado no lleva propuestas: %', r2->'propuestas'; end if;
  -- Una persona decide que la de 38,30 no es de ningún cliente: deja de proponerse.
  update public.conta_banco_cobro set decidido_ninguno = true, decidido_en = now() where movement_id = 'e9e00000-0000-4000-8000-0000000000d2';
  l := public.conta_recibos_cobros('e9e00000-0000-4000-8000-000000000011', '2026-12');
  select x into r1 from jsonb_array_elements(l->'recibos') x where x->>'id' = 'e9e00000-0000-4000-8000-0000000000b1';
  if jsonb_array_length(r1->'propuestas') <> 1 then raise exception 'PRUEBA E9E 2f: lo decidido no se propone: %', r1->'propuestas'; end if;
end $$;

-- 3 · Ni otra cuenta ni quien no administra ─────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "e9e00000-0000-4000-8000-0000000000f9", "role": "authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_banco_cobros_datos('e9e00000-0000-4000-8000-000000000011');
    raise exception 'PRUEBA E9E 3a: un usuario de otra cuenta ha leído lo del banco.';
  exception when sqlstate 'P0002' then null;
  end;
  begin
    perform public.conta_recibos_cobros('e9e00000-0000-4000-8000-000000000011', '2026-12');
    raise exception 'PRUEBA E9E 3b: un usuario de otra cuenta ha leído los recibos.';
  exception when sqlstate 'P0002' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
-- Uno de la cuenta, sin ser administrador: no casa (como antes de la E9e).
set local session_replication_role = replica;
insert into public.user_profiles (user_id, account_id, role, active, display_name)
  values ('e9e00000-0000-4000-8000-0000000000f1', 'e9e00000-0000-4000-8000-0000000000c1', 'worker', true, 'PERSONA E9E DE PRUEBA');
set local session_replication_role = origin;
select set_config('request.jwt.claims', '{"sub": "e9e00000-0000-4000-8000-0000000000f1", "role": "authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_banco_cobros_datos('e9e00000-0000-4000-8000-000000000011');
    raise exception 'PRUEBA E9E 3c: quien no administra la cuenta ha leído lo del banco para casar.';
  exception when sqlstate '42501' or sqlstate 'P0002' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 4 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261210T1318_e9e_k14_solo.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_banco_cobro' and column_name = 'ordenante')
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cobro_gocardless' and column_name = 'banco_cruzado_at') then
    raise exception 'PRUEBA E9E 4a: la vuelta atrás no ha quitado las columnas.';
  end if;
  if exists (select 1 from public.funcion_respaldo where migracion = '20261210T1318_e9e_k14_solo') then
    raise exception 'PRUEBA E9E 4b: quedan respaldos de la 1318 (no se ha restaurado alguna función).';
  end if;
  if pg_get_functiondef('public.conta_banco_cobros_datos(uuid)'::regprocedure) like '%chargeback_settled%' then
    raise exception 'PRUEBA E9E 4c: conta_banco_cobros_datos no es la de antes.';
  end if;
end $$;

select 'PRUEBA E9E: bien' resultado;
rollback;
