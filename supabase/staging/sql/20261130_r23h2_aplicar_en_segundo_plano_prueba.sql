-- supabase/staging/sql/20261130_r23h2_aplicar_en_segundo_plano_prueba.sql
--
-- SOLO STAGING. Prueba del R23h2 (20261130T1700), que el ensayo de staging pone delante en la misma sesión. Todo en una
-- transacción con ROLLBACK: staging no cambia. Con datos INVENTADOS («PERSONA INVENTADA n», NIF que la prueba calcula, de
-- la serie 0009xxxx) en la cuenta de prueba A, con el VOLUMEN de QBO Integrity del 30/11: 473 fichas y unos 2.700 datos
-- que se arreglan solos. Lo que se prueba:
--   1. Pedirlo: con otro número no pide nada; un trabajador no puede; con el bueno, guarda el plan (la comparación, una vez)
--      y tarda lo que la comparación, muy por debajo de los 8 s de la API; pedirlo dos veces no pide dos.
--   2. El trabajo, por tandas de 50 fichas: cada una muy por debajo de su límite; si la ficha ha cambiado mientras, ese dato
--      no se toca y se dice por qué; se para (como un corte del servidor) y «Seguir aplicando» lo retoma donde iba.
--   3. Al acabar: cuántos datos y fichas, la frase, lo que no se pudo y por qué; cada dato apuntado con quién y su lote.
--   4. conta_clientes_datos_aplicar (la de antes, misma firma) ya no escribe: pide.
--   5. «Guardar en la ficha» de un cliente: menos de 1 s.
--   6. La vuelta atrás: conta_clientes_datos_aplicar como la dejó el R23h, fuera lo nuevo; lo escrito se queda.
-- Los tiempos salen en el registro («R23h2 · TIEMPOS»).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23h2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_clientes_datos_aplicar_pedir(uuid,integer,text)') is null then raise exception 'PRUEBA R23h2 · 0: falta la 20261130T1700 delante.'; end if;
  if (select count(*) from public.conta_cp_municipio) < 10000 then raise exception 'PRUEBA R23h2 · 0: falta el catálogo de códigos postales del INE (la 0700 del R23h).'; end if;
end $$;
set local statement_timeout = '300s';

-- El volumen de QBO: 473 clientes inventados. Bitrix24 y Cegid dicen lo mismo; la ficha tiene el nombre y el NIF, y unos sí
-- y otros no la calle, el código postal, la provincia, el correo y el teléfono.
create temp table _r23h2 (k text primary key, v text) on commit drop;
grant all on _r23h2 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid; p uuid; i int; n int; v_nif text; ln text;
begin
  select id into e from public.company where account_id = a order by created_at limit 1;
  insert into _r23h2 values ('e', e::text);
  if not exists (select 1 from public.conta_gestoria_lectura where account_id = a and origen = 'crm') then
    insert into public.conta_gestoria_lectura (account_id, origen, entorno, por, estado, empezada_at) values (a, 'crm', 'pruebas', 'persona', 'bien', now());
  end if;
  for i in 1..473 loop
    n := 95000 + i;
    v_nif := lpad(n::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1);
    ln := 'PERSONA INVENTADA ' || i;
    insert into public.party (account_id, name, tax_id, source, created_by_name) values (a, ln, v_nif, 'crm', 'Prueba R23h2') returning id into p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_province, email, phone)
    values (p, a, case when i % 8 = 0 then ln else ln || ' PRUEBA' end,
            case when i % 6 = 0 then 'Calle Inventada ' || i || ', 1º A' end, case when i % 4 <> 0 then '28051' end,
            case when i % 6 = 1 then 'Madrid' end, case when i % 6 = 2 then 'c' || i || '@inventada.es' end, case when i % 6 = 0 then '+34600' || lpad(i::text, 6, '0') end);
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, p, a, 85000 + i);
    insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, ficha, huella)
    values (p, a, 'bitrix24', 'empresa', (75000 + i)::text, jsonb_build_object('nombre', ln || ' PRUEBA', 'nif', v_nif, 'calle', 'Calle Inventada ' || i || ', 1º A 28051 MADRID', 'cp', '28051',
      'correos', jsonb_build_array('c' || i || '@inventada.es'), 'telefonos', jsonb_build_array('600' || lpad(i::text, 6, '0')), 'tipoFicha', 'empresa', 'idExterno', (75000 + i)::text), 'prueba');
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (e, a, 85000 + i, ln || ' PRUEBA', v_nif);
    insert into _r23h2 values ('p' || i, p::text);
  end loop;
end $$;

-- 1 · Pedirlo (como el administrador a1) ------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_e uuid := (select v::uuid from _r23h2 where k = 'e'); n int; r jsonb; r2 jsonb; t0 timestamptz; v_ms int; v_vol int;
begin
  t0 := clock_timestamp();
  r := public.conta_clientes_datos(v_e)->'resumen';
  insert into _r23h2 values ('ms_leer', round(extract(epoch from clock_timestamp() - t0) * 1000)::text);
  n := (r->>'datosSolos')::int;
  select count(*) into v_vol from jsonb_array_elements((public.conta_clientes_datos(v_e))->'clientes') c
   where (c->>'partyId')::uuid in (select v::uuid from _r23h2 where k ~ '^p\d+$') and exists (select 1 from jsonb_array_elements(c->'datos') d where d->>'estado' = 'solo');
  if v_vol <> 473 or n < 2600 then raise exception 'PRUEBA R23h2 · 1: el volumen no es el de QBO (% fichas, % datos).', v_vol, n; end if;
  insert into _r23h2 values ('n', n::text);
  begin
    perform public.conta_clientes_datos_aplicar_pedir(v_e, n + 1);
    raise exception 'PRUEBA R23h2 · 1: se pide con otro número.';
  exception when sqlstate '40001' then null;
  end;
  if public.conta_clientes_datos_aplicar_avance(v_e)->>'estado' <> 'nada' then raise exception 'PRUEBA R23h2 · 1: con otro número queda algo pedido.'; end if;
  t0 := clock_timestamp();
  r := public.conta_clientes_datos_aplicar_pedir(v_e, n);
  v_ms := round(extract(epoch from clock_timestamp() - t0) * 1000);
  insert into _r23h2 values ('ms_pedir', v_ms::text), ('id', r->>'id'), ('fichas', r->>'fichas');
  if r->>'estado' <> 'en_cola' or (r->>'datos')::int <> n or (r->>'hechas')::int <> 0 then raise exception 'PRUEBA R23h2 · 1: pedirlo dice %', r; end if;
  if v_ms > 6000 then raise exception 'PRUEBA R23h2 · 1: pedirlo tarda % ms (la API corta a los 8 s).', v_ms; end if;
  -- Nada escrito todavía.
  if exists (select 1 from public.conta_cliente_dato_cambio where lote = (r->>'id')::uuid) then raise exception 'PRUEBA R23h2 · 1: pedirlo ya escribe.'; end if;
  r2 := public.conta_clientes_datos_aplicar_pedir(v_e, n);
  if r2->>'id' <> r->>'id' or r2->>'estado' <> 'en_cola' then raise exception 'PRUEBA R23h2 · 1: pedirlo dos veces pide dos.'; end if;
  raise notice 'R23h2 · 1: pedirlo (% datos en % fichas) guarda la comparación, sin escribir nada, en % ms; con otro número no pide; dos veces, uno. OK', n, (r->>'fichas'), v_ms;
end $$;
reset role;

-- Un trabajador no lo pide.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  perform public.conta_clientes_datos_aplicar_pedir((select v::uuid from _r23h2 where k = 'e'), 1);
  raise exception 'PRUEBA R23h2 · 1: un trabajador lo pide.';
exception when sqlstate '42501' then raise notice 'R23h2 · 1: un trabajador no lo pide. OK';
end $$;
reset role;

-- 2 · El trabajo, por tandas ------------------------------------------------------------------------------------------------
do $$
declare v_id uuid := (select v::uuid from _r23h2 where k = 'id'); v_e uuid := (select v::uuid from _r23h2 where k = 'e'); t text; t0 timestamptz; v_ms int; v_max int := 0;
  v_tandas int := 0; v_total int := 0; a public.conta_cliente_datos_aplicacion; r jsonb; p_ult uuid;
begin
  -- La primera tanda: 50 fichas.
  t0 := clock_timestamp(); t := public.conta_clientes_datos_aplicar_trabajar(v_id); v_ms := round(extract(epoch from clock_timestamp() - t0) * 1000);
  v_max := greatest(v_max, v_ms); v_total := v_total + v_ms; v_tandas := v_tandas + 1;
  select * into a from public.conta_cliente_datos_aplicacion where id = v_id;
  if a.hechas <> 50 or a.tandas <> 1 or a.escritos = 0 then raise exception 'PRUEBA R23h2 · 2: la primera tanda deja % (%).', row_to_json(a)::jsonb - 'plan', t; end if;
  if (select count(*) from public.conta_cliente_dato_cambio where lote = v_id) <> a.escritos then raise exception 'PRUEBA R23h2 · 2: lo escrito no está apuntado con su lote.'; end if;
  -- Se para, como si el servidor la hubiera cortado: «Seguir aplicando» la retoma donde iba (la ficha 51).
  update public.conta_cliente_datos_aplicacion set estado = 'fallo', terminado_en = now(), motivo = 'cortado',
    mensaje = 'Se ha parado: el servidor ha cortado la tanda dos veces.' where id = v_id;
  -- Mientras, alguien cambia el teléfono de la última ficha del plan (la escribe una persona): ese dato no se toca.
  select (x->>'party')::uuid into p_ult from jsonb_array_elements(a.plan) with ordinality t(x, o)
   where o > 50 and exists (select 1 from jsonb_array_elements(x->'datos') d where d->>'campo' = 'telefono') order by o desc limit 1;
  update public.customer_fiscal set phone = '+34699999999' where party_id = p_ult;
  insert into _r23h2 values ('ult', p_ult::text);
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  r := public.conta_clientes_datos_aplicar_seguir(v_e);
  perform set_config('request.jwt.claims', '', true);
  if r->>'estado' <> 'aplicando' or (r->>'hechas')::int <> 50 then raise exception 'PRUEBA R23h2 · 2: seguir dice %', r; end if;
  loop
    t0 := clock_timestamp(); t := public.conta_clientes_datos_aplicar_trabajar(v_id); v_ms := round(extract(epoch from clock_timestamp() - t0) * 1000);
    exit when t = 'Nada pedido.';
    v_max := greatest(v_max, v_ms); v_total := v_total + v_ms; v_tandas := v_tandas + 1;
    if v_tandas > 20 then raise exception 'PRUEBA R23h2 · 2: no acaba (%).', t; end if;
  end loop;
  if v_tandas <> ceil((select v::int from _r23h2 where k = 'fichas') / 50.0) then raise exception 'PRUEBA R23h2 · 2: han sido % tandas para % fichas.', v_tandas, (select v from _r23h2 where k = 'fichas'); end if;
  if v_max > 4000 then raise exception 'PRUEBA R23h2 · 2: una tanda tarda % ms.', v_max; end if;
  insert into _r23h2 values ('ms_tanda_max', v_max::text), ('ms_tandas', v_total::text), ('tandas', v_tandas::text);
  raise notice 'R23h2 · 2: % tandas de 50 fichas (la más lenta, % ms); parada y retomada donde iba. OK', v_tandas, v_max;
end $$;

-- 3 · Al acabar (lo que ve la pantalla, como el administrador) ---------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_e uuid := (select v::uuid from _r23h2 where k = 'e'); v_id uuid := (select v::uuid from _r23h2 where k = 'id'); n int := (select v::int from _r23h2 where k = 'n');
  v_k int := (select v::int from _r23h2 where k = 'fichas'); r jsonb; f jsonb; v_quedan int;
begin
  r := public.conta_clientes_datos_aplicar_avance(v_e);
  -- v_k: las fichas del pedido (las 473 inventadas y las que ya tuviera por arreglar la cuenta de prueba de staging).
  if r->>'estado' <> 'hecho' or (r->>'hechas')::int <> v_k or (r->>'fichasEscritas')::int <> v_k or (r->>'escritos')::int <> n - 1 or v_k < 473 then
    raise exception 'PRUEBA R23h2 · 3: al acabar dice % (esperaba % datos en % fichas).', r - 'fallos', n - 1, v_k;
  end if;
  if r->>'texto' <> format('Aplicados %s datos en %s fichas. 1 no se ha podido escribir: sale abajo, con el porqué.', (n - 1)::text, v_k::text) then
    raise exception 'PRUEBA R23h2 · 3: la frase es «%».', r->>'texto';
  end if;
  f := r->'fallos'->0;
  if jsonb_array_length(r->'fallos') <> 1 or f->>'campo' <> 'telefono' or f->>'porque' !~ '^Alguien lo ha cambiado mientras se aplicaba \(ahora dice «\+34699999999»\)' or f ? 'tecnico' then
    raise exception 'PRUEBA R23h2 · 3: lo que no se pudo sale %', r->'fallos';
  end if;
  if (select phone from public.customer_fiscal where party_id = (select v::uuid from _r23h2 where k = 'ult')) <> '+34699999999' then raise exception 'PRUEBA R23h2 · 3: se pisa lo cambiado mientras.'; end if;
  if (select count(*) from public.conta_cliente_dato_cambio where lote = v_id and como = 'solo' and hecho_por = 'c01a0000-0000-4000-8000-0000000000a1') <> n - 1 then
    raise exception 'PRUEBA R23h2 · 3: no está apuntado cada dato con quién y su lote.';
  end if;
  select count(*) into v_quedan from jsonb_array_elements((public.conta_clientes_datos(v_e))->'clientes') c, jsonb_array_elements(c->'datos') d
   where (c->>'partyId') in (select v from _r23h2 where k ~ '^p\d+$') and d->>'estado' = 'solo';
  if v_quedan <> 1 then raise exception 'PRUEBA R23h2 · 3: después de aplicar quedan % que se arreglan solos (esperaba 1: el teléfono cambiado).', v_quedan; end if;
  raise notice 'R23h2 · 3: «%» — con lo que no se pudo, su porqué, y cada dato apuntado. OK', r->>'texto';

  -- 4 · La de antes ya no escribe: pide.
  v_quedan := (public.conta_clientes_datos(v_e)->'resumen'->>'datosSolos')::int;
  r := public.conta_clientes_datos_aplicar(v_e, v_quedan);
  if r->>'estado' <> 'en_cola' or (r->>'datos')::int <> v_quedan or r->>'id' = v_id::text then raise exception 'PRUEBA R23h2 · 4: conta_clientes_datos_aplicar dice %', r; end if;
  if exists (select 1 from public.conta_cliente_dato_cambio where lote = (r->>'id')::uuid) then raise exception 'PRUEBA R23h2 · 4: conta_clientes_datos_aplicar escribe.'; end if;
  raise notice 'R23h2 · 4: conta_clientes_datos_aplicar ya no escribe en la llamada: lo pide. OK';
end $$;
reset role;

-- 5 · «Guardar en la ficha» de un cliente --------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_e uuid := (select v::uuid from _r23h2 where k = 'e'); t0 timestamptz; v_ms int; r jsonb;
begin
  t0 := clock_timestamp();
  r := public.conta_cliente_dato_guardar(v_e, (select v::uuid from _r23h2 where k = 'p7'), 'telefono', '600000007', 'Bitrix24');
  v_ms := round(extract(epoch from clock_timestamp() - t0) * 1000);
  if r->>'frase' !~ '^Guardado en la ficha' then raise exception 'PRUEBA R23h2 · 5: guardar dice %', r; end if;
  if v_ms >= 1000 then raise exception 'PRUEBA R23h2 · 5: «Guardar en la ficha» tarda % ms.', v_ms; end if;
  insert into _r23h2 values ('ms_guardar', v_ms::text);
  raise notice 'R23h2 · 5: «Guardar en la ficha» de un cliente, % ms. OK', v_ms;
end $$;
reset role;

do $$ begin
  raise notice 'R23h2 · TIEMPOS con % fichas y % datos: leer la pantalla % ms · pedir % ms · % tandas, la más lenta % ms, en total % ms (con el cron cada 5 s, unos % s) · guardar un dato % ms',
    (select v from _r23h2 where k = 'fichas'), (select v from _r23h2 where k = 'n'), (select v from _r23h2 where k = 'ms_leer'), (select v from _r23h2 where k = 'ms_pedir'), (select v from _r23h2 where k = 'tandas'),
    (select v from _r23h2 where k = 'ms_tanda_max'), (select v from _r23h2 where k = 'ms_tandas'), (select v::int * 5 from _r23h2 where k = 'tandas'), (select v from _r23h2 where k = 'ms_guardar');
end $$;

-- 6 · La vuelta atrás, con datos.
\i supabase/vuelta-atras/20261130T1700_r23h2_aplicar_en_segundo_plano.down.sql
do $$ begin
  if to_regclass('public.conta_cliente_datos_aplicacion') is not null or to_regprocedure('public.conta_clientes_datos_aplicar_pedir(uuid,integer,text)') is not null
     or to_regprocedure('public._conta_cliente_dato_en_ficha(uuid,uuid,text)') is not null then
    raise exception 'PRUEBA R23h2 · 6: la vuelta atrás deja la tabla o las funciones nuevas.';
  end if;
  if (select prosrc from pg_proc where oid = to_regprocedure('public.conta_clientes_datos_aplicar(uuid,integer)')) !~ '_conta_cliente_dato_escribir' then
    raise exception 'PRUEBA R23h2 · 6: la vuelta atrás no deja conta_clientes_datos_aplicar como la del R23h.';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-clientes-datos-aplicar') then raise exception 'PRUEBA R23h2 · 6: la vuelta atrás deja el cron.'; end if;
  end if;
  if (select fiscal_city from public.customer_fiscal where party_id = (select v::uuid from _r23h2 where k = 'p1')) <> 'Madrid' then
    raise exception 'PRUEBA R23h2 · 6: la vuelta atrás quita lo escrito en la ficha.';
  end if;
  raise notice 'R23h2 · 6: la vuelta atrás deja conta_clientes_datos_aplicar como la del R23h y quita lo nuevo; lo escrito en las fichas se queda. OK';
end $$;

rollback;
