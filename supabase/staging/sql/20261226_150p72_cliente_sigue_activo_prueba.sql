-- supabase/staging/sql/20261226_150p72_cliente_sigue_activo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261226T1710_150p72_cliente_sigue_activo, en una transacción con ROLLBACK.
--
--   1 · «Sigue activo»: activo, sin nada por confirmar y con quién lo dijo. El cálculo de siempre, al repetirse, no lo pisa.
--   2 · Cambiar a «ya no es cliente», y si después aparece un cobro activo vuelve a salir para mirar.
--   3 · Deshacerlo lo deja como lo calculó Sumied.
--   4 · Con cobro activo no se puede decir «ya no es cliente». Otra cuenta, no. La tabla no se escribe a mano.

\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA SIGUE: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_cliente_decidir(uuid,uuid,text)') is null then raise exception 'PRUEBA SIGUE · 0: falta la 1710 delante.'; end if;
end $$;
create temp table _s (p uuid, q uuid) on commit drop;
grant select on _s to authenticated;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; q uuid;
begin
  insert into public.party (account_id, name) values (a, 'Cliente Inventado Dudoso SL') returning id into p;
  insert into public.party (account_id, name) values (a, 'Cliente Inventado Que Paga SL') returning id into q;
  delete from public.conta_crm_cliente_estado where party_id in (p, q);
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, revisar, porque) values (p, a, 'inactivo', true, 'Sin cobro activo en GoCardless. En Bitrix24 figura como activo'), (q, a, 'activo', false, 'Cobro activo');
  insert into _s values (p, q);
end $$;
select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_p uuid := (select p from _s); v_q uuid := (select q from _s); r jsonb; e record;
begin
  r := public.conta_crm_cliente_decidir(a, v_p, 'sigue');
  select * into e from public.conta_crm_cliente_estado where party_id = v_p;
  if e.estado <> 'activo' or e.revisar or e.estimado or e.porque not like 'Lo confirmó %: sigue activo. Sin cobro activo%' then raise exception 'PRUEBA SIGUE · 1: %', to_jsonb(e); end if;
  begin perform public.conta_crm_cliente_decidir(a, v_q, 'ya_no'); raise exception 'PRUEBA SIGUE · 4 cobro activo' using errcode = 'XX001'; exception when sqlstate 'P0001' then null; end;
  begin insert into public.conta_crm_cliente_decision (party_id, account_id, decision, antes) values (v_q, a, 'sigue', '{}'); raise exception 'PRUEBA SIGUE · 4 a mano' using errcode = 'XX001'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  -- El cálculo se repite solo: escribe otra vez «inactivo, por revisar».
  update public.conta_crm_cliente_estado set estado = 'inactivo', revisar = true, porque = 'Sin cobro activo en GoCardless' where party_id = (select p from _s);
  if (select estado || revisar::text from public.conta_crm_cliente_estado where party_id = (select p from _s)) <> 'activofalse' then raise exception 'PRUEBA SIGUE · 1: el cálculo lo pisa'; end if;
end $$;
set local role authenticated;
select public.conta_crm_cliente_decidir('c01a0000-0000-4000-8000-00000000000a', (select p from _s), 'ya_no');
reset role;
do $$ begin
  if (select estado || revisar::text from public.conta_crm_cliente_estado where party_id = (select p from _s)) <> 'inactivofalse' then raise exception 'PRUEBA SIGUE · 2: ya no'; end if;
  update public.conta_crm_cliente_estado set estado = 'activo', revisar = false, porque = 'Cobro activo en GoCardless' where party_id = (select p from _s);
  if (select estado || revisar::text from public.conta_crm_cliente_estado where party_id = (select p from _s)) <> 'activotrue' then raise exception 'PRUEBA SIGUE · 2: el cobro nuevo no sale para mirar'; end if;
end $$;
set local role authenticated;
select public.conta_crm_cliente_decidir('c01a0000-0000-4000-8000-00000000000a', (select p from _s), null);
do $$ declare e record; begin
  select * into e from public.conta_crm_cliente_estado where party_id = (select p from _s);
  if e.estado <> 'inactivo' or not e.revisar or not e.estimado or e.porque like 'Lo confirmó%' then raise exception 'PRUEBA SIGUE · 3: %', to_jsonb(e); end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"c01b0000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_cliente_decidir('c01a0000-0000-4000-8000-00000000000a', (select p from _s), 'sigue'); raise exception 'PRUEBA SIGUE · 4 otra cuenta' using errcode = 'XX001'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'PRUEBA CLIENTE SIGUE ACTIVO: OK'
