-- supabase/staging/sql/20261213_f01_subcuentas_renumerar_prueba.sql
--
-- SOLO STAGING. Prueba del F01 (20261213T0200_f01_subcuentas_renumerar y 20261213T0201_f01_frango_subcuentas_erp10), que
-- el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que
-- cambia: public.company_account_log (su CHECK company_account_log_que_check solo se amplía con «subcuenta_renumerada»); y lo nuevo:
-- public._conta_subcuentas_renumerar(uuid,jsonb,text,text) y public.conta_subcuenta_renumerada.
--
-- En la gestoría de la cuenta del núcleo (semilla K02). Las subcuentas y los asientos son inventados, dentro de la
-- transacción (T11). Por sus caminos (regla 10):
--   1. Tres subcuentas propias (43009001, 43009002 y 57209001) y dos asientos validados (cadena de huellas) que las usan.
--   2. Renumerar cruzando: 43009001→43009002, 43009002→43009003 y 57209001→57209002. Los apuntes siguen en la misma
--      subcuenta (mismo id) con el número nuevo; los saldos por número se mueven con ellas; la cadena, íntegra; el
--      respaldo y el historial (company_account_log «subcuenta_renumerada»).
--   3. Lo que no se puede: un «de» que no existe; un «a» que ya existe y el lote no deja libre; un número repetido;
--      un código de otras cifras. Nada cambia.
--   4. La 0201 en staging no hace nada (FRANGO no está).
--   5. La vuelta atrás de las dos: quita la función y la tabla, y el CHECK como estaba.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA F01: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_subcuentas_renumerar(uuid,jsonb,text,text)') is null then raise exception 'PRUEBA F01 · 0: falta la 0200 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA F01 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _f01 (clave text primary key, valor text) on commit drop;
grant all on _f01 to authenticated;

-- 1 · Tres subcuentas y dos asientos validados ------------------------------------------------------------------------
do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_plan text; v_y uuid; v_e uuid; n int;
begin
  select plan into v_plan from public.company_account where company_id = emp limit 1;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (a, emp, v_plan, '43009001', '4300', 'Cliente F01 uno', 'own', 'manual', 'prueba F01'),
         (a, emp, v_plan, '43009002', '4300', 'Cliente F01 dos', 'own', 'manual', 'prueba F01'),
         (a, emp, v_plan, '57209001', '572', 'Banco F01', 'own', 'manual', 'prueba F01');
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-10' between starts_on and ends_on;
  for n in 1..2 loop
    insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type)
    values (a, emp, v_y, 1, date '2026-11-10' + n, 'Prueba F01 ' || n, 'manual') returning id into v_e;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, is_common)
    select a, emp, v_e, x.p, c.id, x.d, x.h, true
      from (values (1, '57209001', 100 * n, 0), (2, case when n = 1 then '43009001' else '43009002' end, 0, 100 * n)) x(p, code, d, h)
      join public.company_account c on c.company_id = emp and c.code = x.code;
    insert into _f01 values ('asiento' || n, v_e::text);
  end loop;
  insert into _f01 select 'id' || code, id::text from public.company_account where company_id = emp and code in ('43009001', '43009002', '57209001');
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.journal_entry_validar((select valor::uuid from _f01 where clave = 'asiento1'), 'Prueba F01');
  perform public.journal_entry_validar((select valor::uuid from _f01 where clave = 'asiento2'), 'Prueba F01');
end $$;
reset role;
do $$ begin
  if (select count(*) from public.journal_entry where id in (select valor::uuid from _f01 where clave like 'asiento%') and chain_seq is not null) <> 2 then
    raise exception 'PRUEBA F01 · 1: los dos asientos tendrían que estar en la cadena.';
  end if;
  if public._conta_cadena_rota('c0e20000-0000-4000-8000-0000000000e3') <> 0 then raise exception 'PRUEBA F01 · 1: la cadena ya estaba rota.'; end if;
  raise notice 'PRUEBA F01 · 1: tres subcuentas y dos asientos validados. OK';
end $$;

-- 2 · Renumerar cruzando ----------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v_hash text; v_hash2 text;
begin
  select hash into v_hash from public.journal_entry where id = (select valor::uuid from _f01 where clave = 'asiento1');
  r := public._conta_subcuentas_renumerar(emp, '[
    {"de":"43009001","a":"43009002","nombre":"Cliente F01 uno (renumerada)"},
    {"de":"43009002","a":"43009003"},
    {"de":"57209001","a":"57209002"}]', 'Prueba F01', 'prueba F01');
  if (r->>'subcuentas')::int <> 3 then raise exception 'PRUEBA F01 · 2: tendrían que ser 3 (%)', r; end if;
  if (select code from public.company_account where id = (select valor::uuid from _f01 where clave = 'id43009001')) <> '43009002'
     or (select name from public.company_account where id = (select valor::uuid from _f01 where clave = 'id43009001')) <> 'Cliente F01 uno (renumerada)'
     or (select code from public.company_account where id = (select valor::uuid from _f01 where clave = 'id43009002')) <> '43009003'
     or (select code from public.company_account where id = (select valor::uuid from _f01 where clave = 'id57209001')) <> '57209002' then
    raise exception 'PRUEBA F01 · 2: los números no son los nuevos.';
  end if;
  if exists (select 1 from public.company_account where company_id = emp and code in ('43009001', '57209001')) then
    raise exception 'PRUEBA F01 · 2: siguen los números viejos.';
  end if;
  -- Los apuntes, en la misma subcuenta: el saldo de la 43009002 es ahora el del primer asiento (100 al haber).
  if (select sum(l.credit - l.debit) from public.journal_line l join public.company_account c on c.id = l.company_account_id
       where c.company_id = emp and c.code = '43009002' and l.entry_id in (select valor::uuid from _f01 where clave like 'asiento%')) <> 100 then
    raise exception 'PRUEBA F01 · 2: el saldo de la 43009002 tendría que ser 100.';
  end if;
  if public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA F01 · 2: la cadena no cuadra después.'; end if;
  select hash into v_hash2 from public.journal_entry where id = (select valor::uuid from _f01 where clave = 'asiento1');
  if v_hash2 = v_hash then raise exception 'PRUEBA F01 · 2: la huella tendría que ser otra (lleva el número).'; end if;
  if (select count(*) from public.conta_subcuenta_renumerada where company_id = emp) <> 3
     or (select count(*) from public.conta_subcuenta_renumerada where company_id = emp and jsonb_array_length(cadena_antes) > 0) <> 1 then
    raise exception 'PRUEBA F01 · 2: el respaldo no está.';
  end if;
  if (select count(*) from public.company_account_log where company_id = emp and que = 'subcuenta_renumerada') <> 3 then
    raise exception 'PRUEBA F01 · 2: el historial no está.';
  end if;
  raise notice 'PRUEBA F01 · 2: renumeradas cruzando, los apuntes con ellas y la cadena íntegra. OK';
end $$;

-- 3 · Lo que no se puede ----------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_mal int := 0; c jsonb;
begin
  foreach c in array array[
    '[{"de":"43009009","a":"43009008"}]'::jsonb,                                     -- no existe
    '[{"de":"43009002","a":"57209002"}]'::jsonb,                                     -- ya existe y no queda libre
    '[{"de":"43009002","a":"43009007"},{"de":"43009003","a":"43009007"}]'::jsonb,   -- repetido
    '[{"de":"43009002","a":"4300900"}]'::jsonb] loop                                 -- otras cifras
    begin
      perform public._conta_subcuentas_renumerar(emp, c, 'Prueba F01', 'prueba F01');
    exception when others then v_mal := v_mal + 1;
    end;
  end loop;
  if v_mal <> 4 then raise exception 'PRUEBA F01 · 3: % de 4 pararon.', v_mal; end if;
  if (select code from public.company_account where id = (select valor::uuid from _f01 where clave = 'id43009001')) <> '43009002' then
    raise exception 'PRUEBA F01 · 3: algo cambió.';
  end if;
  raise notice 'PRUEBA F01 · 3: lo que no se puede, para y no cambia nada. OK';
end $$;

-- 4 · La 0201 en staging: FRANGO no está, no hace nada ----------------------------------------------------------------
\i supabase/migrations/20261213T0201_f01_frango_subcuentas_erp10.sql
do $$ begin
  if (select count(*) from public.company_account_log where que = 'subcuenta_renumerada') <> 3 then raise exception 'PRUEBA F01 · 4: la 0201 cambió algo.'; end if;
  raise notice 'PRUEBA F01 · 4: la 0201 sin FRANGO no hace nada. OK';
end $$;

-- 5 · La vuelta atrás --------------------------------------------------------------------------------------------------
delete from public.company_account_log where que = 'subcuenta_renumerada' and company_id = 'c0e20000-0000-4000-8000-0000000000e3';
\i supabase/vuelta-atras/20261213T0201_f01_frango_subcuentas_erp10.down.sql
\i supabase/vuelta-atras/20261213T0200_f01_subcuentas_renumerar.down.sql
do $$ begin
  if to_regprocedure('public._conta_subcuentas_renumerar(uuid,jsonb,text,text)') is not null or to_regclass('public.conta_subcuenta_renumerada') is not null then
    raise exception 'PRUEBA F01 · 5: siguen la función o la tabla.';
  end if;
  if strpos(pg_get_constraintdef((select oid from pg_constraint where conname = 'company_account_log_que_check')), 'subcuenta_renumerada') > 0 then
    raise exception 'PRUEBA F01 · 5: el CHECK sigue ampliado.';
  end if;
  raise notice 'PRUEBA F01 · 5: la vuelta atrás lo deja como estaba. OK';
end $$;
rollback;
