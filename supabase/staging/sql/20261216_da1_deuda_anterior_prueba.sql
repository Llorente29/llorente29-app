-- supabase/staging/sql/20261216_da1_deuda_anterior_prueba.sql
--
-- SOLO STAGING. Prueba del DA1 (20261216T1720_da1_deuda_anterior), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo nuevo:
-- public.conta_recibos_control_igualar(uuid,text), public.conta_impagados(uuid,date), la tabla public.conta_deuda_anterior
-- y public.conta_deuda_anterior_lista, _guardar, _quitar y _cobrada.
--
-- En la gestoría de la cuenta del núcleo (semilla K02), con dos clientes inventados (T11): uno con el recibo de noviembre
-- devuelto (106,00 €) y otro sin nada en Sumied. Por sus CAMINOS:
--   1. Guardar: lo de después del 01/11 y el importe cero no entran; la deuda de los dos, sí, con su frase.
--   2. Los recibos de diciembre llevan la deuda como línea arrastrada «deuda», sin recargo; el del cliente sin nada nace
--      «devuelto», por transferencia.
--   3. conta_impagados la da como cuota «deuda_anterior» en el recibo más antiguo vivo (noviembre para el primero), con
--      su concepto; y el tope del aviso de noviembre la cuenta.
--   4. Cobrada en efectivo: el recibo pasa a pagado y la cuota sale pagada «por otra vía».
--   5. Quitar: deja de contar; el recibo de diciembre del primero se queda sin ella.
--   6. La lista la ve; sin permiso de gestoría (un usuario de otra cuenta) no se guarda.
--   7. La vuelta atrás deja las dos funciones como estaban y quita la tabla y las funciones nuevas.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DA1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_deuda_anterior') is null then raise exception 'PRUEBA DA1 · 0: falta la 1720 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA DA1 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _da (clave text primary key, v text) on commit drop;
grant select, insert, update on _da to authenticated, anon, service_role;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid; t uuid; nov uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente DA1 Con Noviembre', 'B00000596') returning id into s;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente DA1 Solo Deuda', 'B00000604') returning id into t;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent) values (a, e, s, '2026-11', 'devuelto', 10600) returning id into nov;
  insert into _da values ('s', s::text), ('t', t::text), ('nov', nov::text);
end $$;

-- ── 1 · Guardar ──────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; ok boolean;
begin
  ok := false;
  begin
    perform public.conta_deuda_anterior_guardar(e, (select v::uuid from _da where clave = 's'), 'Noviembre', date '2026-11-05', 10);
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA DA1 · 1: entra una deuda de después del 01/11.'; end if;
  ok := false;
  begin
    perform public.conta_deuda_anterior_guardar(e, (select v::uuid from _da where clave = 's'), 'Nada', date '2026-07-01', 0);
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA DA1 · 1: entra una deuda de 0 €.'; end if;
  r := public.conta_deuda_anterior_guardar(e, (select v::uuid from _da where clave = 's'), 'Cuotas de julio a octubre', date '2026-07-01', 345.20, '1/364', null);
  if r->>'frase' not like 'Apuntado: Cliente DA1 Con Noviembre debe 345,20 €%' then raise exception 'PRUEBA DA1 · 1: la frase dice «%».', r->>'frase'; end if;
  insert into _da values ('ds', r->>'id');
  r := public.conta_deuda_anterior_guardar(e, (select v::uuid from _da where clave = 't'), 'Impuesto de Sociedades 2024', date '2025-07-25', 1045);
  insert into _da values ('dt', r->>'id');
  raise notice 'PRUEBA DA1 · 1: lo de después del 01/11 y el cero no entran; las dos deudas, sí (%).', r->>'frase';
end $$;
reset role;

-- ── 2 · Los recibos de diciembre ─────────────────────────────────────────────
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; rs public.conta_recibo_control; rt public.conta_recibo_control; l jsonb;
begin
  select * into rs from public.conta_recibo_control where company_id = e and party_id = (select v::uuid from _da where clave = 's') and mes = '2026-12';
  select * into rt from public.conta_recibo_control where company_id = e and party_id = (select v::uuid from _da where clave = 't') and mes = '2026-12';
  if rs.id is null or rt.id is null then raise exception 'PRUEBA DA1 · 2: falta un recibo de diciembre (s %, t %).', rs.id, rt.id; end if;
  if rs.arrastrado_cent <> 34520 or rs.recargo_cent <> 0 or rs.estado <> 'devuelto' then
    raise exception 'PRUEBA DA1 · 2: el de s dice arrastrado %, recargo %, %.', rs.arrastrado_cent, rs.recargo_cent, rs.estado;
  end if;
  if rt.arrastrado_cent <> 104500 or rt.estado <> 'devuelto' or rt.forma_pago <> 'transferencia' then
    raise exception 'PRUEBA DA1 · 2: el de t dice arrastrado %, %, %.', rt.arrastrado_cent, rt.estado, rt.forma_pago;
  end if;
  l := rt.lineas->0;
  if l->>'via' <> 'deuda' or l->>'id' <> 'deuda:' || (select v from _da where clave = 'dt') or (l->>'arrastrado')::boolean is not true
     or (l->>'recargo')::int <> 0 or l->>'origen' <> '2025-07' or l->>'concepto' <> 'Impuesto de Sociedades 2024' then
    raise exception 'PRUEBA DA1 · 2: la línea de t es %.', l;
  end if;
  raise notice 'PRUEBA DA1 · 2: diciembre lleva la deuda arrastrada, sin recargo (s 345,20 €, t 1.045,00 € por transferencia).';
end $$;

-- ── 3 · conta_impagados y el tope ────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; j jsonb; cs jsonb; ct jsonb;
begin
  j := public.conta_impagados(e, null);
  select x into cs from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'deuda:' || (select v from _da where clave = 'ds');
  select x into ct from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' = 'deuda:' || (select v from _da where clave = 'dt');
  if cs is null or ct is null then raise exception 'PRUEBA DA1 · 3: conta_impagados no trae las deudas.'; end if;
  if cs->>'recibo_id' <> (select v from _da where clave = 'nov') or cs->>'mes' <> '2026-11' or cs->>'estado_gc' <> 'deuda_anterior'
     or (cs->>'cent')::int <> 34520 or cs->>'concepto' <> 'Cuotas de julio a octubre' or cs->>'pagado_por' is not null then
    raise exception 'PRUEBA DA1 · 3: la de s es %.', cs;
  end if;
  if ct->>'mes' <> '2026-12' or ct->>'recibo_id' is null or ct->>'fecha' <> '2025-07-25' then raise exception 'PRUEBA DA1 · 3: la de t es %.', ct; end if;
  raise notice 'PRUEBA DA1 · 3: conta_impagados las da en su recibo vivo más antiguo (s en noviembre, t en diciembre).';
end $$;
reset role;
do $$ begin
  if public._conta_recobro_tope((select v::uuid from _da where clave = 'nov')) <> 34520 then
    raise exception 'PRUEBA DA1 · 3: el tope de noviembre da %.', public._conta_recobro_tope((select v::uuid from _da where clave = 'nov'));
  end if;
  raise notice 'PRUEBA DA1 · 3: el tope del aviso de noviembre cuenta la deuda (345,20 €).';
end $$;

-- ── 4 · Cobrada ──────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_deuda_anterior_cobrada('c0e20000-0000-4000-8000-0000000000e3', (select v::uuid from _da where clave = 'dt'), 'efectivo', public.conta_hoy(), 'Pagó en la oficina');
  if r->>'frase' not like 'Guardado: Cliente DA1 Solo Deuda pagó los 1.045,00 €%en efectivo%' then raise exception 'PRUEBA DA1 · 4: la frase dice «%».', r->>'frase'; end if;
end $$;
reset role;
set constraints all immediate;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; rt public.conta_recibo_control; ct jsonb;
begin
  select * into rt from public.conta_recibo_control where company_id = e and party_id = (select v::uuid from _da where clave = 't') and mes = '2026-12';
  if rt.estado <> 'pagado' then raise exception 'PRUEBA DA1 · 4: el recibo de t sigue %.', rt.estado; end if;
  select x into ct from jsonb_array_elements(public.conta_impagados(e, null)->'cuotas') x where x->>'gc_id' = 'deuda:' || (select v from _da where clave = 'dt');
  if ct->>'pagado_por' <> 'otra_via' then raise exception 'PRUEBA DA1 · 4: la cuota de t es %.', ct; end if;
  raise notice 'PRUEBA DA1 · 4: cobrada en efectivo, el recibo de t queda pagado y la cuota, pagada por otra vía.';
end $$;

-- ── 5 · Quitar ───────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_deuda_anterior_quitar('c0e20000-0000-4000-8000-0000000000e3', (select v::uuid from _da where clave = 'ds'), 'Apuntada dos veces');
  if r->>'frase' not like 'Quitado: los 345,20 €%' then raise exception 'PRUEBA DA1 · 5: la frase dice «%».', r->>'frase'; end if;
end $$;
reset role;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; rs public.conta_recibo_control;
begin
  select * into rs from public.conta_recibo_control where company_id = e and party_id = (select v::uuid from _da where clave = 's') and mes = '2026-12';
  if coalesce(rs.arrastrado_cent, 0) <> 0 or rs.estado <> 'anulado' then raise exception 'PRUEBA DA1 · 5: el de s dice arrastrado %, %.', rs.arrastrado_cent, rs.estado; end if;
  if exists (select 1 from jsonb_array_elements(public.conta_impagados(e, null)->'cuotas') x where x->>'gc_id' = 'deuda:' || (select v from _da where clave = 'ds')) then
    raise exception 'PRUEBA DA1 · 5: la deuda quitada sigue en conta_impagados.';
  end if;
  raise notice 'PRUEBA DA1 · 5: quitada, deja de contar (diciembre de s, anulado sin cifras).';
end $$;

-- ── 6 · La lista y los permisos ──────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare j jsonb;
begin
  j := public.conta_deuda_anterior_lista('c0e20000-0000-4000-8000-0000000000e3');
  if jsonb_array_length(j->'deudas') <> 2 then raise exception 'PRUEBA DA1 · 6: la lista trae %.', jsonb_array_length(j->'deudas'); end if;
  if (select count(*) from jsonb_array_elements(j->'deudas') x where x->>'cobrada_via' = 'efectivo') <> 1
     or (select count(*) from jsonb_array_elements(j->'deudas') x where x->>'quitada_motivo' = 'Apuntada dos veces') <> 1 then
    raise exception 'PRUEBA DA1 · 6: la lista no dice cobrada y quitada: %.', j->'deudas';
  end if;
  if (select count(*) from public.conta_deuda_anterior) <> 2 then raise exception 'PRUEBA DA1 · 6: la tabla no se lee con RLS.'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$
declare ok boolean := false;
begin
  begin
    perform public.conta_deuda_anterior_guardar('c0e20000-0000-4000-8000-0000000000e3', (select v::uuid from _da where clave = 't'), 'Intruso', date '2026-01-01', 1);
  exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA DA1 · 6: alguien sin permiso apunta deuda.'; end if;
  if (select count(*) from public.conta_deuda_anterior) <> 0 then raise exception 'PRUEBA DA1 · 6: otra cuenta lee la deuda.'; end if;
  raise notice 'PRUEBA DA1 · 6: la lista dice cobrada y quitada; otra cuenta ni la lee ni la apunta.';
end $$;
reset role;

-- ── 7 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261216T1720_da1_deuda_anterior.down.sql
do $$ begin
  if to_regclass('public.conta_deuda_anterior') is not null or to_regprocedure('public.conta_deuda_anterior_lista(uuid)') is not null then
    raise exception 'PRUEBA DA1 · 7: la tabla o sus funciones siguen.';
  end if;
  if strpos(pg_get_functiondef('public.conta_recibos_control_igualar(uuid,text)'::regprocedure), 'conta_deuda_anterior') > 0
     or strpos(pg_get_functiondef('public.conta_impagados(uuid,date)'::regprocedure), 'conta_deuda_anterior') > 0 then
    raise exception 'PRUEBA DA1 · 7: las funciones no han vuelto a las de antes.';
  end if;
  raise notice 'PRUEBA DA1 · 7: la vuelta atrás deja las dos funciones como estaban y quita lo nuevo.';
end $$;

rollback;
