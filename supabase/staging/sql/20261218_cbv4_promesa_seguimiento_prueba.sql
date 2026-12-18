-- supabase/staging/sql/20261218_cbv4_promesa_seguimiento_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de CBV4 (20261218T1830_cbv4_promesa_anade, 20261218T1900_cbv4_promesa_importe y 20261218T1901_cbv4_promesa_seguimiento),
-- que el ensayo pone delante en la misma sesión, tras la 0030, la 1030, la 1400 y la 1401. Todo en una transacción con ROLLBACK.
-- Nombra lo que cambia: public.conta_crm_cobranza_gestiones(uuid) y public.conta_crm_cobranza_dia(), y lo que añade:
-- public.conta_crm_cobranza_promesa_guardar(uuid, uuid, date, bigint, text). Lee (no cambia) public.conta_impagados
-- y las tablas de cobros (conta_gc_cobro, conta_gc_cobro_otra_via, conta_recibo_control: solo se insertan las del dato inventado).
--
-- Cuenta A de la semilla C01 (administradora a1, encargada a6, empleada a7). Datos inventados; los NIF cambian en cada pasada
-- (ux_party_nif). La fecha se SIMULA (p_hoy = 15/12/2026): la prueba no depende del reloj. Las promesas se apuntaron el 10/12.
--   1 · conta_crm_cobranza_gestion_guardar sigue siendo una sola, con seis parámetros (sin sobrecarga), y la tabla tiene sus dos columnas.
--   2 · promesa_guardar: a6 apunta una promesa con importe (sale en gestiones con su importe); importe cero o negativo, 22023; a7, 42501;
--       un importe en una llamada no entra ni a mano (23514).
--   3 · Con la cobranza APAGADA (conta_crm_cobranza_ajuste.encendida = false) promesas_dia no crea nada.
--   4 · Encendida, el 15/12 crea una tarea por cada promesa no cumplida y ninguna por las cumplidas:
--       cumplida con su importe · incumplida · cumplida en parte (cobrado 60,00 de 121,00) · sin importe y pagado todo (cumplida)
--       · pago ANTES de apuntar la promesa, en el límite de Madrid (23:30 UTC del 09/12 = 10/12 en Madrid): no cuenta, incumplida
--       · pago en fecha + 2 (cuenta, cumplida) · una promesa renegociada (la última manda: la vieja no avisa).
--   5 · La tarea: título exacto, responsable a6, colgada de la tarea de cobranza, con el cliente (party_id) y de la cuenta.
--   6 · IDEMPOTENTE: la segunda pasada no crea ninguna más; cada promesa lleva su marca.
--   7 · Misma vara que el front (regla 31): _conta_crm_cobranza_pagos da las cifras que tests/unit/modules/conta/crm/cobranzaPromesas
--       espera para el mismo caso (cobrado 6.000 y debe 6.100 céntimos).
--   8 · conta_crm_cobranza_dia() (lo que llama pg_cron) lleva «promesas» y no duplica nada. Los cobros no se tocan.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CBV4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_cobranza_promesa_guardar(uuid,uuid,date,bigint,text)') is null then raise exception 'PRUEBA CBV4 · 0: falta la 1900.'; end if;
  if to_regprocedure('public.conta_crm_cobranza_promesas_dia(date)') is null then raise exception 'PRUEBA CBV4 · 0: falta la 1901.'; end if;
  -- 1
  if to_regprocedure('public.conta_crm_cobranza_gestion_guardar(uuid,uuid,text,date,uuid,text)') is null
     or (select count(*) from pg_proc where proname = 'conta_crm_cobranza_gestion_guardar' and pronamespace = 'public'::regnamespace) <> 1 then
    raise exception 'PRUEBA CBV4 · 1: queda una sobrecarga de conta_crm_cobranza_gestion_guardar.';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_cobranza_gestion'
         and column_name in ('importe_prometido_cent', 'tarea_incumplida_id')) <> 2 then
    raise exception 'PRUEBA CBV4 · 1: faltan columnas en conta_crm_cobranza_gestion.';
  end if;
end $$;

create temporary table cbv4 (k text primary key, ref uuid, n bigint) on commit drop;
grant all on cbv4 to authenticated, anon;

-- ── Datos inventados ─────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  emp uuid; p uuid; i int;
  n text := lpad((floor(random() * 9000000) + 1000000)::bigint::text, 7, '0');
  -- (clave, nombre, [(gc, cent)]) por cliente: cada uno con sus cuotas devueltas el 02/12 (devueltas el 05/12), en el recibo de diciembre.
  nombres text[] := array['Seguimiento Prueba Uno SL', 'Seguimiento Prueba Dos SL', 'Seguimiento Prueba Tres SL', 'Seguimiento Prueba Cuatro SL',
                          'Seguimiento Prueba Cinco SL', 'Seguimiento Prueba Seis SL', 'Seguimiento Prueba Siete SL'];
begin
  select id into emp from public.company where account_id = a order by created_at, id limit 1;
  if emp is null then raise exception 'PRUEBA CBV4 · 0: la cuenta A no tiene empresa.'; end if;
  for i in 1..7 loop
    insert into public.party (account_id, name, tax_id, source) values (a, nombres[i], public.party_nif('B' || n || i::text), 'manual') returning id into p;
    insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (a, p, 'general', a6, 'vigente', 'sumied');
    insert into cbv4 values ('p' || i, p, null);
    -- una cuota de 121,00 € (el 3, dos de 60,00 y 61,00 €)
    if i = 3 then
      insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, motivo_es, devuelto_el)
      values (emp, 'PMCBV4P3A' || n, a, 'failed', date '2026-12-02', 60.00, 'EUR', 'Fondos insuficientes', date '2026-12-05'),
             (emp, 'PMCBV4P3B' || n, a, 'failed', date '2026-12-02', 61.00, 'EUR', 'Fondos insuficientes', date '2026-12-05');
      insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, devuelto_cent, lineas)
      values (a, emp, p, '2026-12', 'devuelto', 12100, 12100, jsonb_build_array(
        jsonb_build_object('id', 'PMCBV4P3A' || n, 'via', 'gocardless', 'clase', 'devuelto', 'cent', 6000),
        jsonb_build_object('id', 'PMCBV4P3B' || n, 'via', 'gocardless', 'clase', 'devuelto', 'cent', 6100)));
    else
      insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, motivo_es, devuelto_el)
      values (emp, 'PMCBV4P' || i || n, a, 'failed', date '2026-12-02', 121.00, 'EUR', 'Fondos insuficientes', date '2026-12-05');
      insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, devuelto_cent, lineas)
      values (a, emp, p, '2026-12', 'devuelto', 12100, 12100,
              jsonb_build_array(jsonb_build_object('id', 'PMCBV4P' || i || n, 'via', 'gocardless', 'clase', 'devuelto', 'cent', 12100)));
    end if;
  end loop;
  insert into cbv4 values ('emp', emp, null), ('n', null, n::bigint);
end $$;

-- Los pagos (cobrado «por otra vía», atado a la cuota: lo que lee conta_impagados como pagado con certeza).
--   p1: 14/12 (en la ventana: 10/12 a fecha 14/12 + 2) · p3: 60,00 € el 13/12 · p4: 12/12, todo · p5: 09/12 (antes de apuntar la promesa)
--   p6: 15/12 = fecha 13/12 + 2 (el último día que vale)
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; emp uuid := (select ref from cbv4 where k = 'emp'); n text := (select n::text from cbv4 where k = 'n');
begin
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha) values
    (emp, 'PMCBV4P1' || n, a, 'transferencia', date '2026-12-14'),
    (emp, 'PMCBV4P3A' || n, a, 'transferencia', date '2026-12-13'),
    (emp, 'PMCBV4P4' || n, a, 'efectivo', date '2026-12-12'),
    (emp, 'PMCBV4P5' || n, a, 'transferencia', date '2026-12-09'),
    (emp, 'PMCBV4P6' || n, a, 'transferencia', date '2026-12-15');
end $$;

-- La tarea de a6.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
select public.conta_crm_cobranza_generar('c01a0000-0000-4000-8000-00000000000a', '2026-12');
reset role; select set_config('request.jwt.claims', '', true);
insert into cbv4 select 't', tarea_id, null from public.conta_crm_cobranza_mes
 where account_id = 'c01a0000-0000-4000-8000-00000000000a' and responsable_id = 'c01a0000-0000-4000-8000-0000000000a6' and mes = '2026-12';

-- 2 · guardar con importe
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare t uuid := (select ref from cbv4 where k = 't'); p1 uuid := (select ref from cbv4 where k = 'p1'); r jsonb; h jsonb;
begin
  if t is null then raise exception 'PRUEBA CBV4 · 0: nace la tarea de a6.'; end if;
  r := public.conta_crm_cobranza_promesa_guardar(t, p1, current_date + 30, 5000, 'Negociado por teléfono');
  if r->>'tipo' <> 'promesa' then raise exception 'PRUEBA CBV4 · 2: la promesa con importe no se apunta (%).', r; end if;
  h := public.conta_crm_cobranza_gestiones(t);
  if not exists (select 1 from jsonb_array_elements(h) g where g->>'tipo' = 'promesa' and (g->>'importe_prometido_cent')::bigint = 5000
                    and g->>'nota' = 'Negociado por teléfono' and g->>'tarea_incumplida_id' is null) then
    raise exception 'PRUEBA CBV4 · 2: la promesa no sale con su importe (%).', h;
  end if;
  -- sin importe: vale (vacío = lo que debe)
  perform public.conta_crm_cobranza_promesa_guardar(t, p1, current_date + 31);
  if not exists (select 1 from jsonb_array_elements(public.conta_crm_cobranza_gestiones(t)) g where g->>'fecha_promesa' = (current_date + 31)::text and g->'importe_prometido_cent' = 'null'::jsonb) then
    raise exception 'PRUEBA CBV4 · 2: la promesa sin importe no queda vacía.';
  end if;
  begin
    perform public.conta_crm_cobranza_promesa_guardar(t, p1, current_date + 30, 0);
    raise exception 'PRUEBA CBV4 · 2: entra un importe cero.';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_crm_cobranza_promesa_guardar(t, p1, current_date + 30, -100);
    raise exception 'PRUEBA CBV4 · 2: entra un importe negativo.';
  exception when sqlstate '22023' then null; end;
  -- una promesa con fecha pasada no entra (las comprobaciones de siempre)
  begin
    perform public.conta_crm_cobranza_promesa_guardar(t, p1, current_date - 40, 100);
    raise exception 'PRUEBA CBV4 · 2: entra una promesa con fecha pasada.';
  exception when sqlstate '22023' then null; end;
  -- lo de antes sigue: la de seis parámetros apunta una promesa sin importe
  perform public.conta_crm_cobranza_gestion_guardar(t, p1, 'promesa', current_date + 32, null, 'Sin importe');
  if exists (select 1 from public.conta_crm_cobranza_gestion where tarea_id = t and nota = 'Sin importe' and importe_prometido_cent is not null) then
    raise exception 'PRUEBA CBV4 · 2: la de seis parámetros guarda un importe.';
  end if;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
do $$ begin
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, nota, importe_prometido_cent)
  values ('c01a0000-0000-4000-8000-00000000000a', (select ref from cbv4 where k = 't'), (select ref from cbv4 where k = 'p1'), 'llamada', 'x', 100);
  raise exception 'PRUEBA CBV4 · 2: la tabla admite un importe en una llamada.';
exception when check_violation then null; end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  perform public.conta_crm_cobranza_promesa_guardar((select ref from cbv4 where k = 't'), (select ref from cbv4 where k = 'p1'), current_date + 30, 100);
  raise exception 'PRUEBA CBV4 · 2: a7 apunta una promesa en una tarea ajena.';
exception when sqlstate '42501' then null; end $$;
reset role; select set_config('request.jwt.claims', '', true);

-- Las promesas del 10/12 (se apuntaron «el 10/12»; no se pueden apuntar con fecha pasada por la RPC, así que van directas).
--   p1 14/12 12.100 · p2 14/12 12.100 · p3 14/12 12.100 · p4 14/12 vacío · p5 14/12 12.100 (apuntada el 09/12 23:30 UTC = 10/12 en Madrid)
--   p6 13/12 12.100 · p7: la vieja 12/12 12.100 (sin pago) y la nueva, posterior, del 30/12.
delete from public.conta_crm_cobranza_gestion where tarea_id = (select ref from cbv4 where k = 't');
insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, fecha_promesa, importe_prometido_cent, creado_at)
select 'c01a0000-0000-4000-8000-00000000000a', (select ref from cbv4 where k = 't'), (select ref from cbv4 where k = v.p), 'promesa', v.f::date, v.i, v.a::timestamptz
  from (values ('p1', '2026-12-14', 12100, '2026-12-10 09:00:00+00'), ('p2', '2026-12-14', 12100, '2026-12-10 09:00:00+00'),
               ('p3', '2026-12-14', 12100, '2026-12-10 09:00:00+00'), ('p4', '2026-12-14', null, '2026-12-10 09:00:00+00'),
               ('p5', '2026-12-14', 12100, '2026-12-09 23:30:00+00'), ('p6', '2026-12-13', 12100, '2026-12-10 09:00:00+00'),
               ('p7', '2026-12-12', 12100, '2026-12-10 09:00:00+00'), ('p7', '2026-12-30', 12100, '2026-12-11 09:00:00+00')) v(p, f, i, a);
do $$ begin
  if (select count(*) from public.conta_crm_cobranza_gestion where tipo = 'promesa') <> 8 then raise exception 'PRUEBA CBV4 · 0: promesas de la prueba.'; end if;
end $$;

-- 3 · APAGADA: no crea nada
insert into public.conta_crm_cobranza_ajuste (account_id, encendida) values ('c01a0000-0000-4000-8000-00000000000a', false)
  on conflict (account_id) do update set encendida = false;
do $$ declare r jsonb := public.conta_crm_cobranza_promesas_dia(date '2026-12-15'); begin
  if (r->>'creadas')::int <> 0 or (r->>'revisadas')::int <> 0 then raise exception 'PRUEBA CBV4 · 3: con la cobranza apagada se crea o se mira algo (%).', r; end if;
  if exists (select 1 from public.conta_crm_tarea where titulo like 'Promesa incumplida:%' and account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA CBV4 · 3: hay una tarea de promesa incumplida con la cobranza apagada.';
  end if;
end $$;

-- 7 · misma vara que el front: p3 (60,00 € cobrado, 61,00 € debe) y los demás
do $$
declare t timestamptz := timestamptz '2026-12-10 09:00:00+00'; r record; a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  select * into r from public._conta_crm_cobranza_pagos(a, (select ref from cbv4 where k = 'p3'), date '2026-12-10', date '2026-12-16', date '2026-12-15');
  if r.cobrado_cent <> 6000 or r.debe_cent <> 6100 then raise exception 'PRUEBA CBV4 · 7: p3 da cobrado % y debe % (el front: 6000 y 6100).', r.cobrado_cent, r.debe_cent; end if;
  select * into r from public._conta_crm_cobranza_pagos(a, (select ref from cbv4 where k = 'p2'), date '2026-12-10', date '2026-12-16', date '2026-12-15');
  if r.cobrado_cent <> 0 or r.debe_cent <> 12100 then raise exception 'PRUEBA CBV4 · 7: p2 da cobrado % y debe %.', r.cobrado_cent, r.debe_cent; end if;
  select * into r from public._conta_crm_cobranza_pagos(a, (select ref from cbv4 where k = 'p1'), date '2026-12-10', date '2026-12-16', date '2026-12-15');
  if r.cobrado_cent <> 12100 or r.debe_cent <> 0 then raise exception 'PRUEBA CBV4 · 7: p1 da cobrado % y debe %.', r.cobrado_cent, r.debe_cent; end if;
  -- una ventana que empieza el 15/12 deja fuera el pago del 14/12
  select * into r from public._conta_crm_cobranza_pagos(a, (select ref from cbv4 where k = 'p1'), date '2026-12-15', date '2026-12-16', date '2026-12-15');
  if r.cobrado_cent <> 0 then raise exception 'PRUEBA CBV4 · 7: la ventana no corta el pago del 14/12 (%).', r.cobrado_cent; end if;
end $$;

-- 4 · ENCENDIDA, el 15/12
update public.conta_crm_cobranza_ajuste set encendida = true where account_id = 'c01a0000-0000-4000-8000-00000000000a';
do $$
declare r jsonb := public.conta_crm_cobranza_promesas_dia(date '2026-12-15'); a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  kk text; p uuid; v_t record; n_antes bigint;
begin
  raise notice 'PRUEBA CBV4 · 4: %', r;
  -- Debe avisar: p2, p3, p5. NO: p1 (cumplida), p4 (vacío, pagado todo), p6 (pago en fecha + 2), p7 (renegociada).
  if (r->>'creadas')::int <> 3 then raise exception 'PRUEBA CBV4 · 4: se crean % tareas y deben ser 3 (%).', r->>'creadas', r; end if;
  foreach kk in array array['p1', 'p4', 'p6', 'p7'] loop
    p := (select ref from cbv4 where cbv4.k = kk);
    if exists (select 1 from public.conta_crm_cobranza_gestion where party_id = p and tarea_incumplida_id is not null) then
      raise exception 'PRUEBA CBV4 · 4: % lleva una tarea de incumplida y no debía.', kk;
    end if;
  end loop;
  foreach kk in array array['p2', 'p3', 'p5'] loop
    p := (select ref from cbv4 where cbv4.k = kk);
    if not exists (select 1 from public.conta_crm_cobranza_gestion where party_id = p and tarea_incumplida_id is not null) then
      raise exception 'PRUEBA CBV4 · 4: % no lleva su tarea de incumplida.', kk;
    end if;
  end loop;
  -- 5 · la tarea
  select t.*, g.party_id gp into v_t from public.conta_crm_cobranza_gestion g join public.conta_crm_tarea t on t.id = g.tarea_incumplida_id
   where g.party_id = (select ref from cbv4 where k = 'p2');
  if v_t.titulo is distinct from 'Promesa incumplida: Seguimiento Prueba Dos SL prometió 121,00 € para el 14/12' then
    raise exception 'PRUEBA CBV4 · 5: título «%».', v_t.titulo;
  end if;
  if v_t.responsable_id <> 'c01a0000-0000-4000-8000-0000000000a6' or v_t.account_id <> a or v_t.party_id <> (select ref from cbv4 where k = 'p2')
     or v_t.padre_id <> (select ref from cbv4 where k = 't') then
    raise exception 'PRUEBA CBV4 · 5: la tarea no es de a6, de la cuenta A, del cliente y de la tarea de cobranza (%).', v_t;
  end if;
  select t.titulo into v_t.titulo from public.conta_crm_cobranza_gestion g join public.conta_crm_tarea t on t.id = g.tarea_incumplida_id
   where g.party_id = (select ref from cbv4 where k = 'p3');
  if v_t.titulo is distinct from 'Promesa incumplida: Seguimiento Prueba Tres SL prometió 121,00 € para el 14/12' then
    raise exception 'PRUEBA CBV4 · 5: título de la parcial «%».', v_t.titulo;
  end if;
  if not exists (select 1 from public.conta_crm_tarea t join public.conta_crm_cobranza_gestion g on g.tarea_incumplida_id = t.id
                  where g.party_id = (select ref from cbv4 where k = 'p3') and t.detalle like '%Falta 61,00 €.') then
    raise exception 'PRUEBA CBV4 · 5: el detalle de la parcial no dice lo que falta.';
  end if;
  insert into cbv4 values ('tareas', null, (select count(*) from public.conta_crm_tarea where titulo like 'Promesa incumplida:%' and account_id = a));
end $$;

-- 6 · idempotente
do $$
declare r jsonb := public.conta_crm_cobranza_promesas_dia(date '2026-12-15'); a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if (r->>'creadas')::int <> 0 then raise exception 'PRUEBA CBV4 · 6: la segunda pasada crea % tareas (%).', r->>'creadas', r; end if;
  r := public.conta_crm_cobranza_promesas_dia(date '2026-12-16');
  if (r->>'creadas')::int <> 0 then raise exception 'PRUEBA CBV4 · 6: un día después, crea % tareas (%).', r->>'creadas', r; end if;
  if (select count(*) from public.conta_crm_tarea where titulo like 'Promesa incumplida:%' and account_id = a) <> (select n from cbv4 where k = 'tareas') then
    raise exception 'PRUEBA CBV4 · 6: cambió el número de tareas.';
  end if;
  -- antes de la fecha no avisa: la de p7 (30/12) no está vencida
  if exists (select 1 from public.conta_crm_cobranza_gestion where fecha_promesa = date '2026-12-30' and tarea_incumplida_id is not null) then
    raise exception 'PRUEBA CBV4 · 6: avisa una promesa que aún no ha vencido.';
  end if;
end $$;

-- 8 · lo que llama pg_cron
do $$
declare r jsonb := public.conta_crm_cobranza_dia(); a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if not (r ? 'promesas') or r->'promesas' is null or r->'promesas' = 'null'::jsonb then raise exception 'PRUEBA CBV4 · 8: conta_crm_cobranza_dia no lleva «promesas» (%).', r; end if;
  if (select count(*) from public.conta_crm_tarea where titulo like 'Promesa incumplida:%' and account_id = a) <> (select n from cbv4 where k = 'tareas') then
    raise exception 'PRUEBA CBV4 · 8: conta_crm_cobranza_dia duplica tareas.';
  end if;
  -- Los cobros (cuenta A) no se tocaron: las cuotas siguen siendo las 8 insertadas por la prueba.
  if (select count(*) from public.conta_gc_cobro where gc_id like 'PMCBV4%') <> 8 then raise exception 'PRUEBA CBV4 · 8: cambiaron los cobros.'; end if;
end $$;
-- 9 · CRMCSR: una promesa en la tarea «Sin responsable» (responsable_id de la fila del mes = ceros) avisa a quien tenga esa tarea
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_sr uuid; v_resp constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  v_p2 uuid := (select ref from cbv4 where k = 'p2'); v_nueva uuid; v_t record;
begin
  v_sr := public.conta_crm_tarea_crear(a, jsonb_build_object('titulo', 'Cobranza fin de mes · Sin responsable', 'responsable_id', v_resp));
  insert into public.conta_crm_cobranza_mes (account_id, responsable_id, mes, tarea_id, clientes, sin_responsable)
  values (a, '00000000-0000-0000-0000-000000000000', '2026-12', v_sr, 1, true);
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, fecha_promesa, importe_prometido_cent, creado_at)
  values (a, v_sr, v_p2, 'promesa', date '2026-12-14', 12100, timestamptz '2026-12-10 09:00:00+00')
  returning id into v_nueva;
  perform public.conta_crm_cobranza_promesas_dia(date '2026-12-15');
  select t.* into v_t from public.conta_crm_tarea t
    where t.id = (select tarea_incumplida_id from public.conta_crm_cobranza_gestion where id = v_nueva);
  if v_t.id is null then raise exception 'PRUEBA CBV4 · 9: la promesa de «Sin responsable» no creó su tarea.'; end if;
  if v_t.responsable_id <> v_resp or v_t.account_id <> a then
    raise exception 'PRUEBA CBV4 · 9: la tarea de incumplida no va para quien tiene la tarea Sin responsable (%).', v_t.responsable_id;
  end if;
end $$;
do $$ begin raise notice 'PRUEBA CBV4: todo en verde.'; end $$;
rollback;
