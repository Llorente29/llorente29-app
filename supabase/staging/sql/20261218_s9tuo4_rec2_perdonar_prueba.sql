-- supabase/staging/sql/20261218_s9tuo4_rec2_perdonar_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del REC2 (20261218T0830_s9tuo4_rec2_perdonar_recargo), con el REC1 (0700_mqlqi8) delante.
-- Todo en una transacción con ROLLBACK. Nombra lo que cambia y lo nuevo: public.conta_recibos_control_igualar(uuid,text),
-- public.conta_cruce_otra_empresa(uuid), public.conta_recibos_cobros(uuid,text), public.conta_impagados(uuid,date),
-- public.conta_banco_cobros_datos(uuid), la tabla public.conta_recargo_perdonado, public._conta_recargo_perdonado(uuid,uuid,text),
-- public.conta_recargo_perdonar(uuid,uuid,text,text,text) y public.conta_recargo_restaurar(uuid,uuid,text,text).
--
-- En la gestoría del núcleo (semilla K02), con un cliente inventado (T11) y dos cuotas de noviembre devueltas (60,50 y 40,00 €):
--   1. Sin perdón: el recibo de diciembre arrastra las dos con 2 × 2,00 € y conta_impagados no dice nada de perdón.
--   2. Perdonar UNA cuota: pide motivo; el recibo de diciembre baja a 2,00 € de recargo; conta_impagados dice quién, cuándo y por qué
--      solo en esa cuota; el cuadre del banco (conta_banco_cobros_datos) la marca sin_recargo; perdonar dos veces dice «ya».
--   3. Perdonar a TODO el cliente: el recargo del recibo queda en 0 y las dos cuotas lo dicen.
--   4. Volver a cobrar: se quita el perdón del cliente y de la cuota; el recargo vuelve a 4,00 €; el perdón queda anotado como quitado.
--   5. Permisos: otra cuenta ni lo lee ni lo perdona.
--   6. La vuelta atrás deja las cinco funciones como estaban y quita la tabla y las funciones nuevas.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REC2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_recargo_perdonado') is null then raise exception 'PRUEBA REC2 · 0: falta la 0830 delante.'; end if;
  if to_regprocedure('public._conta_recargo_cent(uuid)') is null then raise exception 'PRUEBA REC2 · 0: falta la 0700 (REC1) delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA REC2 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _r2 (clave text primary key, v text) on commit drop;
grant select, insert, update on _r2 to authenticated, anon, service_role;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente REC2 Uno', 'B00000612') returning id into s;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (e, 'CU0000R2UNO', a, 'Cliente REC2 Uno', s);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, s, a, 'CU0000R2UNO');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (e, 'MD0000R2UNO', a, 'CU0000R2UNO', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, mandato_gc_id, motivo_es) values
    (e, 'PM0000R2A', a, 'failed', date '2026-11-04', 60.50, 'MD0000R2UNO', 'Fondos insuficientes'),
    (e, 'PM0000R2B', a, 'failed', date '2026-11-18', 40.00, 'MD0000R2UNO', 'Fondos insuficientes'),
    (e, 'PM0000R2C', a, 'pending_submission', date '2026-12-04', 60.50, 'MD0000R2UNO', null);
  insert into _r2 values ('s', s::text);
  perform public.conta_recibos_control_igualar(e, '2026-11');
  perform public.conta_recibos_control_igualar(e, '2026-12');
end $$;

-- ── 1 · Sin perdón ───────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r public.conta_recibo_control; j jsonb;
begin
  select * into r from public.conta_recibo_control where company_id = e and party_id = (select v::uuid from _r2 where clave = 's') and mes = '2026-12';
  if r.arrastrado_cent is distinct from 10050 or r.recargo_cent is distinct from 400 then raise exception 'PRUEBA REC2 · 1: diciembre arrastra % y recargo % (esperaba 10050 y 400).', r.arrastrado_cent, r.recargo_cent; end if;
  j := public.conta_impagados(e, date '2026-12-18');
  if (select count(*) from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' like 'PM0000R2%') <> 2
     or (select count(*) from jsonb_array_elements(j->'cuotas') x where x->>'gc_id' like 'PM0000R2%' and (x->>'recargo_perdonado')::boolean) <> 0 then
    raise exception 'PRUEBA REC2 · 1: algo sale perdonado sin perdonar.';
  end if;
  raise notice 'PRUEBA REC2 · 1: sin perdón, diciembre arrastra 100,50 € con 4,00 € de recargo.';
end $$;

-- ── 2 · Perdonar una cuota ───────────────────────────────────────────────────
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid := (select v::uuid from _r2 where clave = 's'); r public.conta_recibo_control; j jsonb; x jsonb; ok boolean;
begin
  ok := false;
  begin perform public.conta_recargo_perdonar(e, s, 'PM0000R2A', '  ', 'Persona de prueba'); exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA REC2 · 2: se perdona sin motivo.'; end if;
  ok := false;
  begin perform public.conta_recargo_perdonar(e, s, 'PM0000NOEXISTE', 'Error del banco', 'Persona de prueba'); exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA REC2 · 2: se perdona una cuota que no existe.'; end if;
  j := public.conta_recargo_perdonar(e, s, 'PM0000R2A', 'Error del banco', 'Persona de prueba');
  if (j->>'ya')::boolean or j->>'frase' not like 'Recargo perdonado: la cuota devuelta de Cliente REC2 Uno. Lo anota Persona de prueba: «Error del banco»%' then
    raise exception 'PRUEBA REC2 · 2: la frase dice «%».', j->>'frase';
  end if;
  if not (public.conta_recargo_perdonar(e, s, 'PM0000R2A', 'Otra vez', 'Persona de prueba')->>'ya')::boolean then raise exception 'PRUEBA REC2 · 2: perdonar dos veces no dice «ya».'; end if;
  reset role; perform public.conta_recibos_control_igualar(e, '2026-12'); set local role authenticated;
  select * into r from public.conta_recibo_control where company_id = e and party_id = s and mes = '2026-12';
  if r.recargo_cent is distinct from 200 then raise exception 'PRUEBA REC2 · 2: el recibo de diciembre lleva % de recargo (esperaba 200).', r.recargo_cent; end if;
  if (select (l->>'recargo')::int from jsonb_array_elements(r.lineas) l where l->>'id' = 'PM0000R2A') is distinct from 0
     or (select (l->>'recargo')::int from jsonb_array_elements(r.lineas) l where l->>'id' = 'PM0000R2B') is distinct from 200 then
    raise exception 'PRUEBA REC2 · 2: las líneas no dicen el perdón: %.', r.lineas;
  end if;
  j := public.conta_impagados(e, date '2026-12-18');
  select z into x from jsonb_array_elements(j->'cuotas') z where z->>'gc_id' = 'PM0000R2A';
  if x is null then raise exception 'PRUEBA REC2 · 2: conta_impagados no trae la cuota A.'; end if;
  if not coalesce((x->>'recargo_perdonado')::boolean, false) or x->>'recargo_perdonado_alcance' is distinct from 'cuota' or x->>'recargo_perdonado_motivo' is distinct from 'Error del banco' or x->>'recargo_perdonado_por' is distinct from 'Persona de prueba' then
    raise exception 'PRUEBA REC2 · 2: conta_impagados no dice el perdón de la cuota: %.', x;
  end if;
  if (select (z->>'recargo_perdonado')::boolean from jsonb_array_elements(j->'cuotas') z where z->>'gc_id' = 'PM0000R2B') is distinct from false then
    raise exception 'PRUEBA REC2 · 2: la otra cuota sale perdonada.';
  end if;
  -- El cuadre del banco: la cuota perdonada va sin recargo; la otra, con él.
  j := public.conta_banco_cobros_datos(e);
  if (select (z->>'sin_recargo')::boolean from jsonb_array_elements(j->'recibos') z where z->>'gc_id' = 'PM0000R2A') is not true
     or (select (z->>'sin_recargo')::boolean from jsonb_array_elements(j->'recibos') z where z->>'gc_id' = 'PM0000R2B') is not false then
    raise exception 'PRUEBA REC2 · 2: conta_banco_cobros_datos no marca sin_recargo: %.', j->'recibos';
  end if;
  -- Recibos y cobros (con sus propuestas, que suman el recargo de cada cuota) y el cruce entre empresas se leen sin fallar con el perdón puesto.
  if jsonb_array_length(public.conta_recibos_cobros(e, '2026-12')->'recibos') < 1 then raise exception 'PRUEBA REC2 · 2: conta_recibos_cobros no trae el recibo.'; end if;
  perform public.conta_cruce_otra_empresa(e);
  raise notice 'PRUEBA REC2 · 2: una cuota perdonada: recargo 2,00 € en diciembre, quién y por qué en conta_impagados, sin_recargo en el cuadre.';
end $$;

-- ── 3 · Perdonar a todo el cliente ───────────────────────────────────────────
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid := (select v::uuid from _r2 where clave = 's'); r public.conta_recibo_control; j jsonb;
begin
  perform public.conta_recargo_perdonar(e, s, null, 'Acuerdo con el despacho', 'Persona de prueba');
  reset role; perform public.conta_recibos_control_igualar(e, '2026-12'); set local role authenticated;
  select * into r from public.conta_recibo_control where company_id = e and party_id = s and mes = '2026-12';
  if r.recargo_cent is distinct from 0 then raise exception 'PRUEBA REC2 · 3: con todo el cliente perdonado el recargo es % (esperaba 0).', r.recargo_cent; end if;
  j := public.conta_impagados(e, date '2026-12-18');
  -- La de la cuota manda sobre la del cliente: A dice «cuota», B dice «cliente».
  if (select z->>'recargo_perdonado_alcance' from jsonb_array_elements(j->'cuotas') z where z->>'gc_id' = 'PM0000R2A') is distinct from 'cuota'
     or (select z->>'recargo_perdonado_alcance' from jsonb_array_elements(j->'cuotas') z where z->>'gc_id' = 'PM0000R2B') is distinct from 'cliente' then
    raise exception 'PRUEBA REC2 · 3: el alcance no es el esperado.';
  end if;
  -- Una cuota que llegue después también va sin recargo.
  if public._conta_recargo_perdonado(e, s, 'PM0000FUTURA') is not true then raise exception 'PRUEBA REC2 · 3: lo futuro del cliente no va perdonado.'; end if;
  raise notice 'PRUEBA REC2 · 3: todo el cliente perdonado: recargo 0 en diciembre y también para lo que llegue.';
end $$;

-- ── 4 · Volver a cobrar ──────────────────────────────────────────────────────
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid := (select v::uuid from _r2 where clave = 's'); r public.conta_recibo_control; j jsonb;
begin
  j := public.conta_recargo_restaurar(e, s, null, 'Persona de prueba');
  if (j->>'quitados')::int <> 1 then raise exception 'PRUEBA REC2 · 4: quitó % perdones del cliente.', j->>'quitados'; end if;
  reset role; perform public.conta_recibos_control_igualar(e, '2026-12'); set local role authenticated;
  select * into r from public.conta_recibo_control where company_id = e and party_id = s and mes = '2026-12';
  if r.recargo_cent is distinct from 200 then raise exception 'PRUEBA REC2 · 4: tras quitar el del cliente queda % (esperaba 200, la cuota A sigue perdonada).', r.recargo_cent; end if;
  perform public.conta_recargo_restaurar(e, s, 'PM0000R2A', 'Persona de prueba');
  reset role; perform public.conta_recibos_control_igualar(e, '2026-12'); set local role authenticated;
  select * into r from public.conta_recibo_control where company_id = e and party_id = s and mes = '2026-12';
  if r.recargo_cent is distinct from 400 then raise exception 'PRUEBA REC2 · 4: tras quitar todo el recargo es % (esperaba 400).', r.recargo_cent; end if;
  if (public.conta_recargo_restaurar(e, s, 'PM0000R2A', 'Persona de prueba')->>'quitados')::int <> 0 then raise exception 'PRUEBA REC2 · 4: quitar dos veces no dice 0.'; end if;
  -- Queda anotado, sin borrar: dos filas quitadas con quién y cuándo.
  if (select count(*) from public.conta_recargo_perdonado where company_id = e and party_id = s and quitado_at is not null and quitado_por_nombre = 'Persona de prueba') <> 2
     or (select count(*) from public.conta_recargo_perdonado where company_id = e and party_id = s and quitado_at is null) <> 0 then
    raise exception 'PRUEBA REC2 · 4: el historial del perdón no queda anotado.';
  end if;
  -- Se puede perdonar de nuevo lo que se había quitado.
  perform public.conta_recargo_perdonar(e, s, 'PM0000R2A', 'Otra vez, por error del banco', 'Persona de prueba');
  if (select count(*) from public.conta_recargo_perdonado where company_id = e and party_id = s) <> 3 then raise exception 'PRUEBA REC2 · 4: no deja perdonar de nuevo.'; end if;
  raise notice 'PRUEBA REC2 · 4: volver a cobrar deja el recargo en 4,00 €, el perdón anotado como quitado y se puede perdonar otra vez.';
end $$;

-- ── 5 · Permisos ─────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid := (select v::uuid from _r2 where clave = 's'); ok boolean := false;
begin
  begin perform public.conta_recargo_perdonar(e, s, null, 'Intruso', 'Intruso'); exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA REC2 · 5: alguien de otra cuenta perdona.'; end if;
  if (select count(*) from public.conta_recargo_perdonado) <> 0 then raise exception 'PRUEBA REC2 · 5: otra cuenta lee los perdones.'; end if;
  raise notice 'PRUEBA REC2 · 5: otra cuenta ni lo lee ni lo perdona.';
end $$;
reset role;

-- ── 6 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261218T0830_s9tuo4_rec2_perdonar_recargo.down.sql
do $$ begin
  if to_regclass('public.conta_recargo_perdonado') is not null or to_regprocedure('public.conta_recargo_perdonar(uuid,uuid,text,text,text)') is not null then
    raise exception 'PRUEBA REC2 · 6: la tabla o sus funciones siguen.';
  end if;
  if strpos(pg_get_functiondef('public.conta_recibos_control_igualar(uuid,text)'::regprocedure), 'conta_recargo_perdonado') > 0
     or strpos(pg_get_functiondef('public.conta_impagados(uuid,date)'::regprocedure), 'conta_recargo_perdonado') > 0
     or strpos(pg_get_functiondef('public.conta_banco_cobros_datos(uuid)'::regprocedure), 'conta_recargo_perdonado') > 0
     or strpos(pg_get_functiondef('public.conta_cruce_otra_empresa(uuid)'::regprocedure), 'conta_recargo_perdonado') > 0
     or strpos(pg_get_functiondef('public.conta_recibos_cobros(uuid,text)'::regprocedure), 'conta_recargo_perdonado') > 0 then
    raise exception 'PRUEBA REC2 · 6: las funciones no han vuelto a las de antes.';
  end if;
  raise notice 'PRUEBA REC2 · 6: la vuelta atrás deja las cinco funciones como estaban y quita lo nuevo.';
end $$;

select 'REC2 · prueba en verde' as resultado;
rollback;
