-- supabase/staging/sql/20261218_cbv3_cobranza_carta_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de CBV3 (20261218T1400_cbv3_cobranza_carta_tipo y
-- 20261218T1401_cbv3_cobranza_carta_guardar), que el ensayo pone delante en la misma sesión, tras la 0030 y la 1030.
-- Todo en una transacción con ROLLBACK. Nombra lo que cambia: public.conta_crm_cobranza_gestion_guardar(uuid, uuid, text,
-- date, uuid, text) y la restricción de tipo de public.conta_crm_cobranza_gestion. Lee (no cambia) public.conta_recobro_aviso.
--
-- Cuenta A de la semilla C01 (encargada a6, empleada a7). Datos inventados; los NIF cambian en cada pasada (ux_party_nif).
--   1 · Las restricciones: queda la de cinco tipos (tipo_ck) y no la de cuatro (tipo_check).
--   2 · a6 (responsable de la tarea) apunta una «carta» con el texto del envío: sale en el historial, con su nota.
--   3 · Sigue lo de la 1030: una llamada vale; una carta sin texto o un tipo desconocido, no (22023); en la tabla, un tipo
--       desconocido no entra ni a mano (23514).
--   4 · Seguridad (42501): la empleada a7 (no es la responsable) no apunta una carta.
--   5 · Apuntar la carta no envía ni cuenta nada en el recobro (cuenta A): conta_recobro_aviso no cambia.
--   6 · public.conta_crm_cobranza_ajuste_leer(uuid): la administradora a1 lee y puede cambiar; la B no lee la A (42501).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CBV3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_cobranza_gestion_guardar(uuid,uuid,text,date,uuid,text)') is null then raise exception 'PRUEBA CBV3 · 0: falta la 1030.'; end if;
  -- 1 · las restricciones
  if not exists (select 1 from pg_constraint where conname = 'conta_crm_cobranza_gestion_tipo_ck' and conrelid = 'public.conta_crm_cobranza_gestion'::regclass) then
    raise exception 'PRUEBA CBV3 · 1: falta la restricción de cinco tipos (1400).';
  end if;
  if exists (select 1 from pg_constraint where conname = 'conta_crm_cobranza_gestion_tipo_check' and conrelid = 'public.conta_crm_cobranza_gestion'::regclass) then
    raise exception 'PRUEBA CBV3 · 1: sigue la restricción de cuatro tipos (1401 no aplicada).';
  end if;
  if (select count(*) from pg_proc where proname = 'conta_crm_cobranza_gestion_guardar' and pronamespace = 'public'::regnamespace) <> 1 then
    raise exception 'PRUEBA CBV3 · 1: hay una sobrecarga de conta_crm_cobranza_gestion_guardar.';
  end if;
end $$;

create temporary table cbv3 (k text primary key, ref uuid, n bigint) on commit drop;
grant all on cbv3 to authenticated, anon;

-- ── Datos inventados ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  emp uuid; p1 uuid;
  n text := lpad((floor(random() * 9000000) + 1000000)::bigint::text, 7, '0');
begin
  select id into emp from public.company where account_id = a order by created_at, id limit 1;
  if emp is null then raise exception 'PRUEBA CBV3 · 0: la cuenta A no tiene empresa.'; end if;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Carta Prueba Uno SL', public.party_nif('B' || n || '1'), 'manual') returning id into p1;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
  values (a, p1, 'general', a6, 'vigente', 'sumied');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, motivo_es, devuelto_el)
  values (emp, 'PMCBV3PRUEBA' || n, a, 'failed', date '2026-11-05', 121.00, 'EUR', 'Fondos insuficientes', date '2026-11-10');
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, devuelto_cent, lineas)
  values (a, emp, p1, '2026-11', 'devuelto', 12100, 12100,
          jsonb_build_array(jsonb_build_object('id', 'PMCBV3PRUEBA' || n, 'via', 'gocardless', 'clase', 'devuelto', 'cent', 12100)));
  insert into cbv3 values ('p1', p1, null), ('avisos', null, (select count(*) from public.conta_recobro_aviso));
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12');
reset role; select set_config('request.jwt.claims', '', true);
insert into cbv3 select 't', tarea_id, null from public.conta_crm_cobranza_mes
 where account_id = 'c01a0000-0000-4000-8000-00000000000a' and responsable_id = 'c01a0000-0000-4000-8000-0000000000a6' and mes = '2026-12';

-- 2 y 3 · a6 apunta (con su sesión)
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare t uuid := (select ref from cbv3 where k = 't'); p1 uuid := (select ref from cbv3 where k = 'p1'); r jsonb; h jsonb;
begin
  if t is null then raise exception 'PRUEBA CBV3 · 0: nace la tarea de a6.'; end if;
  r := public.conta_crm_cobranza_gestion_guardar(t, p1, 'carta', null, null, 'Enviado el aviso 1 de 3 a un correo inventado.');
  if r->>'tipo' <> 'carta' then raise exception 'PRUEBA CBV3 · 2: la carta no se apunta (%).', r; end if;
  h := public.conta_crm_cobranza_gestiones(t);
  if not exists (select 1 from jsonb_array_elements(h) g where g->>'tipo' = 'carta' and g->>'nota' like 'Enviado el aviso 1 de 3%' and g->>'autor' is not null) then
    raise exception 'PRUEBA CBV3 · 2: la carta no sale en el historial con su texto y su autor (%).', h;
  end if;
  r := public.conta_crm_cobranza_gestion_guardar(t, p1, 'llamada', null, null, 'Dice que paga el viernes.');
  if r->>'tipo' <> 'llamada' then raise exception 'PRUEBA CBV3 · 3: la llamada ya no se apunta.'; end if;
  begin
    perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'carta', null, null, '   ');
    raise exception 'PRUEBA CBV3 · 3: entra una carta sin texto.';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'burofax', null, null, 'x');
    raise exception 'PRUEBA CBV3 · 3: entra un tipo desconocido.';
  exception when sqlstate '22023' then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- 3 · ni a mano entra un tipo desconocido
do $$ begin
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, nota)
  values ('c01a0000-0000-4000-8000-00000000000a', (select ref from cbv3 where k = 't'), (select ref from cbv3 where k = 'p1'), 'burofax', 'x');
  raise exception 'PRUEBA CBV3 · 3: la tabla admite un tipo desconocido.';
exception when check_violation then null; end $$;

-- 4 · a7 no es la responsable
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_crm_cobranza_gestion_guardar((select ref from cbv3 where k = 't'), (select ref from cbv3 where k = 'p1'), 'carta', null, null, 'x');
  raise exception 'PRUEBA CBV3 · 4: a7 apunta una carta en una tarea ajena.';
exception when sqlstate '42501' then null; end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- 5 · el recobro (cuenta A) no se mueve
do $$ begin
  if (select count(*) from public.conta_recobro_aviso) <> (select n from cbv3 where k = 'avisos') then
    raise exception 'PRUEBA CBV3 · 5: apuntar la carta ha cambiado conta_recobro_aviso.';
  end if;
end $$;

-- 6 · la lectura del ajuste (la tarjeta de los ajustes del CRM)
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare r jsonb := public.conta_crm_cobranza_ajuste_leer('c01a0000-0000-4000-8000-00000000000a'); begin
  if (r->>'puede_cambiar')::boolean is distinct from true or r->>'dias_vence' is null then
    raise exception 'PRUEBA CBV3 · 6: la administradora no lee el ajuste o no puede cambiarlo (%).', r;
  end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_crm_cobranza_ajuste_leer('c01a0000-0000-4000-8000-00000000000a');
  raise exception 'PRUEBA CBV3 · 6: la B lee el ajuste de la A.';
exception when sqlstate '42501' then null; end $$;
reset role; select set_config('request.jwt.claims', '', true);
do $$ begin raise notice 'PRUEBA CBV3: todo en verde.'; end $$;
rollback;
