-- supabase/staging/sql/20261210_e9b3b_recibos_al_guardar_prueba.sql
--
-- SOLO STAGING. Prueba de la E9b · paso 3 (20261210T1700_e9b3b_recibos_al_guardar), con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. Lo que añade: public.conta_recibos_control_rehacer(uuid,text).
-- Sobre datos inventados (todo de ceros, T11), una cuenta y una empresa nuevas con dos clientes:
--   C1 · una cuota de GoCardless devuelta el 02/12/2026 (72,60 €);
--   C2 · una cuota devuelta el 02/11/2026 (36,30 €), que se arrastra a diciembre.
--   0. Los recibos de diciembre, como los deja la lectura de la noche (conta_recibos_control_igualar, el servidor): los
--      dos devueltos, sin nada cobrado.
--   1. K14 casa dos entradas del banco de diciembre (lo que deja «Guardar» en «Cobrado por otra vía»): 74,60 € de C1 (la
--      cuota y 2,00 € de recargo) y 38,30 € de C2 (la de noviembre y su recargo).
--   2. Como el administrador de la cuenta: conta_recibos_control_rehacer(empresa, '2026-12') rehace diciembre y los meses
--      siguientes hasta el que viene. C1 queda con lo cobrado (74,60 €) y su línea del banco; C2, con lo de noviembre
--      pagado (pagado_el) y en «pagado». Es lo mismo que haría la lectura de la noche: se compara con igualar a mano.
--   3. Un usuario de otra cuenta: P0002. Uno de la cuenta que no administra: 42501. Un mes mal escrito: 22023.
--   4. La vuelta atrás: la función, fuera.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E9B3B: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_recibos_control_igualar(uuid,text)') is null or to_regprocedure('public._conta_banco_cobro_empresa(uuid)') is null then
    raise exception 'PRUEBA E9B3B: faltan la A19 (conta_recibos_control_igualar) o la K14 (_conta_banco_cobro_empresa).';
  end if;
end $$;
set local statement_timeout = '120s';

-- Lo inventado (dentro del ROLLBACK), sin los disparadores de alta de cuenta.
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('e9b3b000-0000-4000-8000-0000000000c1', 'Cuenta E9b3b de Prueba', 'e9b3b-prueba-cuenta');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('e9b3b000-0000-4000-8000-000000000011', 'e9b3b000-0000-4000-8000-0000000000c1', 'GESTORIA E9B3B DE PRUEBA SL', 'B00000000');
insert into public.party (id, account_id, name, tax_id) values
  ('e9b3b000-0000-4000-8000-0000000000a1', 'e9b3b000-0000-4000-8000-0000000000c1', 'CLIENTE ZETAUNO INVENTADO SL', 'B00000001'),
  ('e9b3b000-0000-4000-8000-0000000000a2', 'e9b3b000-0000-4000-8000-0000000000c1', 'CLIENTE ZETADOS INVENTADO SL', 'B00000002');
insert into public.conta_gc_mandato (account_id, company_id, gc_id, gc_cliente_id) values
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'MD-E9B3B-1', 'CU-E9B3B-1'),
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'MD-E9B3B-2', 'CU-E9B3B-2');
insert into public.conta_cobro_cliente (account_id, company_id, party_id, gc_cliente_id) values
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'e9b3b000-0000-4000-8000-0000000000a1', 'CU-E9B3B-1'),
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'e9b3b000-0000-4000-8000-0000000000a2', 'CU-E9B3B-2');
insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, descripcion, motivo_es, causa) values
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'PM-E9B3B-1', 'MD-E9B3B-1', 'failed', date '2026-12-02', 72.60, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds'),
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'PM-E9B3B-2', 'MD-E9B3B-2', 'failed', date '2026-11-02', 36.30, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds');
insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept) values
  ('e9b3b000-0000-4000-8000-0000000000d1', 'e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'e9b3b000-0000-4000-8000-0000000000e1',
   'e9b3b000-0000-4000-8000-0000000000e2', date '2026-12-09', date '2026-12-09', 74.60, 'e9b3b-1', 'e9b3b-1', 'TRANSFERENCIA, ZETAUNO INVENTADO, Recibo'),
  ('e9b3b000-0000-4000-8000-0000000000d2', 'e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'e9b3b000-0000-4000-8000-0000000000e1',
   'e9b3b000-0000-4000-8000-0000000000e2', date '2026-12-08', date '2026-12-08', 38.30, 'e9b3b-2', 'e9b3b-2', 'TRANSFERENCIA, ZETADOS INVENTADO, Recibo');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  ('e9b3b000-0000-4000-8000-0000000000f1', 'e9b3b000-0000-4000-8000-0000000000c1', 'admin', true, 'ADMINISTRADORA E9B3B DE PRUEBA'),
  ('e9b3b000-0000-4000-8000-0000000000f2', 'e9b3b000-0000-4000-8000-0000000000c1', 'worker', true, 'PERSONA E9B3B DE PRUEBA');
set local session_replication_role = origin;

-- 0 · Los recibos de diciembre, como los deja la noche ─────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
select public.conta_recibos_control_igualar('e9b3b000-0000-4000-8000-000000000011', '2026-12');
do $$
declare n int;
begin
  select count(*) into n from public.conta_recibo_control where company_id = 'e9b3b000-0000-4000-8000-000000000011' and mes = '2026-12' and estado = 'devuelto' and cobrado_cent = 0;
  if n <> 2 then raise exception 'PRUEBA E9B3B 0: los dos recibos de diciembre, devueltos y sin cobrar, y salen %.', n; end if;
end $$;
select set_config('request.jwt.claims', '', true);

-- 1 · Lo que K14 deja al guardar: las dos entradas casadas con sus cuotas (como conta_banco_cobros_guardar) ────────────────
set local session_replication_role = replica;
insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, recargo, cobro, mes, motor, calculado_en) values
  ('e9b3b000-0000-4000-8000-0000000000d1', 'e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', date '2026-12-09', 74.60, 'transferencia', 'casado',
   'e9b3b000-0000-4000-8000-0000000000a1', 'Lo ha dicho una persona', 2, 0, date '2026-12-01', 'k14-prueba', now()),
  ('e9b3b000-0000-4000-8000-0000000000d2', 'e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', date '2026-12-08', 38.30, 'transferencia', 'casado',
   'e9b3b000-0000-4000-8000-0000000000a2', 'Lo ha dicho una persona', 2, 0, date '2026-12-01', 'k14-prueba', now());
insert into public.conta_banco_cobro_recibo (account_id, company_id, movement_id, gc_id, importe) values
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'e9b3b000-0000-4000-8000-0000000000d1', 'PM-E9B3B-1', 72.60),
  ('e9b3b000-0000-4000-8000-0000000000c1', 'e9b3b000-0000-4000-8000-000000000011', 'e9b3b000-0000-4000-8000-0000000000d2', 'PM-E9B3B-2', 36.30);
set local session_replication_role = origin;

-- 2 · El administrador rehace, en ese momento ──────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261210T1700_e9b3b_recibos_al_guardar.sql
select set_config('request.jwt.claims', '{"sub": "e9b3b000-0000-4000-8000-0000000000f1", "role": "authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb; v1 public.conta_recibo_control; v2 public.conta_recibo_control; l jsonb;
begin
  r := public.conta_recibos_control_rehacer('e9b3b000-0000-4000-8000-000000000011', '2026-12');
  if jsonb_array_length(r->'meses') < 2 or r->'meses'->0->>'mes' <> '2026-12' or coalesce(r->>'frase', '') not like 'Recibos de 2026-12:%' then
    raise exception 'PRUEBA E9B3B 2a: diciembre y hasta el mes que viene, con su frase: %', r;
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare v1 public.conta_recibo_control; v2 public.conta_recibo_control; l jsonb; antes jsonb; despues jsonb;
begin
  select * into v1 from public.conta_recibo_control where company_id = 'e9b3b000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9b3b000-0000-4000-8000-0000000000a1';
  if v1.cobrado_cent <> 7460 or v1.cobrado_el <> date '2026-12-09' then raise exception 'PRUEBA E9B3B 2b: C1, cobrado 74,60 € el 09/12: % el %', v1.cobrado_cent, v1.cobrado_el; end if;
  select x into l from jsonb_array_elements(v1.lineas) x where x->>'id' = 'mov:e9b3b000-0000-4000-8000-0000000000d1';
  if l is null or l->>'clase' <> 'cobrado' or (l->>'cent')::int <> 7460 then raise exception 'PRUEBA E9B3B 2c: C1, la línea del banco: %', v1.lineas; end if;
  select * into v2 from public.conta_recibo_control where company_id = 'e9b3b000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9b3b000-0000-4000-8000-0000000000a2';
  select x into l from jsonb_array_elements(v2.lineas) x where x->>'id' = 'PM-E9B3B-2';
  if l is null or l->>'clase' <> 'pagado' or l->>'pagado_el' <> '2026-12-08' then raise exception 'PRUEBA E9B3B 2d: C2, lo de noviembre pagado el 08/12: %', v2.lineas; end if;
  if v2.estado <> 'cobrado' and v2.estado <> 'pagado' then raise exception 'PRUEBA E9B3B 2e: C2 ya no debe nada y está %', v2.estado; end if;
  -- Lo mismo que la noche: igualar otra vez (el servidor) no cambia nada.
  select jsonb_agg(to_jsonb(x) - 'igualado_at' - 'cambiado_at' - 'updated_at' order by x.id) into antes from public.conta_recibo_control x where x.company_id = 'e9b3b000-0000-4000-8000-000000000011';
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  perform public.conta_recibos_control_igualar('e9b3b000-0000-4000-8000-000000000011', '2026-12');
  perform set_config('request.jwt.claims', '', true);
  select jsonb_agg(to_jsonb(x) - 'igualado_at' - 'cambiado_at' - 'updated_at' order by x.id) into despues from public.conta_recibo_control x where x.company_id = 'e9b3b000-0000-4000-8000-000000000011';
  if antes is distinct from despues then raise exception 'PRUEBA E9B3B 2f: la noche lo dejaría distinto.'; end if;
end $$;

-- 3 · Ni otra cuenta, ni quien no administra, ni un mes mal escrito ─────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "e9b3b000-0000-4000-8000-0000000000f9", "role": "authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_recibos_control_rehacer('e9b3b000-0000-4000-8000-000000000011', '2026-12');
    raise exception 'PRUEBA E9B3B 3a: un usuario de otra cuenta ha rehecho los recibos.';
  exception when sqlstate 'P0002' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub": "e9b3b000-0000-4000-8000-0000000000f2", "role": "authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_recibos_control_rehacer('e9b3b000-0000-4000-8000-000000000011', '2026-12');
    raise exception 'PRUEBA E9B3B 3b: quien no administra la cuenta ha rehecho los recibos.';
  exception when sqlstate '42501' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub": "e9b3b000-0000-4000-8000-0000000000f1", "role": "authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_recibos_control_rehacer('e9b3b000-0000-4000-8000-000000000011', '2026-13');
    raise exception 'PRUEBA E9B3B 3c: un mes mal escrito ha pasado.';
  exception when sqlstate '22023' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 4 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261210T1700_e9b3b_recibos_al_guardar.down.sql
do $$ begin
  if to_regprocedure('public.conta_recibos_control_rehacer(uuid,text)') is not null then raise exception 'PRUEBA E9B3B 4a: la función sigue.'; end if;
end $$;

select 'PRUEBA E9B3B: bien' resultado;
rollback;
