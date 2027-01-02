-- supabase/staging/sql/20270102_clientes_transferencia_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de 20270102T0400_x04hbn_clientes_transferencia, que el ensayo pone delante. Todo en ROLLBACK y con datos
-- inventados. Nombra lo que añade o cambia: public._conta_pagan_por_transferencia(uuid), public.conta_crm_identidad_calcular(uuid) y
-- public.conta_crm_clientes_lista(uuid).
--   1 · Activo: quien paga en 2 meses distintos y la última vez hace poco. No: un pago suelto, quien dejó de pagar, el de baja en Bitrix24, el que
--       una persona dijo «Ya no», lo que está por confirmar y lo pagado a una empresa que no cobra.
--   2 · Quien además tiene su cobro en GoCardless sigue como estaba.
--   3 · La lista dice quién le cobra y que es por transferencia.
--   4 · La vuelta atrás, sobre esos datos: la función nueva desaparece y el motor de antes lo vuelve a dar por inactivo.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CLI29: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_pagan_por_transferencia(uuid)') is null then raise exception 'PRUEBA CLI29 · 0: falta la 20270102T0400 delante.'; end if;
end $$;
create temporary table _t (k text primary key, ref uuid) on commit drop;
grant select on _t to authenticated;

do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; mia uuid; otra uuid; sv uuid; v uuid; v_k text; d date := (now() at time zone 'Europe/Madrid')::date;
begin
  update public.accounts set tax_advisor_since = now() where id = a;
  insert into public.company (account_id, legal_name) values (a, 'Asesoría Inventada CLI29 SL') returning id into mia;
  insert into public.company (account_id, legal_name) values (a, 'Bar Inventado CLI29 SL') returning id into otra;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, mia, 'cli29_cuota', 'Cuota CLI29', 'fijo_mes') returning id into sv;
  insert into _t values ('mia', mia);
  foreach v_k in array array['paga', 'suelto', 'dejo', 'baja', 'yano', 'duda', 'otra_empresa', 'domicilia'] loop
    insert into public.party (account_id, name, source) values (a, 'Transfprueba ' || v_k, 'migrated') returning id into v;
    insert into public.party_role (account_id, party_id, role) values (a, v, 'customer');
    insert into public.customer_invoice (account_id, company_id, party_id) values (a, mia, v);
    insert into _t values (v_k, v);
  end loop;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id, mandatos_vivos, suscripciones_activas)
  select mia, 'CU_CLI29', a, ref, 1, 1 from _t where k = 'domicilia';
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, estado, al_mes) values (mia, 'SB_CLI29', a, 'CU_CLI29', 'active', 40);

  set local session_replication_role = replica;  -- sin movimientos de banco detrás ni disparadores: solo lo que la regla lee
  insert into public.conta_gestoria_cliente (account_id, party_id, situacion) select a, ref, 'baja' from _t where k = 'baja';
  insert into public.conta_crm_cliente_decision (party_id, account_id, decision, antes) select ref, a, 'ya_no', '{}'::jsonb from _t where k = 'yano';
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, mes, motor)
  select gen_random_uuid(), a, case when t.k = 'otra_empresa' then otra else mia end, d - x.hace, 60.50, 'transferencia', case when t.k = 'duda' then 'por_confirmar' else 'casado' end,
         t.ref, 'Inventado', date_trunc('month', d - x.hace)::date, 'prueba'
    from _t t cross join (values (40), (5)) x(hace)
   where t.k in ('paga', 'baja', 'yano', 'duda', 'otra_empresa', 'domicilia');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, mes, motor)
  select gen_random_uuid(), a, mia, d - x.hace, 60.50, 'bizum', 'casado', t.ref, 'Inventado', date_trunc('month', d - x.hace)::date, 'prueba'
    from _t t join (values ('suelto', 5), ('dejo', 85), ('dejo', 50)) x(k, hace) on x.k = t.k;
  set local session_replication_role = origin;
end $$;

do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; v text; e public.conta_crm_cliente_estado;
begin
  perform public.conta_crm_identidad_calcular(a);
  select string_agg(t.k, ' ' order by t.k) into v from public.conta_crm_cliente_estado c join _t t on t.ref = c.party_id where c.estado = 'activo';
  if v is distinct from 'domicilia paga' then raise exception 'PRUEBA CLI29 · 1: activos %', v; end if;
  select * into e from public.conta_crm_cliente_estado where party_id = (select ref from _t where k = 'paga');
  if e.revisar or e.cobro_al_mes is not null or e.porque not like 'Paga por transferencia a Asesoría Inventada CLI29 SL: el último, el %' then raise exception 'PRUEBA CLI29 · 1: % % %', e.revisar, e.cobro_al_mes, e.porque; end if;
  select * into e from public.conta_crm_cliente_estado where party_id = (select ref from _t where k = 'domicilia');
  if e.cobro_al_mes is distinct from 40 or e.porque not like 'Cobro activo en GoCardless de %' then raise exception 'PRUEBA CLI29 · 2: % %', e.cobro_al_mes, e.porque; end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb := public.conta_crm_clientes_lista('c01a0000-0000-4000-8000-00000000000a'); x jsonb;
begin
  x := j -> 'clientes' -> (select ref::text from _t where k = 'paga');
  if x -> 'cobra' is distinct from jsonb_build_array((select ref from _t where k = 'mia')) or x ->> 'transferencia' is distinct from 'true' then raise exception 'PRUEBA CLI29 · 3: %', x; end if;
  x := j -> 'clientes' -> (select ref::text from _t where k = 'domicilia');
  if x ? 'transferencia' then raise exception 'PRUEBA CLI29 · 3: la domiciliada sale por transferencia: %', x; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public._conta_pagan_por_transferencia(uuid)', 'execute') then raise exception 'PRUEBA CLI29 · 3: anon puede ejecutarla.'; end if;
end $$;

\i supabase/vuelta-atras/20270102T0400_x04hbn_clientes_transferencia.down.sql
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if to_regprocedure('public._conta_pagan_por_transferencia(uuid)') is not null then raise exception 'PRUEBA CLI29 · 4: la función nueva sigue.'; end if;
  perform public.conta_crm_identidad_calcular(a);
  if (select estado from public.conta_crm_cliente_estado where party_id = (select ref from _t where k = 'paga')) <> 'inactivo' then raise exception 'PRUEBA CLI29 · 4: el motor de antes no lo devuelve a inactivo.'; end if;
end $$;
rollback;
