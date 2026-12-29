-- supabase/staging/sql/20261229_9lggu4_suplidos_a_la_555_prueba.sql
--
-- PRUEBA de los suplidos a la 555 (20261229T2150 y 20261229T2200, 9lggu4). Todo dentro de una transacción que se deshace. Datos inventados.
--   1 · las dos entran dos veces; sin la empresa de QBO no se apunta nada; permisos
--   2 · un cliente sin 555: no se sabe; al crearla se abre una sola, con su nombre sin lo del paréntesis; la segunda vez, la misma. La 521 que tuviera no cuenta
--   3 · dos 555 con su nombre: la que cuadra o elegir; una 521 y la genérica 55500000 no se pueden elegir
--   4 · la vuelta atrás deja las dos funciones como estaban
--
-- sin usuario: son piezas internas que llama la base; abrir una cuenta pide una persona, y se pone la de una cuenta de prueba dentro del bloque.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA 555: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
-- Staging no tiene la E5e2 (producción sí): sin ella, aquí dentro y se deshace con lo demás.
select to_regprocedure('public._conta_suplido_cuenta_nueva(uuid, text, text)') is null as falta_e5e2 \gset
\if :falta_e5e2
\i supabase/migrations/20261217T0200_e5e2_asignacion_pantalla.sql
\endif
create temp table _antes on commit drop as select proname, md5(prosrc) m from pg_proc where pronamespace = 'public'::regnamespace and proname in ('_conta_qbo_cuenta_suplido', 'conta_qbo_cuentas_suplido');
create temp table _cuantos on commit drop as select (select count(*) from public.journal_entry) j, (select count(*) from public.company_account) a;

-- 1
\i supabase/migrations/20261229T2150_9lggu4_suplidos_a_la_555.sql
\i supabase/migrations/20261229T2150_9lggu4_suplidos_a_la_555.sql
\i supabase/migrations/20261229T2200_9lggu4_qbo_traspaso_suplidos.sql
\i supabase/migrations/20261229T2200_9lggu4_qbo_traspaso_suplidos.sql
do $$ begin
  if exists (select 1 from _cuantos where j <> (select count(*) from public.journal_entry) or a <> (select count(*) from public.company_account)) then raise exception 'PRUEBA 555 · 1: ha apuntado algo sin la empresa.'; end if;
  if has_function_privilege('authenticated', 'public._conta_qbo_cuentas_suplido_de(uuid, uuid)', 'execute') then raise exception 'PRUEBA 555 · 1: permisos.'; end if;
  raise notice 'PRUEBA 555 · 1: OK';
end $$;

do $$
declare v_e uuid; v_c uuid; v_p uuid; v_id uuid; v_id2 uuid; v_521 uuid;
begin
  -- Una empresa de prueba con plan y sin base de suplidos propia.
  select c.id, c.account_id into v_e, v_c from public.company c
   where exists (select 1 from public.company_account a where a.company_id = c.id and a.code = '57200000')
     and exists (select 1 from public.user_profiles u where u.account_id = c.account_id and u.role in ('admin', 'manager') and u.active) and public.conta_cuenta_asignada(c.id, 'suplidos') is not null order by c.id limit 1;
  if v_e is null then raise exception 'PRUEBA 555 · 2: no hay ninguna empresa de prueba con la que probar.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', (select u.user_id from public.user_profiles u where u.account_id = v_c and u.role in ('admin', 'manager') and u.active order by u.user_id limit 1))::text, true);
  perform set_config('folvy.cuenta_activa', v_c::text, true);
  insert into public.party (account_id, name) values (v_c, 'INVENTADA SUPLIDOS NUEVE, S.L. (PERSONA INVENTADA)') returning id into v_p;

  -- 2
  v_521 := (public.company_account_add(v_e, '521', 'Suplidos INVENTADA SUPLIDOS NUEVE SL', null, null, null, 'Prueba', 'manual') ->> 'id')::uuid;
  if public._conta_qbo_cuenta_suplido(v_e, v_p, 1000, null, false, 'Prueba') is not null then raise exception 'PRUEBA 555 · 2: sin 555 no se sabe cuál es.'; end if;
  v_id := public._conta_qbo_cuenta_suplido(v_e, v_p, 1000, null, true, 'Prueba');
  if (select code not like '555%' or name <> 'Suplidos INVENTADA SUPLIDOS NUEVE, S.L.' from public.company_account where id = v_id) then
    raise exception 'PRUEBA 555 · 2: la cuenta nueva no es la suya: %', (select code || ' ' || name from public.company_account where id = v_id); end if;
  if public._conta_qbo_cuenta_suplido(v_e, v_p, 1000, null, true, 'Prueba') <> v_id then raise exception 'PRUEBA 555 · 2: la segunda vez abre otra.'; end if;
  raise notice 'PRUEBA 555 · 2: OK';

  -- 3
  begin perform public._conta_qbo_cuenta_suplido(v_e, v_p, 1000, v_521, true, 'Prueba'); raise exception using errcode = 'P0S01';
  exception when sqlstate 'P0S01' then raise exception 'PRUEBA 555 · 3: deja elegir una 521.'; when sqlstate '23514' then null; end;
  select id into v_id2 from public.company_account where company_id = v_e and code = rpad('555', (select length(code) from public.company_account where id = v_id), '0');
  if v_id2 is not null then
    begin perform public._conta_qbo_cuenta_suplido(v_e, v_p, 1000, v_id2, true, 'Prueba'); raise exception using errcode = 'P0S02';
    exception when sqlstate 'P0S02' then raise exception 'PRUEBA 555 · 3: deja elegir la genérica.'; when sqlstate '23514' then null; end;
  end if;
  v_id2 := (public._conta_suplido_cuenta_nueva(v_e, 'Suplidos INVENTADA SUPLIDOS NUEVE SL, otra', 'Prueba') ->> 'id')::uuid;
  if public._conta_qbo_cuenta_suplido(v_e, v_p, 1000, v_id2, true, 'Prueba') <> v_id2 then raise exception 'PRUEBA 555 · 3: no respeta la elegida.'; end if;
  begin perform public._conta_qbo_cuenta_suplido(v_e, v_p, 1000, null, true, 'Prueba'); raise exception using errcode = 'P0S03';
  exception when sqlstate 'P0S03' then raise exception 'PRUEBA 555 · 3: con dos, elige sola.'; when sqlstate '23514' then null; end;
  raise notice 'PRUEBA 555 · 3: OK';
end $$;

-- 4
\i supabase/vuelta-atras/20261229T2150_9lggu4_suplidos_a_la_555.down.sql
do $$ begin
  if exists (select 1 from _antes x where x.m <> (select md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.proname))
     or to_regprocedure('public._conta_qbo_cuentas_suplido_de(uuid, uuid)') is not null then raise exception 'PRUEBA 555 · 4: la vuelta atrás no deja lo de antes.'; end if;
  raise notice 'PRUEBA 555 · OK';
end $$;
rollback;
