-- supabase/staging/sql/20261216_foodint_contraasientos_misma_fecha_prueba.sql
--
-- SOLO STAGING. Prueba de 20261216T0300_foodint_contraasientos_misma_fecha y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.journal_entry.
--
-- En staging no existe la empresa de Foodint: se crea aquí, con su id, en la cuenta A de las semillas, con todo INVENTADO
-- (T11): sin nombres ni NIF de nadie. Lo que había en producción el 08/12, en pequeño:
--   · la cadena de asientos de la serie 4, con los mismos números, fechas y eslabones que la tanda comprueba: un asiento del
--     banco del 04/11 delante (no se toca); el 3381 del 05/11 anulado por el 3459 del 13/11 (572 al debe 21,16, 628 al
--     haber); en medio, uno del 09/11; el 3704 del 16/11 anulado por el 3706 del 19/11 (572 al debe 31,50, 410 al haber);
--     detrás, uno del 20/11 y otro con número mayor y fecha del 02/11 (en la serie 4 eso ya pasa);
--   · las huellas, con journal_huella y journal_entry_canonico, como _journal_entry_validar.
-- Los caminos: 2 la migración; 3 lo que deja (las dos fechas, los números, la cadena sin romper, los de detrás con su fecha,
-- el saldo de la 572 día a día: cambia solo del 05/11 al 12/11 y del 16/11 al 18/11 y a 30/11 es el mismo); 4 otra vez la
-- migración no hace nada; 5 la vuelta atrás lo deja como estaba (las mismas huellas) y quita el respaldo; 6 otra vez delante.
-- sin usuario: son datos que aplica el workflow de producción (la 0300) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CONTRAASIENTOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9') then
    raise exception 'PRUEBA CONTRAASIENTOS · 0: en esta base ya existe la empresa de Foodint: la prueba no la pisa.';
  end if;
  if to_regclass('public.conta_respaldo_contraasientos_fecha') is not null then
    raise exception 'PRUEBA CONTRAASIENTOS · 0: la 0300 ya está aplicada en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Preparar (como postgres, sin disparadores ni claves ajenas) -------------------------------------------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e   constant uuid := '658728c0-fcd7-46ef-a860-d4e5e6eb21d9';
  v_fy  constant uuid := 'cf000000-0000-4000-8000-0000000000f1';
  c572 uuid := gen_random_uuid(); c628 uuid := gen_random_uuid(); c410 uuid := gen_random_uuid(); c629 uuid := gen_random_uuid();
  v_prev text; r record;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Empresa de Prueba 0300', 'Prueba 0300', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_fy, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c572, v_acc, v_e, 'pymes', '57200001', '572', 'Banco de prueba', 'own', 'manual'),
    (c628, v_acc, v_e, 'pymes', '62800000', '628', 'Suministros', 'own', 'manual'),
    (c410, v_acc, v_e, 'pymes', '41000026', '410', 'Acreedor de prueba', 'own', 'manual'),
    (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual');

  -- id, nº, fecha, origen, estado, eslabón, anula a, anulado por, debe (cuenta, importe), haber (cuenta)
  create temp table _p (id uuid, numero int, fecha date, origen text, estado text, seq bigint, anula uuid, anulado_por uuid, debe uuid, haber uuid, importe numeric) on commit drop;
  insert into _p values
    ('cf000000-0000-4000-8000-000000000001', 3300, '2026-11-04', 'bank',     'validado', 15500, null, null, c629, c572, 10.00),
    ('cc17247c-0512-4e62-8a24-53e70ab1dcaf', 3381, '2026-11-05', 'bank',     'anulado',  15537, null, '6af96b04-9bb5-4f95-921c-c13634e04e8a', c628, c572, 21.16),
    ('cf000000-0000-4000-8000-000000000002', 3400, '2026-11-09', 'bank',     'validado', 15600, null, null, c572, c629, 159.30),
    ('6af96b04-9bb5-4f95-921c-c13634e04e8a', 3459, '2026-11-13', 'reversal', 'validado', 15661, 'cc17247c-0512-4e62-8a24-53e70ab1dcaf', null, c572, c628, 21.16),
    ('cf000000-0000-4000-8000-000000000003', 3600, '2026-11-14', 'bank',     'validado', 16000, null, null, c629, c572, 5.00),
    ('d0aa768e-e975-4332-afb3-6017cf37862c', 3704, '2026-11-16', 'bank',     'anulado',  16185, null, 'c8b7e68e-a7ca-4656-83df-56e456bbf5e5', c410, c572, 31.50),
    ('c8b7e68e-a7ca-4656-83df-56e456bbf5e5', 3706, '2026-11-19', 'reversal', 'validado', 16187, 'd0aa768e-e975-4332-afb3-6017cf37862c', null, c572, c410, 31.50),
    ('cf000000-0000-4000-8000-000000000004', 3710, '2026-11-20', 'bank',     'validado', 16190, null, null, c629, c572, 7.00),
    ('cf000000-0000-4000-8000-000000000005', 3720, '2026-11-02', 'bank',     'validado', 16195, null, null, c629, c572, 3.00);
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, status,
                                    validated_at, validated_by_name, chain_seq, hash, reverses_entry_id, voided_by_entry_id, voided_at, void_reason)
  select p.id, v_acc, v_e, v_fy, 4, p.numero, p.fecha, 'Prueba 0300 nº ' || p.numero, p.origen, coalesce(p.anula, gen_random_uuid()), p.estado,
         '2026-11-20 10:00+00', 'Prueba 0300', p.seq, 'pendiente', p.anula, p.anulado_por,
         case when p.estado = 'anulado' then timestamptz '2026-11-20 10:00+00' end, case when p.estado = 'anulado' then 'Deshecho en Bancos: prueba' end
    from _p p;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, p.id, 1, p.debe, p.importe, 0 from _p p
  union all
  select v_acc, v_e, p.id, 2, p.haber, 0, p.importe from _p p;
  -- Las huellas, como al validar.
  for r in select p.id from _p p order by p.seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
end $$;
set local session_replication_role = origin;

create temp table _antes on commit drop as
select e.id, e.entry_date, e.number, e.chain_seq, e.prev_hash, e.hash from public.journal_entry e where e.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9';
create function pg_temp.saldo(d date, c text) returns numeric language sql as $$
  select public.bank_saldo_diario('658728c0-fcd7-46ef-a860-d4e5e6eb21d9', d, c) $$;
create temp table _saldo_antes on commit drop as
select c, d::date dia, pg_temp.saldo(d::date, c) saldo
  from unnest(array['57200001', '62800000', '41000026']) c, generate_series(date '2026-11-01', date '2026-12-31', interval '1 day') d;
do $$ begin
  if public._conta_cadena_rota('658728c0-fcd7-46ef-a860-d4e5e6eb21d9') <> 0 then raise exception 'PRUEBA CONTRAASIENTOS · 1: la cadena montada ya está rota.'; end if;
  if pg_temp.saldo('2026-11-05', '57200001') <> -10.00 - 21.16 - 3.00 or pg_temp.saldo('2026-11-16', '57200001') <> -31.50 + 159.30 - 5.00 - 3.00 - 10.00 then
    raise exception 'PRUEBA CONTRAASIENTOS · 1: la 572 no cuenta dos veces lo deshecho (% / %): la prueba no distinguiría.',
      pg_temp.saldo('2026-11-05', '57200001'), pg_temp.saldo('2026-11-16', '57200001');
  end if;
  raise notice '1 OK: Foodint de prueba con los dos pares (05/11 → 13/11 y 16/11 → 19/11) y la cadena bien.';
end $$;

-- 2 · La migración ------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261216T0300_foodint_contraasientos_misma_fecha.sql

-- 3 · Lo que deja -------------------------------------------------------------------------------------------------------------
do $$
declare v_mal text;
begin
  if (select entry_date from public.journal_entry where id = '6af96b04-9bb5-4f95-921c-c13634e04e8a') <> date '2026-11-05'
     or (select entry_date from public.journal_entry where id = 'c8b7e68e-a7ca-4656-83df-56e456bbf5e5') <> date '2026-11-16' then
    raise exception 'PRUEBA CONTRAASIENTOS · 3: los contraasientos no llevan la fecha de su anulado.';
  end if;
  select string_agg(a.number::text, ', ') into v_mal from _antes a join public.journal_entry e on e.id = a.id
   where e.number <> a.number or e.chain_seq <> a.chain_seq or e.status not in ('validado', 'anulado')
      or (e.entry_date <> a.entry_date and a.id not in ('6af96b04-9bb5-4f95-921c-c13634e04e8a', 'c8b7e68e-a7ca-4656-83df-56e456bbf5e5'));
  if v_mal is not null then raise exception 'PRUEBA CONTRAASIENTOS · 3: cambia el número, el eslabón o la fecha de %.', v_mal; end if;
  select string_agg(a.number::text, ', ') into v_mal from _antes a join public.journal_entry e on e.id = a.id
   where (a.chain_seq < 15661 and e.hash <> a.hash) or (a.chain_seq >= 15661 and e.hash = a.hash);
  if v_mal is not null then raise exception 'PRUEBA CONTRAASIENTOS · 3: la huella de % no es la esperada (delante, igual; desde el 3459, rehecha).', v_mal; end if;
  if public._conta_cadena_rota('658728c0-fcd7-46ef-a860-d4e5e6eb21d9') <> 0 then raise exception 'PRUEBA CONTRAASIENTOS · 3: la cadena queda rota.'; end if;
  select string_agg(s.c || ' ' || s.dia || ' ' || s.saldo || '→' || pg_temp.saldo(s.dia, s.c), '; ') into v_mal from _saldo_antes s
   where pg_temp.saldo(s.dia, s.c) <> s.saldo + case
           when s.c = '57200001' and s.dia between '2026-11-05' and '2026-11-12' then 21.16
           when s.c = '62800000' and s.dia between '2026-11-05' and '2026-11-12' then -21.16
           when s.c = '57200001' and s.dia between '2026-11-16' and '2026-11-18' then 31.50
           when s.c = '41000026' and s.dia between '2026-11-16' and '2026-11-18' then -31.50
           else 0 end;
  if v_mal is not null then raise exception 'PRUEBA CONTRAASIENTOS · 3: saldos no esperados: %.', v_mal; end if;
  if pg_temp.saldo('2026-11-30', '57200001') <> (select saldo from _saldo_antes where c = '57200001' and dia = '2026-11-30') then
    raise exception 'PRUEBA CONTRAASIENTOS · 3: el saldo de la 572 a 30/11 cambia.';
  end if;
  if (select count(*) from public.conta_respaldo_contraasientos_fecha) <> 6 or (select count(*) from public.conta_respaldo_contraasientos_fecha where de_la_tanda) <> 2 then
    raise exception 'PRUEBA CONTRAASIENTOS · 3: el respaldo no tiene los 6 de la cadena desde el 3459 (2 de la tanda).';
  end if;
  if (select tgenabled from pg_trigger where tgrelid = 'public.journal_entry'::regclass and tgname = 'trg_journal_entry_inalterable') <> 'O' then
    raise exception 'PRUEBA CONTRAASIENTOS · 3: el candado de «inalterable» no queda encendido.';
  end if;
  raise notice '3 OK: los dos con la fecha de su anulado, los mismos números, la cadena rehecha y sin romper; la 572 a 30/11, %, como antes.', pg_temp.saldo('2026-11-30', '57200001');
end $$;
create temp table _despues on commit drop as
select e.id, e.entry_date, e.hash from public.journal_entry e where e.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9';

-- 4 · Otra vez: ya corregidos, no hace nada -----------------------------------------------------------------------------------
\i supabase/migrations/20261216T0300_foodint_contraasientos_misma_fecha.sql
do $$ begin
  if exists (select 1 from _despues d join public.journal_entry e on e.id = d.id where e.entry_date <> d.entry_date or e.hash <> d.hash)
     or (select count(*) from public.conta_respaldo_contraasientos_fecha) <> 6 then
    raise exception 'PRUEBA CONTRAASIENTOS · 4: pasada otra vez, cambia algo.';
  end if;
  raise notice '4 OK: pasada otra vez, no cambia nada.';
end $$;

-- 5 · La vuelta atrás ---------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261216T0300_foodint_contraasientos_misma_fecha.down.sql
do $$ begin
  if exists (select 1 from _antes a join public.journal_entry e on e.id = a.id
              where e.entry_date <> a.entry_date or e.hash is distinct from a.hash or e.prev_hash is distinct from a.prev_hash) then
    raise exception 'PRUEBA CONTRAASIENTOS · 5: la vuelta atrás no deja las fechas y las huellas de antes.';
  end if;
  if exists (select 1 from _saldo_antes s where pg_temp.saldo(s.dia, s.c) <> s.saldo) then
    raise exception 'PRUEBA CONTRAASIENTOS · 5: la vuelta atrás no deja los saldos de antes.';
  end if;
  if to_regclass('public.conta_respaldo_contraasientos_fecha') is not null then
    raise exception 'PRUEBA CONTRAASIENTOS · 5: la vuelta atrás no quita el respaldo.';
  end if;
  raise notice '5 OK: la vuelta atrás: el 13/11 y el 19/11 otra vez, las mismas huellas y los mismos saldos; sin respaldo.';
end $$;

-- 6 · Y otra vez delante ------------------------------------------------------------------------------------------------------
-- (las tablas temporales de la primera pasada siguen vivas hasta el ROLLBACK: fuera, como en una transacción nueva)
drop table if exists pg_temp._cf, pg_temp._cf_saldo;
\i supabase/migrations/20261216T0300_foodint_contraasientos_misma_fecha.sql
do $$ begin
  if exists (select 1 from _despues d join public.journal_entry e on e.id = d.id where e.entry_date <> d.entry_date or e.hash <> d.hash) then
    raise exception 'PRUEBA CONTRAASIENTOS · 6: otra vez delante, no queda como la primera vez.';
  end if;
  raise notice '6 OK: y otra vez delante, igual que la primera vez.';
end $$;

rollback;
