-- supabase/staging/sql/20261218_cbv2_cobranza_gestion_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CBV2 (20261218T1030_cbv2_cobranza_gestion), que el ensayo pone delante
-- en la misma sesión, tras la 0030 (CBV1). Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public.conta_crm_cobranza_gestion, public.conta_crm_cobranza_gestion_guardar(uuid, uuid, text, date, uuid, text) y
-- public.conta_crm_cobranza_gestiones(uuid). Lee (no cambia) public.conta_recibo_control y public.conta_gc_cobro.
--
-- Cuenta A de la semilla C01 (administradora a1, encargada a6, empleada a7) y la B (b1). Datos inventados; los NIF cambian
-- en cada pasada (ux_party_nif).
--   1 · a6 (responsable de la tarea): promesa con fecha, llamada (que también sale en la ficha, tipo llamada), justificante
--       (con su archivo subido a la tarea) y confirmado. Todo queda en el historial, con su autor.
--   2 · Lo que no vale: promesa sin fecha o en el pasado, justificante sin archivo o con un archivo de otra tarea, llamada
--       sin texto, tipo desconocido (22023).
--   3 · «Confirmar» es solo una marca: la fila del recibo y el cobro de GoCardless del cliente no cambian ni un byte.
--   4 · Seguridad (42501): la empleada a7 (no es la responsable) no apunta; la B no apunta ni lee en la A; un cliente de la
--       B no entra en una tarea de la A; anon no ejecuta; nadie inserta directo en la tabla.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CBV2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_cobranza_lista(uuid)') is null then raise exception 'PRUEBA CBV2 · 0: falta la 0030 delante.'; end if;
  if to_regprocedure('public.conta_crm_cobranza_gestion_guardar(uuid,uuid,text,date,uuid,text)') is null then raise exception 'PRUEBA CBV2 · 0: falta la 1030.'; end if;
end $$;

create temporary table cbv2 (k text primary key, ref uuid) on commit drop;
grant all on cbv2 to authenticated, anon;

-- ── Datos inventados ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
  emp uuid; p1 uuid; p2 uuid; p3 uuid;
  -- NIF inventados y distintos en cada pasada (staging guarda lo de otras pruebas).
  n text := lpad((floor(random() * 9000000) + 1000000)::bigint::text, 7, '0');
begin
  select id into emp from public.company where account_id = a order by created_at, id limit 1;
  if emp is null then raise exception 'PRUEBA CBV2 · 0: la cuenta A no tiene empresa.'; end if;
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
  insert into cbv2 values ('emp', emp), ('p1', p1), ('p2', p2), ('p3', p3);
end $$;

-- La tarea de a6 y un cliente de la B (para la prueba de seguridad).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12');
reset role; select set_config('request.jwt.claims', '', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; t uuid; pb uuid; ar uuid; ar2 uuid; tbis uuid;
  p1 uuid := (select ref from cbv2 where k = 'p1'); n text := lpad((floor(random() * 9000000) + 1000000)::bigint::text, 7, '0');
begin
  select tarea_id into t from public.conta_crm_cobranza_mes where account_id = a and responsable_id = a6 and mes = '2026-12';
  if t is null then raise exception 'PRUEBA CBV2 · 0: nace la tarea de a6.'; end if;
  insert into public.party (account_id, name, tax_id, source) values (b, 'Cobranza Prueba Ajeno SL', public.party_nif('B' || n || '9'), 'manual') returning id into pb;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes)
  values (a, 'tarea', t, gen_random_uuid()::text || '/justificante-inventado.pdf', 'justificante-inventado.pdf', 'application/pdf', 1234) returning id into ar;
  -- un archivo de OTRA tarea de la misma cuenta (no vale como justificante de esta tarea)
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Tarea inventada de la prueba CBV2') returning id into tbis;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes)
  values (a, 'tarea', tbis, gen_random_uuid()::text || '/otro-inventado.pdf', 'otro-inventado.pdf', 'application/pdf', 99) returning id into ar2;
  insert into cbv2 values ('tarea', t), ('pb', pb), ('ar', ar), ('ar2', ar2);
  create temporary table cbv2_antes on commit drop as
    select (select md5(string_agg(r::text, '|' order by r.id)) from public.conta_recibo_control r where r.party_id = p1) recibo,
           (select md5(string_agg(c::text, '|' order by c.gc_id)) from public.conta_gc_cobro c where c.gc_id = 'PMCBV1PRUEBA01') cobro;
end $$;

-- ── 1 · a6 apunta las cuatro gestiones ──────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  t uuid := (select ref from cbv2 where k = 'tarea'); p1 uuid := (select ref from cbv2 where k = 'p1'); ar uuid := (select ref from cbv2 where k = 'ar');
  hoy date := (now() at time zone 'Europe/Madrid')::date; r jsonb; n int;
begin
  r := public.conta_crm_cobranza_gestion_guardar(t, p1, 'promesa', hoy + 5, null, 'Dice que paga el viernes');
  if r ->> 'tipo' <> 'promesa' or r ->> 'cliente' <> 'Cobranza Prueba Uno SL' then raise exception 'PRUEBA CBV2 · 1a: promesa. Sale %', r; end if;
  r := public.conta_crm_cobranza_gestion_guardar(t, p1, 'llamada', null, null, 'Contesta su gerente; se compromete');
  if not exists (select 1 from public.conta_crm_cliente_nota where party_id = p1 and account_id = a and tipo = 'llamada'
                  and texto = 'Cobranza · Contesta su gerente; se compromete' and borrado_at is null) then
    raise exception 'PRUEBA CBV2 · 1b: la llamada sale también en la ficha del cliente (tipo llamada).';
  end if;
  perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'justificante', null, ar, null);
  perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'confirmado', null, null, 'Entró en el banco');
  select count(*) into n from public.conta_crm_cobranza_gestion where tarea_id = t and party_id = p1 and creado_por = 'c01a0000-0000-4000-8000-0000000000a6';
  if n <> 4 then raise exception 'PRUEBA CBV2 · 1c: cuatro gestiones con su autor. Salen %', n; end if;
  r := public.conta_crm_cobranza_gestiones(t);
  if jsonb_array_length(r) <> 4 then raise exception 'PRUEBA CBV2 · 1d: el historial trae cuatro. Sale %', r; end if;
  if not exists (select 1 from jsonb_array_elements(r) g where g ->> 'tipo' = 'justificante' and g -> 'archivo' ->> 'nombre' = 'justificante-inventado.pdf')
     or not exists (select 1 from jsonb_array_elements(r) g where g ->> 'tipo' = 'promesa' and g ->> 'fecha_promesa' = (hoy + 5)::text) then
    raise exception 'PRUEBA CBV2 · 1e: el historial lleva el archivo y la fecha. Sale %', r;
  end if;
end $$;

-- ── 2 · Lo que no vale ──────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare t uuid := (select ref from cbv2 where k = 'tarea'); p1 uuid := (select ref from cbv2 where k = 'p1');
  ar2 uuid := (select ref from cbv2 where k = 'ar2'); hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'promesa', null, null, null); raise exception 'PRUEBA CBV2 · 2a: promesa sin fecha';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'promesa', hoy - 1, null, null); raise exception 'PRUEBA CBV2 · 2b: promesa en el pasado';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'justificante', null, null, null); raise exception 'PRUEBA CBV2 · 2c: justificante sin archivo';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'justificante', null, ar2, null); raise exception 'PRUEBA CBV2 · 2d: justificante con un archivo de otra tarea';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'llamada', null, null, '  '); raise exception 'PRUEBA CBV2 · 2e: llamada sin texto';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'cobrado', null, null, null); raise exception 'PRUEBA CBV2 · 2f: tipo desconocido';
  exception when sqlstate '22023' then null; end;
  begin insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo) values ('c01a0000-0000-4000-8000-00000000000a', t, p1, 'confirmado');
    raise exception 'PRUEBA CBV2 · 2g: nadie inserta directo';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- ── 3 · «Confirmar» es solo una marca: los cobros no se tocan ────────────────────────────────────────────────────────
do $$
declare p1 uuid := (select ref from cbv2 where k = 'p1'); d record;
begin
  select (select md5(string_agg(r::text, '|' order by r.id)) from public.conta_recibo_control r where r.party_id = p1) recibo,
         (select md5(string_agg(c::text, '|' order by c.gc_id)) from public.conta_gc_cobro c where c.gc_id = 'PMCBV1PRUEBA01') cobro into d;
  if d is distinct from (select a from cbv2_antes a) then raise exception 'PRUEBA CBV2 · 3: confirmar no toca el recibo ni el cobro.'; end if;
end $$;

-- ── 4 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare t uuid := (select ref from cbv2 where k = 'tarea'); p1 uuid := (select ref from cbv2 where k = 'p1');
begin
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'confirmado', null, null, null); raise exception 'PRUEBA CBV2 · 4a: la empleada no es la responsable';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare t uuid := (select ref from cbv2 where k = 'tarea'); p1 uuid := (select ref from cbv2 where k = 'p1');
begin
  begin perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'confirmado', null, null, null); raise exception 'PRUEBA CBV2 · 4b: la B no apunta en la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_cobranza_gestiones(t); raise exception 'PRUEBA CBV2 · 4c: la B no lee el historial de la A';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_crm_cobranza_gestion) then raise exception 'PRUEBA CBV2 · 4d: la B no ve las gestiones de la A'; end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- a6 con un cliente de OTRA cuenta en una tarea de la A: 42501
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare t uuid := (select ref from cbv2 where k = 'tarea'); pb uuid := (select ref from cbv2 where k = 'pb');
begin
  begin perform public.conta_crm_cobranza_gestion_guardar(t, pb, 'confirmado', null, null, null); raise exception 'PRUEBA CBV2 · 4e: un cliente de la B no entra en una tarea de la A';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);

set local role anon;
do $$ begin
  begin perform public.conta_crm_cobranza_gestion_guardar((select ref from cbv2 where k = 'tarea'), (select ref from cbv2 where k = 'p1'), 'confirmado', null, null, null);
    raise exception 'PRUEBA CBV2 · 4f: anon no ejecuta';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'PRUEBA CBV2: todo en verde' as resultado;
rollback;
