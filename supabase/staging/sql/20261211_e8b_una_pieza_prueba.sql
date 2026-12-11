-- supabase/staging/sql/20261211_e8b_una_pieza_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T1700 (E8b), que el ensayo pone delante en la misma sesión, con la 1530 antes. Todo
-- en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.conta_venta_emitir,
-- public.conta_venta_modificar_emitida y public.conta_venta_se_puede_modificar; y lo nuevo: _conta_venta_apuntes,
-- _conta_venta_apuntes_iguales y _conta_venta_e8_cuotas.
--
-- En la gestoría de la cuenta del núcleo (semilla K02), como su usuario; todo inventado (T11). Por sus CAMINOS:
--   1. EMITIR, ANTES Y DESPUÉS, EXACTAMENTE LO MISMO: siete facturas de formas distintas (dos tipos de IVA y dos cuentas,
--      exenta, con retención, con suplidos, con local, una rectificativa de importes y una que anula) se emiten con la
--      emitir NUEVA; sus apuntes se guardan. Al final (paso 4), con la vuelta atrás (la emitir de ANTES, byte a byte la de
--      producción), se emiten otra vez las mismas y sus apuntes tienen que ser idénticos: cuenta, debe, haber, concepto,
--      IVA, base y local, en el mismo orden. Y cada una da «iguales» en _conta_venta_apuntes_iguales (lo que mira la guarda
--      de la 1700 sobre las facturas de verdad).
--   2. CAMBIAR EL CLIENTE con sus cuotas, su recibo y su pagador de GoCardless (Julio, 11/12): «¿se puede?» enseña las
--      cuotas vivas; al guardar con la casilla, las cuotas (líneas y tarifa), lo importado, el mandato y el pagador pasan al
--      nuevo; el recibo de la factura, también; las que ya acabaron, no.
--   3. «TE DEBEN» SIGUE CUADRANDO: lo que suma el motor de impagados (conta_impagados, de donde salen la pantalla y el PDF
--      del E9d) es lo mismo antes y después, y ya no queda nada del recibo en el cliente de antes.
--   4. La vuelta atrás (y el paso 1, con la emitir de antes).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E8b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_venta_apuntes(uuid,text,text,jsonb,text)') is null then raise exception 'PRUEBA E8b · 0: falta la 1700 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA E8b · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '180s';
create temp table _e8b (clave text primary key, valor text) on commit drop;
create temp table _e8b_formas (n int primary key, datos jsonb, lineas jsonb, suplido numeric, rect text) on commit drop;
create temp table _e8b_apuntes (vez int, n int, apuntes text, primary key (vez, n)) on commit drop;
grant all on _e8b, _e8b_formas, _e8b_apuntes to authenticated;

-- 0 · Lo que hace falta, inventado (como postgres) -------------------------------------------------------------------------
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid(); v_705 uuid; v_704 uuid; v_iva21 uuid; v_iva10 uuid; v_exento uuid; v_ret uuid;
  v_sup uuid; v_local uuid; v_srv uuid := gen_random_uuid();
begin
  insert into public.party (id, account_id, name, tax_id) values (v_p1, a, 'Persona Inventada E8b', '00000001R'), (v_p2, a, 'SOCIEDAD INVENTADA E8b S.L.', '00000002W');
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, country_code) values
    (v_p1, a, 'Persona Inventada E8b', 'Calle Inventada 1', '28003', 'Madrid', 'Madrid', 'ES'),
    (v_p2, a, 'SOCIEDAD INVENTADA E8b S.L.', 'Calle Inventada 61', '28006', 'Madrid', 'Madrid', 'ES');
  if not exists (select 1 from public.company_account where company_id = emp and coalesce(template_code, code) like '473%') then
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    select a, emp, c.plan, '47300001', '473', 'Retenciones de prueba E8b', 'own', 'manual' from public.company_account c where c.company_id = emp and c.code = '57200001';
  end if;
  select id into v_705 from public.company_account where company_id = emp and code like '70%' and status = 'activa' order by code limit 1;
  select id into v_704 from public.company_account where company_id = emp and code like '70%' and status = 'activa' and id <> v_705 order by code limit 1;
  select id into v_iva21 from public.tax_rate where code = 'iva_general' and rate = 21 and company_id is null order by valid_from desc limit 1;
  select id into v_iva10 from public.tax_rate where code = 'iva_reducido' and rate = 10 and company_id is null order by valid_from desc limit 1;
  select id into v_exento from public.tax_rate where treatment = 'exempt' and company_id is null order by valid_from desc limit 1;
  select id into v_ret from public.withholding_rate where rate = 15 and company_id is null order by id limit 1;
  select id into v_sup from public.company_account where company_id = emp and code like '55%' order by code limit 1;
  select id into v_local from public.locations where account_id = a order by id limit 1;
  if v_705 is null or v_704 is null or v_iva21 is null or v_iva10 is null or v_exento is null or v_ret is null or v_sup is null then
    raise exception 'PRUEBA E8b · 0: a esta base le falta algo (dos 70x, IVA 21 y 10, exento, retención del 15, una 55x).';
  end if;
  insert into _e8b values ('p1', v_p1), ('p2', v_p2), ('sup', v_sup);
  insert into _e8b_formas values
    (1, jsonb_build_object('cliente_id', v_p1, 'fecha', '2026-12-01'),
        jsonb_build_array(jsonb_build_object('concepto', 'Cuota mensual', 'precio', 180, 'tipo_id', v_iva21, 'cuenta_id', v_705),
                          jsonb_build_object('concepto', 'Libro', 'cantidad', 2, 'precio', 12.35, 'descuento', 10, 'tipo_id', v_iva10, 'cuenta_id', v_704)), null, null),
    (2, jsonb_build_object('cliente_id', v_p1, 'fecha', '2026-12-01', 'tipo_venta', jsonb_build_object('exenta', 'E1')),
        jsonb_build_array(jsonb_build_object('concepto', 'Formación', 'precio', 300, 'tipo_id', v_exento, 'cuenta_id', v_705),
                          jsonb_build_object('concepto', 'Material', 'precio', 40, 'tipo_id', v_iva21, 'cuenta_id', v_705)), null, null),
    (3, jsonb_build_object('cliente_id', v_p1, 'fecha', '2026-12-01', 'retencion_id', v_ret),
        jsonb_build_array(jsonb_build_object('concepto', 'Asesoría', 'precio', 500, 'tipo_id', v_iva21, 'cuenta_id', v_705)), null, null),
    (4, jsonb_build_object('cliente_id', v_p1, 'fecha', '2026-12-01'),
        jsonb_build_array(jsonb_build_object('concepto', 'Gestión', 'precio', 90, 'tipo_id', v_iva21, 'cuenta_id', v_705)), 24.75, null),
    (5, jsonb_build_object('cliente_id', v_p1, 'fecha', '2026-12-01', 'local_id', v_local),
        jsonb_build_array(jsonb_build_object('concepto', 'Con local', 'precio', 60, 'tipo_id', v_iva21, 'cuenta_id', v_704)), null, null),
    (6, jsonb_build_object('cliente_id', v_p1, 'fecha', '2026-12-01'),
        jsonb_build_array(jsonb_build_object('concepto', 'Para corregir', 'precio', 100, 'tipo_id', v_iva21, 'cuenta_id', v_705)), null, 'importes'),
    (7, jsonb_build_object('cliente_id', v_p1, 'fecha', '2026-12-01'),
        jsonb_build_array(jsonb_build_object('concepto', 'Para anular', 'precio', 70, 'tipo_id', v_iva21, 'cuenta_id', v_705)), null, 'anular');
  -- Lo que se le cobra cada mes a la persona: dos líneas vivas, una acabada en octubre y una tarifa propia.
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_srv, a, emp, 'e8b-gestoria', 'Gestoría de prueba E8b', 'fijo_mes');
  insert into public.conta_linea (id, account_id, company_id, party_id, servicio_id, tipo, detalle, origen, importe_propio, periodo, desde, hasta) values
    ('e8b00000-0000-4000-8000-0000000000a1', a, emp, v_p1, v_srv, 'cuota', 'Gestoría mensual', 'manual', 180, 'mes', '2026-01-01', null),
    ('e8b00000-0000-4000-8000-0000000000a2', a, emp, v_p1, v_srv, 'cuota', 'Laboral', 'manual', 20, 'mes', '2026-06-01', null),
    ('e8b00000-0000-4000-8000-0000000000a3', a, emp, v_p1, v_srv, 'cuota', 'Acabada', 'manual', 5, 'mes', '2026-01-01', '2026-10-01');
  insert into public.conta_tarifa (id, account_id, company_id, servicio_id, party_id, importe, periodo, desde, motivo, origen) values
    ('e8b00000-0000-4000-8000-0000000000b1', a, emp, v_srv, v_p1, 175, 'mes', '2026-01-01', 'Precio pactado', 'manual');
end $$;

-- GoCardless (lo leído, inventado: sin disparadores, no sale a ninguna parte).
set local session_replication_role = replica;
insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id, casado_por, mandatos_vivos)
select 'c0e20000-0000-4000-8000-0000000000e3', 'CUE8B0000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'Persona Inventada E8b', valor::uuid, 'correo', 1 from _e8b where clave = 'p1';
insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values
  ('c0e20000-0000-4000-8000-0000000000e3', 'MDE8B0000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'CUE8B0000000001', 'active');
insert into public.conta_mandato (account_id, company_id, party_id, ref, origen, gc_mandato_id)
select 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', valor::uuid, 'E8B-PRUEBA-1', 'gocardless', 'MDE8B0000000001' from _e8b where clave = 'p1';
insert into public.conta_gc_importacion (company_id, suscripcion_gc_id, account_id, gc_cliente_id, party_id, resultado)
select 'c0e20000-0000-4000-8000-0000000000e3', 'SBE8B0000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'CUE8B0000000001', valor::uuid, 'linea' from _e8b where clave = 'p1';
set local session_replication_role = origin;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Emitir las siete con la emitir NUEVA --------------------------------------------------------------------------------
create or replace function pg_temp.e8b_emitir(p_vez int) returns void language plpgsql as $f$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r record; v_id uuid; v_rect uuid; v_e uuid;
begin
  for r in select * from _e8b_formas order by n loop
    v_id := (public.conta_venta_guardar(emp, null, r.datos, r.lineas, 'Prueba E8b')->>'id')::uuid;
    if r.suplido is not null then
      reset role;
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values ('c0e20000-0000-4000-8000-0000000000e0', emp, v_id, 1, 'Tasas de prueba', r.suplido, (select valor::uuid from _e8b where clave = 'sup'));
      set role authenticated;
    end if;
    perform public.conta_venta_emitir(v_id, 'Prueba E8b');
    if r.rect is not null then
      v_rect := (public.conta_venta_corregir(v_id, r.rect, 'Prueba E8b', 'Prueba E8b')->>'id')::uuid;
      if r.rect = 'importes' then
        perform public.conta_venta_guardar(emp, v_rect, r.datos || jsonb_build_object('motivo', 'Prueba E8b'),
          jsonb_build_array((r.lineas->0) || jsonb_build_object('precio', 80)), 'Prueba E8b');
      end if;
      perform public.conta_venta_emitir(v_rect, 'Prueba E8b');
      v_id := v_rect;
    end if;
    select entry_id into v_e from public.customer_invoice where id = v_id;
    insert into _e8b_apuntes values (p_vez, r.n, (
      select string_agg(concat_ws('|', a.code, round(l.debit, 2), round(l.credit, 2), replace(l.concept, f.number_text, 'N'), l.tax_rate_id, round(l.tax_base, 2), l.location_id, l.is_common), ' ; ' order by l.position)
        from public.journal_line l join public.company_account a on a.id = l.company_account_id join public.customer_invoice f on f.id = v_id
       where l.entry_id = v_e));
    if p_vez = 1 then
      insert into _e8b values ('forma' || r.n, v_id::text);
    end if;
  end loop;
end $f$;
select pg_temp.e8b_emitir(1);
reset role;
do $$
declare r record; v jsonb; v_n int := 0;
begin
  for r in select valor::uuid id, clave from _e8b where clave like 'forma%' order by clave loop
    v := public._conta_venta_apuntes_iguales(r.id);
    if not coalesce((v->>'compara')::boolean, false) or not (v->>'iguales')::boolean then
      raise exception 'PRUEBA E8b · 1: la % no da con la pieza sus apuntes guardados: %', r.clave, v;
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n <> 7 or exists (select 1 from _e8b_apuntes where vez = 1 and apuntes is null) then raise exception 'PRUEBA E8b · 1: no están las siete con su asiento'; end if;
  raise notice 'PRUEBA E8b · 1: siete emitidas con la emitir nueva, y la pieza da exactamente sus apuntes en las siete.';
end $$;

-- 2 · Cambiar el cliente con sus cuotas, su recibo y su pagador -----------------------------------------------------------
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_f uuid := (select valor::uuid from _e8b where clave = 'forma1'); v_p1 uuid := (select valor::uuid from _e8b where clave = 'p1');
begin
  -- Su recibo de diciembre (el que la facturó) y el cobro de GoCardless que la paga.
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent, estado, invoice_id)
  values (a, emp, v_p1, '2026-12', 'recibo:' || emp || ':' || v_p1 || ':2026-12', 22000, 'facturado', v_f);
  set local session_replication_role = replica;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe) values (emp, 'PME8B0000000001', a, 'MDE8B0000000001', 'paid_out', '2026-12-03', 242.36);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (emp, a, 'PME8B0000000001', v_f);
  set local session_replication_role = origin;
  insert into _e8b values ('impagados_antes', (select coalesce(sum((x #>> '{}')::numeric), 0)::text from jsonb_path_query(public.conta_impagados(emp, '2026-12-11'), '$.**.cent') x));
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare v_f uuid := (select valor::uuid from _e8b where clave = 'forma1'); v_se jsonb; v_r jsonb;
begin
  v_se := public.conta_venta_se_puede_modificar(v_f);
  if not (v_se->>'puede')::boolean then raise exception 'PRUEBA E8b · 2: tendría que poderse: %', v_se->>'porque'; end if;
  if jsonb_array_length(v_se->'cuotas') <> 3 or (v_se->'cuotas') @> '[{"detalle": "Acabada"}]' or v_se->'recibo'->>'estado' <> 'facturado'
     or jsonb_array_length(v_se->'pagador') <> 1 then
    raise exception 'PRUEBA E8b · 2: «¿se puede?» no enseña las tres cuotas vivas, el recibo y el pagador: % · % · %', v_se->'cuotas', v_se->'recibo', v_se->'pagador';
  end if;
  v_r := public.conta_venta_modificar_emitida(v_f, jsonb_build_object('cliente_id', (select valor from _e8b where clave = 'p2')), null, null, true, 'Prueba E8b');
  if jsonb_array_length(v_r->'cuotas') <> 3 or jsonb_array_length(v_r->'pagador') <> 1 or v_r->>'recibo' is null then
    raise exception 'PRUEBA E8b · 2: no dice que pasan las cuotas, el pagador y el recibo: %', v_r;
  end if;
  raise notice 'PRUEBA E8b · 2: %', v_r->>'texto';
end $$;
reset role;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_p1 uuid := (select valor::uuid from _e8b where clave = 'p1');
  v_p2 uuid := (select valor::uuid from _e8b where clave = 'p2'); v_antes numeric := (select valor::numeric from _e8b where clave = 'impagados_antes'); v_ahora numeric;
begin
  if (select count(*) from public.conta_linea where id in ('e8b00000-0000-4000-8000-0000000000a1', 'e8b00000-0000-4000-8000-0000000000a2') and party_id = v_p2) <> 2
     or (select party_id from public.conta_linea where id = 'e8b00000-0000-4000-8000-0000000000a3') <> v_p1
     or (select party_id from public.conta_tarifa where id = 'e8b00000-0000-4000-8000-0000000000b1') <> v_p2 then
    raise exception 'PRUEBA E8b · 2: las cuotas vivas no han pasado al cliente nuevo (o ha pasado la acabada)';
  end if;
  if (select party_id from public.conta_recibo where invoice_id = (select valor::uuid from _e8b where clave = 'forma1')) <> v_p2 then raise exception 'PRUEBA E8b · 2: el recibo no ha pasado'; end if;
  if (select party_id from public.conta_gc_cliente where company_id = emp and gc_id = 'CUE8B0000000001') <> v_p2
     or (select party_id from public.conta_gc_enlace where company_id = emp and gc_cliente_id = 'CUE8B0000000001') <> v_p2
     or (select party_id from public.conta_mandato where company_id = emp and gc_mandato_id = 'MDE8B0000000001') <> v_p2
     or (select party_id from public.conta_gc_importacion where company_id = emp and suscripcion_gc_id = 'SBE8B0000000001') <> v_p2 then
    raise exception 'PRUEBA E8b · 2: el pagador de GoCardless, su mandato o lo importado no han pasado al cliente nuevo';
  end if;
  -- 3 · «Te deben»: lo que suma el motor es lo mismo; del recibo, nada en el cliente de antes.
  select coalesce(sum((x #>> '{}')::numeric), 0) into v_ahora from jsonb_path_query(public.conta_impagados(emp, '2026-12-11'), '$.**.cent') x;
  if v_ahora <> v_antes then raise exception 'PRUEBA E8b · 3: «Te deben» suma % y antes %', v_ahora, v_antes; end if;
  if exists (select 1 from public.conta_recibo where company_id = emp and party_id = v_p1) then raise exception 'PRUEBA E8b · 3: queda un recibo en el cliente de antes'; end if;
  if public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA E8b · 2: la cadena de huellas no cuadra'; end if;
  raise notice 'PRUEBA E8b · 2 y 3: cuotas vivas, recibo, pagador, mandato e importación al cliente nuevo; «Te deben» suma lo mismo (% céntimos).', v_ahora;
end $$;

-- 4 · La vuelta atrás: la emitir de antes, byte a byte, y las mismas siete dan los MISMOS apuntes ----------------------------
\i supabase/vuelta-atras/20261211T1700_e8b_una_pieza_y_cuotas.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure)) <> '66bf22b07e01b27199850695458ffe3d' then
    raise exception 'PRUEBA E8b · 4: la vuelta atrás no deja la emitir de antes byte a byte';
  end if;
  -- Lo nuevo de la 1700, fuera; lo de la 1530, restaurado de su respaldo (la «Modificar» de la 1530 usa su propia pieza).
  if to_regprocedure('public._conta_venta_apuntes(uuid,text,text,jsonb,text)') is not null or to_regprocedure('public._conta_venta_e8_cuotas(uuid,uuid,date)') is not null
     or to_regprocedure('public._conta_venta_apuntes_iguales(uuid)') is not null then
    raise exception 'PRUEBA E8b · 4: la vuelta atrás no quita lo nuevo de la 1700';
  end if;
  if to_regprocedure('public._conta_venta_e8_apuntes(uuid,text,text)') is null or to_regprocedure('public.conta_venta_se_puede_modificar(uuid)') is null
     or position('_conta_venta_e8_apuntes' in pg_get_functiondef('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure)) = 0
     or exists (select 1 from public.funcion_respaldo where migracion = '20261211T1700_e8b_una_pieza_y_cuotas') then
    raise exception 'PRUEBA E8b · 4: la vuelta atrás no deja las de la 1530 como estaban (o deja respaldos)';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.e8b_emitir(2);
reset role;
do $$
declare r record;
begin
  for r in select a.n, a.apuntes nuevo, b.apuntes antes from _e8b_apuntes a join _e8b_apuntes b on b.n = a.n and b.vez = 2 where a.vez = 1 order by a.n loop
    if r.nuevo is distinct from r.antes then
      raise exception 'PRUEBA E8b · 4: la forma % no da los mismos apuntes con la emitir nueva y con la de antes: nueva «%», antes «%»', r.n, r.nuevo, r.antes;
    end if;
  end loop;
  if (select count(*) from _e8b_apuntes where vez = 2) <> 7 then raise exception 'PRUEBA E8b · 4: no se han emitido las siete con la de antes'; end if;
  raise notice 'PRUEBA E8b · 4: las siete formas dan exactamente los mismos apuntes con la emitir nueva y con la de antes; la vuelta atrás la deja byte a byte.';
end $$;
-- Y detrás, la de la 1530: nada del E8.
\i supabase/vuelta-atras/20261211T1530_e8_modificar_emitida.down.sql
do $$ begin
  if to_regprocedure('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)') is not null or to_regprocedure('public._conta_venta_e8_apuntes(uuid,text,text)') is not null then
    raise exception 'PRUEBA E8b · 4: la vuelta atrás entera deja algo del E8';
  end if;
  raise notice 'PRUEBA E8b · 4b: la vuelta atrás entera (1700 y 1530) no deja nada del E8.';
end $$;

rollback;
