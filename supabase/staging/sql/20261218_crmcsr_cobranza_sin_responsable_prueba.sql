-- supabase/staging/sql/20261218_crmcsr_cobranza_sin_responsable_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CRMCSR (20261218T1015_crmcsr_cobranza_sin_responsable), que el ensayo
-- pone delante en la misma sesión, después de CBV1 (0030). Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public._conta_crm_cobranza_admin(uuid), public._conta_crm_cobranza_sin_resp_candidatos(uuid),
-- public._conta_crm_cobranza_sin_resp_deudores(uuid) y la columna public.conta_crm_cobranza_mes.sin_responsable; y lo que
-- cambia: public.conta_crm_cobranza_generar(uuid, text) y public.conta_crm_cobranza_lista(uuid).
--
-- Cuenta A de la semilla C01 (administradora a1, encargada a6, empleada a7) y la B (b1). Datos inventados; NIF distintos
-- en cada pasada. El caso del encargo: 2 clientes CON responsable (a6) y 3 SIN responsable, todos con una cuota devuelta.
--   1 · a1 genera: nace la tarea de a6 (2 clientes) y la «Sin responsable» (≥ 3), asignada a a1.
--   2 · Idempotente: generar otra vez no crea ninguna.
--   3 · La lista «Sin responsable» (como a1): los 3 clientes sin responsable y ninguno de los dos de a6.
--   4 · Le ponen responsable a uno: sale de la lista (regla 7: la lista es viva).
--   5 · El cron (sin usuario): otro mes, la tarea va al primer administrador activo y las claims quedan como estaban.
--   6 · Seguridad: la empleada a7 y la B no generan (42501); la B no ve la lista de la A (42501).
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMCSR: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_crm_cobranza_sin_resp_deudores(uuid)') is null then raise exception 'PRUEBA CRMCSR · 0: falta la 1015 delante.'; end if;
end $$;

create temporary table csr (k text primary key, ref uuid) on commit drop;
grant all on csr to authenticated, anon;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  emp uuid; p uuid; i int;
  n text := lpad((floor(random() * 9000000) + 1000000)::bigint::text, 7, '0');
  tag text := to_char(clock_timestamp(), 'MMDDHH24MISSUS');
begin
  select id into emp from public.company where account_id = a order by created_at, id limit 1;
  if emp is null then raise exception 'PRUEBA CRMCSR · 0: la cuenta A no tiene empresa.'; end if;
  for i in 1..5 loop
    insert into public.party (account_id, name, tax_id, source) values (a, 'Sin Resp Prueba ' || i || ' SL', public.party_nif('B' || n || i), 'manual') returning id into p;
    if i <= 2 then
      insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (a, p, 'general', a6, 'vigente', 'sumied');
    end if;
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, motivo_es, devuelto_el)
    values (emp, 'PMCSR' || tag || i, a, 'failed', date '2026-11-05', 50.00 + i, 'EUR', 'Fondos insuficientes', date '2026-11-10');
    insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, devuelto_cent, lineas)
    values (a, emp, p, '2026-11', 'devuelto', (50 + i) * 100, (50 + i) * 100,
            jsonb_build_array(jsonb_build_object('id', 'PMCSR' || tag || i, 'via', 'gocardless', 'clase', 'devuelto', 'cent', (50 + i) * 100)));
    insert into csr values ('p' || i, p);
  end loop;
end $$;

-- ── 1 · Generar (como la administradora a1) ─────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12');
  if (r ->> 'creadas')::int < 2 then raise exception 'PRUEBA CRMCSR · 1a: nacen la de a6 y la «Sin responsable». Sale %', r; end if;
  if (r #>> '{sin_responsable,clientes}')::int < 3 or (r #>> '{sin_responsable,creada}')::boolean is not true then
    raise exception 'PRUEBA CRMCSR · 1b: al menos 3 clientes sin responsable y tarea creada. Sale %', r;
  end if;
  insert into csr values ('tarea_sr', (r #>> '{sin_responsable,tarea_id}')::uuid);
end $$;
reset role; select set_config('request.jwt.claims', '', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; t record; m record;
begin
  select * into m from public.conta_crm_cobranza_mes where tarea_id = (select ref from csr where k = 'tarea_sr');
  if m.id is null or not m.sin_responsable or m.mes <> '2026-12' or m.account_id <> a then raise exception 'PRUEBA CRMCSR · 1c: la fila de la tarea sin responsable. Sale %', to_jsonb(m); end if;
  select * into t from public.conta_crm_tarea where id = m.tarea_id;
  if t.titulo <> 'Cobranza fin de mes · Sin responsable' or t.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid then
    raise exception 'PRUEBA CRMCSR · 1d: título y asignada a quien pulsa (a1). Sale % / %', t.titulo, t.responsable_id;
  end if;
  if (select count(*) from public.conta_crm_cobranza_mes where account_id = a and mes = '2026-12' and sin_responsable) <> 1 then
    raise exception 'PRUEBA CRMCSR · 1e: una sola «Sin responsable» por cuenta y mes.';
  end if;
end $$;

-- ── 2 · Idempotente ─────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12');
  if (r ->> 'creadas')::int <> 0 or (r #>> '{sin_responsable,creada}')::boolean then raise exception 'PRUEBA CRMCSR · 2: la segunda vez no crea ninguna. Sale %', r; end if;
end $$;

-- ── 3 · La lista «Sin responsable» (como a1) ────────────────────────────────────────────────────────────────────────
do $$
declare l jsonb; ids uuid[];
begin
  l := public.conta_crm_cobranza_lista((select ref from csr where k = 'tarea_sr'));
  if (l ->> 'sin_responsable')::boolean is not true or l ->> 'responsable' <> 'Sin responsable' then raise exception 'PRUEBA CRMCSR · 3a: se dice que es la de sin responsable. Sale %', l; end if;
  select array_agg((c ->> 'party_id')::uuid) into ids from jsonb_array_elements(l -> 'clientes') c;
  if not ((select ref from csr where k = 'p3') = any (ids) and (select ref from csr where k = 'p4') = any (ids) and (select ref from csr where k = 'p5') = any (ids)) then
    raise exception 'PRUEBA CRMCSR · 3b: los tres sin responsable están. Salen %', ids;
  end if;
  if (select ref from csr where k = 'p1') = any (ids) or (select ref from csr where k = 'p2') = any (ids) then
    raise exception 'PRUEBA CRMCSR · 3c: los dos que tienen responsable no salen. Salen %', ids;
  end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 4 · Le ponen responsable a p3: sale de la lista ─────────────────────────────────────────────────────────────────
insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
values ('c01a0000-0000-4000-8000-00000000000a', (select ref from csr where k = 'p3'), 'general', 'c01a0000-0000-4000-8000-0000000000a6', 'vigente', 'sumied');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare l jsonb; ids uuid[];
begin
  l := public.conta_crm_cobranza_lista((select ref from csr where k = 'tarea_sr'));
  select array_agg((c ->> 'party_id')::uuid) into ids from jsonb_array_elements(l -> 'clientes') c;
  if (select ref from csr where k = 'p3') = any (ids) then raise exception 'PRUEBA CRMCSR · 4a: p3 ya tiene responsable y sale de la lista.'; end if;
  if not ((select ref from csr where k = 'p4') = any (ids)) then raise exception 'PRUEBA CRMCSR · 4b: p4 sigue sin responsable y sigue.'; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 5 · El cron (sin usuario): otro mes, al primer administrador activo; las claims quedan como estaban ────────────────
do $$
declare r jsonb; v_admin uuid; v_asig uuid; v_antes text;
begin
  v_admin := public._conta_crm_cobranza_admin('c01a0000-0000-4000-8000-00000000000a');
  if v_admin is null then raise exception 'PRUEBA CRMCSR · 5a: la cuenta A tiene un administrador del CRM activo.'; end if;
  perform set_config('request.jwt.claims', '', true);
  v_antes := coalesce(current_setting('request.jwt.claims', true), '');
  r := public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2027-01');
  if (r #>> '{sin_responsable,creada}')::boolean is not true then raise exception 'PRUEBA CRMCSR · 5b: el cron crea la «Sin responsable». Sale %', r; end if;
  select responsable_id into v_asig from public.conta_crm_tarea where id = (r #>> '{sin_responsable,tarea_id}')::uuid;
  if v_asig <> v_admin then raise exception 'PRUEBA CRMCSR · 5c: va al primer administrador (%). Va a %', v_admin, v_asig; end if;
  if coalesce(current_setting('request.jwt.claims', true), '') <> v_antes then raise exception 'PRUEBA CRMCSR · 5d: las claims se dejan como estaban.'; end if;
end $$;

-- ── 6 · Seguridad ───────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12'); raise exception 'PRUEBA CRMCSR · 6a: la empleada no genera';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12'); raise exception 'PRUEBA CRMCSR · 6b: la B no genera en la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cobranza_lista((select ref from csr where k = 'tarea_sr')); raise exception 'PRUEBA CRMCSR · 6c: la B no ve la lista de la A';
  exception when insufficient_privilege then raise notice 'PRUEBA CRMCSR · 6c: la B pide la lista de la A → % (42501)', sqlerrm; end;
  begin perform public._conta_crm_cobranza_sin_resp_deudores('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMCSR · 6d: la B no ejecuta el interno';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

select 'PRUEBA CRMCSR: todo en verde' as resultado;
rollback;
