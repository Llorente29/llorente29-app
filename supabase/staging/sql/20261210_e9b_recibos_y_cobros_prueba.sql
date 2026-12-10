-- supabase/staging/sql/20261210_e9b_recibos_y_cobros_prueba.sql
--
-- SOLO STAGING. Prueba de la E9b (20261210T0625: conta_recibos_cobros, lo que lee la pantalla «Recibos y cobros»), con \i
-- dentro de la transacción y ROLLBACK: staging no cambia. La función solo lee, así que la prueba EJECUTA su cuerpo (un
-- plpgsql no comprueba tablas ni columnas al crearse) sobre datos inventados dentro del ROLLBACK (todo de ceros, T11):
--   · una cuenta y una empresa nuevas, con dos clientes:
--       R1 · un recibo devuelto de diciembre con una cuota de GoCardless y su historial;
--       R2 · un recibo anulado (A19c: solo cuotas anuladas) con su motivo;
--   · un pagador de GoCardless sin ficha con una cuota devuelta de diciembre.
--   1. Como el servicio: los dos recibos numerados por orden de llegada, con su cliente, sus líneas y su historial; el
--      anulado con su motivo; el pagador sin ficha detrás (número 3) con su cuota; un mes mal escrito, 22023.
--   2. Como un usuario de otra cuenta: P0002 («Esa empresa no está»).
--   3. La vuelta atrás: fuera la función.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E9B: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_recibo_control') is null then raise exception 'PRUEBA E9B: falta la A19 (conta_recibo_control).'; end if;
end $$;

-- Lo inventado (dentro del ROLLBACK), sin los disparadores de alta de cuenta.
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('e9b00000-0000-4000-8000-0000000000c1', 'Cuenta E9b de Prueba', 'e9b-prueba-cuenta');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('e9b00000-0000-4000-8000-000000000011', 'e9b00000-0000-4000-8000-0000000000c1', 'GESTORIA E9B DE PRUEBA SL', 'B00000000');
insert into public.party (id, account_id, name, tax_id) values
  ('e9b00000-0000-4000-8000-0000000000a1', 'e9b00000-0000-4000-8000-0000000000c1', 'CLIENTE E9B UNO DE PRUEBA SL', 'B00000001'),
  ('e9b00000-0000-4000-8000-0000000000a2', 'e9b00000-0000-4000-8000-0000000000c1', 'CLIENTE E9B DOS DE PRUEBA SL', 'B00000002');
insert into public.conta_recibo_control (id, account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, motivo_devuelto, forma_pago, anulado_motivo, lineas) values
  ('e9b00000-0000-4000-8000-0000000000b1', 'e9b00000-0000-4000-8000-0000000000c1', 'e9b00000-0000-4000-8000-000000000011', 'e9b00000-0000-4000-8000-0000000000a1',
   '2026-12', 'devuelto', 7260, date '2026-12-04', 'Sin saldo en la cuenta', 'gocardless', null,
   '[{"via": "gocardless", "id": "PM-E9B-1", "clase": "devuelto", "cent": 7260, "fecha": "2026-12-04", "motivo": "Sin saldo en la cuenta", "concepto": "GESTORIA MENSUAL", "estado_gc": "failed", "causa": "insufficient_funds"}]'::jsonb),
  ('e9b00000-0000-4000-8000-0000000000b2', 'e9b00000-0000-4000-8000-0000000000c1', 'e9b00000-0000-4000-8000-000000000011', 'e9b00000-0000-4000-8000-0000000000a2',
   '2026-12', 'anulado', 0, null, null, null, 'Sus cuotas de este mes están anuladas en GoCardless (canceladas antes de cobrarse): no es deuda.',
   '[{"via": "gocardless", "id": "PM-E9B-2", "clase": "anulada", "cent": 5300, "fecha": "2026-12-04", "motivo": null, "concepto": "GESTORIA MENSUAL", "estado_gc": "cancelled"}]'::jsonb);
insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien, cuando) values
  ('e9b00000-0000-4000-8000-0000000000c1', 'e9b00000-0000-4000-8000-000000000011', 'e9b00000-0000-4000-8000-0000000000b1', null, 'devuelto', 'Recibo de 2026-12: devuelto, según GoCardless y el banco.', 'GoCardless', timestamptz '2026-12-04 09:00:00+01'),
  ('e9b00000-0000-4000-8000-0000000000c1', 'e9b00000-0000-4000-8000-000000000011', 'e9b00000-0000-4000-8000-0000000000b2', null, 'anulado', 'Recibo de 2026-12: anulado, según GoCardless y el banco.', 'GoCardless', timestamptz '2026-12-05 09:00:00+01');
insert into public.conta_gc_cliente (account_id, company_id, gc_id, nombre, nif) values
  ('e9b00000-0000-4000-8000-0000000000c1', 'e9b00000-0000-4000-8000-000000000011', 'CU-E9B-9', 'PAGADOR E9B SIN FICHA', null);
insert into public.conta_gc_mandato (account_id, company_id, gc_id, gc_cliente_id) values
  ('e9b00000-0000-4000-8000-0000000000c1', 'e9b00000-0000-4000-8000-000000000011', 'MD-E9B-9', 'CU-E9B-9');
insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, motivo_es, causa, devuelto_el, descripcion) values
  ('e9b00000-0000-4000-8000-0000000000c1', 'e9b00000-0000-4000-8000-000000000011', 'PM-E9B-9', 'MD-E9B-9', 'failed', date '2026-12-04', 157.30, 'Sin saldo en la cuenta', 'insufficient_funds', date '2026-12-04', 'GESTORIA MENSUAL');
set local session_replication_role = origin;

-- 1 · La 0625, y lo que lee como el servicio ───────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261210T0625_e9b_recibos_y_cobros.sql
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
do $$
declare l jsonb; r1 jsonb; r2 jsonb; sf jsonb;
begin
  l := public.conta_recibos_cobros('e9b00000-0000-4000-8000-000000000011', '2026-12');
  if jsonb_array_length(l->'recibos') <> 2 then raise exception 'PRUEBA E9B 1a: dos recibos, y salen %.', jsonb_array_length(l->'recibos'); end if;
  r1 := l->'recibos'->0; r2 := l->'recibos'->1;
  if (r1->>'numero')::int <> 1 or r1->>'id' <> 'e9b00000-0000-4000-8000-0000000000b1' or (r2->>'numero')::int <> 2 then
    raise exception 'PRUEBA E9B 1b: por orden de llegada, R1 es el 1 y R2 el 2: % y %.', r1->>'numero', r2->>'numero';
  end if;
  if r1->>'nombre' <> 'CLIENTE E9B UNO DE PRUEBA SL' or r1->>'nif' <> 'B00000001' or r1->>'estado' <> 'devuelto' or (r1->>'devuelto_cent')::int <> 7260 then
    raise exception 'PRUEBA E9B 1c: el recibo 1 no cuadra: %', r1 - 'lineas' - 'historial';
  end if;
  if jsonb_array_length(r1->'lineas') <> 1 or jsonb_array_length(r1->'historial') <> 1 or r1->'facturas' <> '[]'::jsonb then
    raise exception 'PRUEBA E9B 1d: una línea, un paso de historial y ninguna factura: %', r1->'lineas';
  end if;
  if r2->>'estado' <> 'anulado' or r2->>'anulado_motivo' not like '%anuladas en GoCardless%' or r2->'lineas'->0->>'clase' <> 'anulada' then
    raise exception 'PRUEBA E9B 1e: el anulado, con su motivo y su línea anulada: %', r2;
  end if;
  if jsonb_array_length(l->'sin_ficha') <> 1 then raise exception 'PRUEBA E9B 1f: un pagador sin ficha, y salen %.', l->'sin_ficha'; end if;
  sf := l->'sin_ficha'->0;
  if sf->>'gc_cliente_id' <> 'CU-E9B-9' or (sf->>'numero')::int <> 3 or (sf->'cuotas'->0->>'cent')::int <> 15730 or sf->'cuotas'->0->>'causa' <> 'insufficient_funds' then
    raise exception 'PRUEBA E9B 1g: el pagador sin ficha, detrás (3), con su cuota: %', sf;
  end if;
  if l->'bancos' <> '[]'::jsonb or not (l ? 'gocardless_leido_at') then raise exception 'PRUEBA E9B 1h: sin bancos ni lectura: %', l - 'recibos' - 'sin_ficha'; end if;
  begin
    perform public.conta_recibos_cobros('e9b00000-0000-4000-8000-000000000011', '2026-13');
    raise exception 'PRUEBA E9B 1i: un mes mal escrito tenía que parar.';
  exception when sqlstate '22023' then null;
  end;
end $$;

-- 2 · Un usuario de otra cuenta no la lee ────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "e9b00000-0000-4000-8000-0000000000f9", "role": "authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_recibos_cobros('e9b00000-0000-4000-8000-000000000011', '2026-12');
    raise exception 'PRUEBA E9B 2: un usuario de otra cuenta ha leído los recibos.';
  exception when sqlstate 'P0002' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 3 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261210T0625_e9b_recibos_y_cobros.down.sql
do $$ begin
  if to_regprocedure('public.conta_recibos_cobros(uuid,text)') is not null then raise exception 'PRUEBA E9B 3: la vuelta atrás no la ha quitado.'; end if;
end $$;

select 'PRUEBA E9B: bien' resultado;
rollback;
