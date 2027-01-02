-- supabase/staging/sql/20270102_antes_de_noviembre_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de 20270102T0500_x04hbn_antes_de_noviembre, que el ensayo pone delante. Todo en ROLLBACK y con datos
-- inventados. Nombra lo que añade: public.conta_clientes_antes_de_noviembre(uuid).
--   1 · Cuenta: un devuelto y un fallido de antes de noviembre, cada uno con su cliente; el de dos clientes a la vez, sin cliente.
--   2 · No cuenta: lo de noviembre, lo cobrado después, lo marcado «cobrado por otra vía» o «no se debe», lo pagado en el banco y lo de quien ya tiene deuda anterior apuntada en esa empresa.
--   3 · Quien no es de la cuenta no ve nada; anon no puede llamarla.
--   4 · La vuelta atrás.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CLI30: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_clientes_antes_de_noviembre(uuid)') is null then raise exception 'PRUEBA CLI30 · 0: falta la 20270102T0500 delante.'; end if;
end $$;
create temporary table _t (k text primary key, ref uuid) on commit drop;
grant select on _t to authenticated;

do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; mia uuid; v uuid; v_k text; i int := 0;
begin
  update public.accounts set tax_advisor_since = now() where id = a;
  insert into public.company (account_id, legal_name) values (a, 'Asesoría Inventada CLI30 SL') returning id into mia;
  insert into _t values ('mia', mia);
  foreach v_k in array array['devuelto', 'fallido', 'nov', 'despues', 'otravia', 'nodebe', 'banco', 'dos', 'dos2', 'apuntada'] loop
    insert into public.party (account_id, name, source) values (a, 'Antesprueba ' || v_k, 'migrated') returning id into v;
    insert into _t values (v_k, v);
  end loop;
  set local session_replication_role = replica;  -- solo lo que la cuenta lee, sin disparadores
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado)
  select mia, 'MD_' || k, a, 'CU_' || k, 'active' from _t where k not in ('mia', 'dos2');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id)
  select mia, ref, a, 'CU_' || case when k = 'dos2' then 'dos' else k end from _t where k <> 'mia';
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
  select mia, 'PM_' || k, a, 'MD_' || k, 'SB_' || k, case when k = 'fallido' then 'failed' else 'charged_back' end,
         case when k = 'nov' then date '2026-11-04' else date '2026-09-04' end, 60.50 from _t where k not in ('mia', 'dos2');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe)
  values (mia, 'PM_despues2', a, 'MD_despues', 'SB_despues', 'paid_out', date '2026-10-05', 60.50);
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha) values (mia, 'PM_otravia', a, 'transferencia', date '2026-09-10');
  insert into public.conta_gc_cobro_no_debido (company_id, gc_id, account_id, fecha, motivo, quien_name) values (mia, 'PM_nodebe', a, date '2026-09-10', 'Inventado', 'Prueba');
  insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe) values (mia, 'PM_banco', a, gen_random_uuid(), 60.50);
  insert into public.conta_deuda_anterior (account_id, company_id, party_id, concepto, origen, cent) select a, mia, ref, 'Inventada', date '2026-09-04', 6050 from _t where k = 'apuntada';
  set local session_replication_role = origin;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; v text;
begin
  select string_agg(t.k || ':' || (x ->> 'cent'), ' ' order by t.k) into v
    from jsonb_array_elements(public.conta_clientes_antes_de_noviembre(a)) x join _t t on t.ref = (x ->> 'party_id')::uuid
   where (x ->> 'empresa_id')::uuid = (select ref from _t where k = 'mia');
  if v is distinct from 'devuelto:6050 fallido:6050' then raise exception 'PRUEBA CLI30 · 1 y 2: %', v; end if;
  select string_agg(x ->> 'gc_id', ' ') into v from jsonb_array_elements(public.conta_clientes_antes_de_noviembre(a)) x
   where x ->> 'party_id' is null and (x ->> 'empresa_id')::uuid = (select ref from _t where k = 'mia');
  if v is distinct from 'PM_dos' then raise exception 'PRUEBA CLI30 · 1: sin cliente %', v; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
do $$ begin
  if public.conta_clientes_antes_de_noviembre('c01a0000-0000-4000-8000-00000000000a') <> '[]'::jsonb then raise exception 'PRUEBA CLI30 · 3: la ve quien no es de la cuenta.'; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_clientes_antes_de_noviembre(uuid)', 'execute') then raise exception 'PRUEBA CLI30 · 3: anon puede ejecutarla.'; end if;
end $$;

\i supabase/vuelta-atras/20270102T0500_x04hbn_antes_de_noviembre.down.sql
do $$ begin
  if to_regprocedure('public.conta_clientes_antes_de_noviembre(uuid)') is not null then raise exception 'PRUEBA CLI30 · 4: la función sigue.'; end if;
end $$;
rollback;
