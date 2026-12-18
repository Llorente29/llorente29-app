-- supabase/staging/sql/20261218_cbv1_cobranza_viva_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CBV1 (20261218T0030_cbv1_cobranza_viva), que el ensayo pone delante
-- en la misma sesión, después de FD10 (1530) y CRMREP (2230). Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_cobranza_ajuste, public.conta_crm_cobranza_mes, public._conta_crm_cobranza_plantilla(uuid),
-- public._conta_crm_cobranza_responsables(uuid), public._conta_crm_cobranza_con_deuda(uuid, uuid),
-- public.conta_crm_cobranza_generar(uuid, text), public.conta_crm_cobranza_lista(uuid),
-- public.conta_crm_cobranza_ajuste_guardar(uuid, boolean, integer), public._conta_crm_cobranza_ultimo_habil(date) y
-- public.conta_crm_cobranza_dia(). Lee (no cambia) public.conta_impagados(uuid, date).
--
-- Cuenta A de la semilla C01 (administradora a1, encargada a6, empleada a7) y la B (b1). Datos inventados.
--   1 · Generar: a6 lleva dos clientes, uno con una cuota de GoCardless devuelta (121,00 €) → nace SU tarea, con el
--       título, la responsable y los seis pasos de la plantilla. a7 lleva un cliente sin deuda → no nace la suya.
--   2 · Idempotente: generar otra vez no crea ninguna; la de a6 sale en «ya estaban».
--   3 · Lista (como a6): trae la cuota devuelta del cliente con deuda (12100 céntimos, devuelto el 10/11) y solo
--       clientes de su cartera.
--   4 · El día: el último día hábil (enero de 2027 acaba en domingo → viernes 29) y, sin la cobranza encendida, nada.
--   5 · Seguridad: la empleada a7 no genera; la B no genera en la A, no ve la lista de la A (42501) y conta_impagados de
--       una empresa de la A le dice que no está (P0002); anon no ejecuta la lista.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CBV1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_cobranza_lista(uuid)') is null then raise exception 'PRUEBA CBV1 · 0: falta la 0030 delante.'; end if;
  if to_regprocedure('public.conta_crm_cartera_de(uuid,uuid)') is null then raise exception 'PRUEBA CBV1 · 0: falta FD10 delante.'; end if;
end $$;

create temporary table cbv1 (k text primary key, ref uuid) on commit drop;
grant all on cbv1 to authenticated, anon;

-- ── Datos inventados ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
  emp uuid; p1 uuid; p2 uuid; p3 uuid;
  -- NIF inventados y distintos en cada pasada (staging guarda lo de otras pruebas).
  n text := lpad((floor(random() * 9000000) + 1000000)::bigint::text, 7, '0');
begin
  select id into emp from public.company where account_id = a order by created_at, id limit 1;
  if emp is null then raise exception 'PRUEBA CBV1 · 0: la cuenta A no tiene empresa.'; end if;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cobranza Prueba Uno SL', public.party_nif('B' || n || '1'), 'manual') returning id into p1;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cobranza Prueba Dos SL', public.party_nif('B' || n || '2'), 'manual') returning id into p2;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cobranza Prueba Tres SL', public.party_nif('B' || n || '3'), 'manual') returning id into p3;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
  values (a, p1, 'general', a6, 'vigente', 'sumied'), (a, p2, 'general', a6, 'vigente', 'sumied'), (a, p3, 'general', a7, 'vigente', 'sumied');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, motivo_es, devuelto_el)
  values (emp, 'PMCBV1PRUEBA01', a, 'failed', date '2026-11-05', 121.00, 'EUR', 'Fondos insuficientes', date '2026-11-10');
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, devuelto_cent, lineas)
  values (a, emp, p1, '2026-11', 'devuelto', 12100, 12100,
          jsonb_build_array(jsonb_build_object('id', 'PMCBV1PRUEBA01', 'via', 'gocardless', 'clase', 'devuelto', 'cent', 12100)));
  insert into cbv1 values ('emp', emp), ('p1', p1), ('p2', p2), ('p3', p3);
end $$;

-- ── 1 · Generar (como la administradora a1) ─────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb;
begin
  r := public.conta_crm_cobranza_generar(a, '2026-12');
  if (r ->> 'creadas')::int < 1 then raise exception 'PRUEBA CBV1 · 1a: nace al menos la tarea de a6. Sale %', r; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
  t record; n int;
begin
  select tk.* into t from public.conta_crm_cobranza_mes m join public.conta_crm_tarea tk on tk.id = m.tarea_id
   where m.account_id = a and m.responsable_id = a6 and m.mes = '2026-12';
  if t.id is null then raise exception 'PRUEBA CBV1 · 1b: la tarea de a6 existe.'; end if;
  insert into cbv1 values ('tarea', t.id);
  if t.responsable_id is distinct from a6 or t.titulo not like 'Cobranza fin de mes · Cartera de %' or t.account_id <> a then
    raise exception 'PRUEBA CBV1 · 1c: título y responsable. Sale % / %', t.titulo, t.responsable_id;
  end if;
  select count(*) into n from public.conta_crm_tarea_punto where tarea_id = t.id;
  if n <> 6 then raise exception 'PRUEBA CBV1 · 1d: los seis pasos de la plantilla. Salen %', n; end if;
  if exists (select 1 from public.conta_crm_cobranza_mes where account_id = a and responsable_id = a7 and mes = '2026-12') then
    raise exception 'PRUEBA CBV1 · 1e: a7 no tiene clientes con deuda: no nace su tarea.';
  end if;
  if (select clientes from public.conta_crm_cobranza_mes where tarea_id = t.id) <> 1 then
    raise exception 'PRUEBA CBV1 · 1f: la tarea de a6 cuenta un cliente con deuda.';
  end if;
end $$;

-- ── 2 · Idempotente ──────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12');
  if (r ->> 'creadas')::int <> 0 or (r ->> 'ya_estaban')::int < 1 then raise exception 'PRUEBA CBV1 · 2: la segunda vez no crea ninguna. Sale %', r; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 3 · La lista, como a6 ────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare l jsonb; q jsonb; v_p1 uuid := (select ref from cbv1 where k = 'p1'); v_p3 uuid := (select ref from cbv1 where k = 'p3');
begin
  l := public.conta_crm_cobranza_lista((select ref from cbv1 where k = 'tarea'));
  select x into q from jsonb_array_elements(l -> 'empresas') e, jsonb_array_elements(e -> 'cuotas') x where x ->> 'gc_id' = 'PMCBV1PRUEBA01';
  if q is null then raise exception 'PRUEBA CBV1 · 3a: la cuota devuelta está en la lista. Sale %', l; end if;
  if (q ->> 'cent')::int <> 12100 or (q ->> 'party_id')::uuid <> v_p1 or q ->> 'devuelto_el' <> '2026-11-10' or q ->> 'pagado_por' is not null then
    raise exception 'PRUEBA CBV1 · 3b: 12100 céntimos, del cliente uno, devuelta el 10/11 y sin pagar. Sale %', q;
  end if;
  if exists (select 1 from jsonb_array_elements(l -> 'empresas') e, jsonb_array_elements(e -> 'cuotas') x
              where (x ->> 'party_id')::uuid not in (select c from public.conta_crm_cartera_de('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6') c)) then
    raise exception 'PRUEBA CBV1 · 3c: solo clientes de la cartera de a6.';
  end if;
  if not exists (select 1 from jsonb_array_elements(l -> 'clientes') c where (c ->> 'party_id')::uuid = v_p1 and c ->> 'nombre' = 'Cobranza Prueba Uno SL') then
    raise exception 'PRUEBA CBV1 · 3d: el cliente uno, con su nombre. Sale %', l -> 'clientes';
  end if;
  if exists (select 1 from jsonb_array_elements(l -> 'clientes') c where (c ->> 'party_id')::uuid = v_p3) then
    raise exception 'PRUEBA CBV1 · 3e: el cliente de a7 no sale en la lista de a6.';
  end if;
  if (l ->> 'cartera')::int < 2 or l ->> 'mes' <> '2026-12' then raise exception 'PRUEBA CBV1 · 3f: cartera y mes. Sale %', l; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 4 · El día ───────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare r jsonb; antes int; despues int;
begin
  if public._conta_crm_cobranza_ultimo_habil(date '2027-01-10') <> date '2027-01-29' then raise exception 'PRUEBA CBV1 · 4a: enero de 2027 acaba el viernes 29.'; end if;
  if public._conta_crm_cobranza_ultimo_habil(date '2026-12-01') <> date '2026-12-31' then raise exception 'PRUEBA CBV1 · 4b: diciembre de 2026 acaba el jueves 31.'; end if;
  update public.conta_crm_cobranza_ajuste set encendida = false;
  select count(*) into antes from public.conta_crm_cobranza_mes;
  r := public.conta_crm_cobranza_dia();
  select count(*) into despues from public.conta_crm_cobranza_mes;
  if despues <> antes then raise exception 'PRUEBA CBV1 · 4c: sin la cobranza encendida no nace nada. Sale %', r; end if;
end $$;

-- ── 5 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12'); raise exception 'PRUEBA CBV1 · 5a: la empleada no genera';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_tarea uuid := (select ref from cbv1 where k = 'tarea'); v_emp uuid := (select ref from cbv1 where k = 'emp');
begin
  begin perform public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12'); raise exception 'PRUEBA CBV1 · 5b: la B no genera en la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cobranza_lista(v_tarea); raise exception 'PRUEBA CBV1 · 5c: la B no ve la lista de la A';
  exception when insufficient_privilege then raise notice 'PRUEBA CBV1 · 5c: la B pide la lista de la A → % (42501)', sqlerrm; end;
  begin perform public.conta_impagados(v_emp, null); raise exception 'PRUEBA CBV1 · 5d: conta_impagados no da a la B las cuotas de la A';
  exception when sqlstate 'P0002' then raise notice 'PRUEBA CBV1 · 5d: la B pide conta_impagados de la A → % (P0002)', sqlerrm; end;
  if exists (select 1 from public.conta_crm_cobranza_mes) then raise exception 'PRUEBA CBV1 · 5e: la B no ve las tareas de cobranza de la A'; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

set local role anon;
do $$ begin
  begin perform public.conta_crm_cobranza_lista((select ref from cbv1 where k = 'tarea')); raise exception 'PRUEBA CBV1 · 5f: anon no ejecuta la lista';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'PRUEBA CBV1: todo en verde' as resultado;
rollback;
