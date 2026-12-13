-- supabase/staging/sql/20261213_f3b2_deshacer_numero_y_concepto_prueba.sql
--
-- SOLO STAGING. Prueba del F3b-2 (20261213T0745_f3b2_deshacer_numero_y_concepto). Todo en una transacción con ROLLBACK: staging no
-- cambia. En la gestoría del núcleo (semilla K02), como su usuario donde la función lo pide y sin usuario donde la usa el workflow.
-- Fichas, NIF (todo ceros, con su letra), clientes de Cegid, subcuentas, cobros y la factura INVENTADOS (T11), dentro de la
-- transacción. Nombra lo que cambia: public.conta_clientes_numerar_deshacer y public._conta_clientes_lote_quitar.
-- Por sus caminos:
--   1. El caso que fallaba (conta_clientes_numerar_deshacer, cambia): una ficha que en Cegid es el 9921 y ya tenía su 430 abierta
--      AYER (antes de numerar) recibe su número al numerar; deshacer se lo QUITA (antes se quedaba con él). Una ficha nueva que
--      abre su subcuenta DESPUÉS de numerarse se queda con número y fila sin deshacer. La nueva sin usar pierde el número.
--   2. La misma regla en la vuelta atrás de la tanda (_conta_clientes_lote_quitar, cambia): lo mismo, sin usuario.
--   3. «Deshacer» el concepto de un cobro de GoCardless de diciembre (conta_gc_concepto_deshacer, nueva): fuera la elección y su
--      línea sin emitir, y el motivo; noviembre, no; con la línea ya en una factura (inventada, en borrador), se niega diciendo cuál.
--   4. El .down.sql entero: las dos vuelven a su respaldo y las nuevas se van.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA F3b-2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cliente_numero_usado(uuid,uuid,integer,timestamptz)') is null or to_regprocedure('public.conta_gc_concepto_deshacer(uuid,text,text,text)') is null then
    raise exception 'PRUEBA F3b-2 · 0: falta la 0745 delante.';
  end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA F3b-2 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';

-- Las fichas inventadas: A1 = el 9921 de Cegid con su 43009921 abierta ayer; A2 y A3 nuevas (A2 abrirá su subcuenta después).
insert into public.party (id, account_id, name, tax_id)
select x.id::uuid, c.account_id, x.n, x.nif from public.company c, (values
  ('00000000-0000-4000-8000-000000f3b2a1', 'F3b2 Prueba Uno', '00000021P'),
  ('00000000-0000-4000-8000-000000f3b2a2', 'F3b2 Prueba Dos', '00000022D'),
  ('00000000-0000-4000-8000-000000f3b2a3', 'F3b2 Prueba Tres', '00000023X')) x(id, n, nif)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.customer_fiscal (party_id, account_id, fiscal_street, fiscal_postal_code, fiscal_city)
select p.id, p.account_id, 'Calle Inventada 1', '28000', 'Madrid' from public.party p where p.id = '00000000-0000-4000-8000-000000f3b2a3';
insert into public.conta_cobro_cliente (company_id, party_id, account_id)
select 'c0e20000-0000-4000-8000-0000000000e3', p.id, p.account_id from public.party p where p.id::text like '00000000-0000-4000-8000-000000f3b2a%';
insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, leido_at)
select c.id, c.account_id, 9921, 'F3B2 PRUEBA UNO', '00000021P', now() from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
with s as (
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select c.account_id, c.id, 'pymes', '43009921', '4300', 'F3b2 Prueba Uno (cliente)', 'own', 'manual' from public.company c
   where c.id = 'c0e20000-0000-4000-8000-0000000000e3' returning id, account_id, company_id)
insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source, created_at)
select s.account_id, s.company_id, s.id, 'customer', '00000000-0000-4000-8000-000000f3b2a1', 'principal', 'manual', now() - interval '1 day' from s;
-- Un cobro de GoCardless de diciembre (suelto) y otro de noviembre, para el concepto.
insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda)
select c.id, x.gc, c.account_id, 'confirmed', x.f, 121.00, 'EUR' from public.company c, (values ('PMF3B20001', date '2026-12-03'), ('PMF3B20002', date '2026-11-05')) x(gc, f)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
create temp table _f3b2 (k text primary key, v text) on commit drop;
grant all on _f3b2 to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; a uuid := (select account_id from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3');
  r jsonb; v_lote uuid; c1 int; c2 int; c3 int;
begin
  -- 1 · Numerar (las tres) y deshacer desde la pantalla.
  r := public.conta_clientes_numerar(e);
  v_lote := (r->>'lote')::uuid;
  select codigo_cliente into c1 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a1';
  select codigo_cliente into c2 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a2';
  select codigo_cliente into c3 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a3';
  if c1 is distinct from 9921 or c2 is null or c3 is null then raise exception 'PRUEBA F3b-2 · 1: números mal dados: uno %, dos %, tres % (%)', c1, c2, c3, r; end if;
  insert into _f3b2 values ('c3', c3::text);
  raise notice 'PRUEBA F3b-2 · 1: %', r->>'frase';
end $$;
reset role;
-- La Dos abre su subcuenta DESPUÉS de numerarse: la usa (como el servidor: la subcuenta la escribe la contabilidad, no el usuario).
with s as (
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select c.account_id, c.id, 'pymes', '430' || lpad(x.codigo_cliente::text, 5, '0'), '4300', 'F3b2 Prueba Dos (cliente)', 'own', 'manual'
    from public.company c join public.conta_cobro_cliente x on x.company_id = c.id and x.party_id = '00000000-0000-4000-8000-000000f3b2a2'
   where c.id = 'c0e20000-0000-4000-8000-0000000000e3' returning id, account_id, company_id)
insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
select s.account_id, s.company_id, s.id, 'customer', '00000000-0000-4000-8000-000000f3b2a2', 'principal', 'manual' from s;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v_lote uuid;
begin
  select lote into v_lote from public.conta_cliente_numeracion where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a1' and deshecho_at is null;
  r := public.conta_clientes_numerar_deshacer(e, v_lote);
  -- La Uno tenía su 430 desde AYER (antes de numerar): no es usarlo. Pierde el número (el fallo del #1145: se lo quedaba).
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a1') is not null then
    raise exception 'PRUEBA F3b-2 · 1: la ficha con su 430 de antes de numerar se quedó con el número (el fallo del #1145): %', r;
  end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a3') is not null then
    raise exception 'PRUEBA F3b-2 · 1: la nueva sin usar se quedó con el número: %', r;
  end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a2') is null
     or exists (select 1 from public.conta_cliente_numeracion where lote = v_lote and party_id = '00000000-0000-4000-8000-000000f3b2a2' and deshecho_at is not null) then
    raise exception 'PRUEBA F3b-2 · 1: quitó el número a la que abrió su subcuenta después de numerarse: %', r;
  end if;
  if (r->>'usados')::int <> 1 or (r->>'deshechos')::int < 2 then raise exception 'PRUEBA F3b-2 · 1: el resumen no cuadra: %', r; end if;
  raise notice 'PRUEBA F3b-2 · 1 (deshacer): %', r->>'frase';
end $$;
reset role;

-- 2 · La vuelta atrás de la tanda (sin usuario), con la regla en su sitio: otro lote, la Uno y la Tres otra vez.
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; l uuid := '00000000-0000-4000-8000-0000000f3b2e'; r jsonb;
begin
  r := public._conta_clientes_numerar_lote(e, l, 'Prueba F3b-2');
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b2a1') is distinct from 9921 then
    raise exception 'PRUEBA F3b-2 · 2: la Uno no volvió a su 9921: %', r;
  end if;
  r := public._conta_clientes_lote_quitar(e, l, 'Prueba F3b-2');
  if exists (select 1 from public.conta_cobro_cliente where company_id = e and party_id in ('00000000-0000-4000-8000-000000f3b2a1', '00000000-0000-4000-8000-000000f3b2a3') and codigo_cliente is not null)
     or exists (select 1 from public.conta_cliente_numeracion where lote = l) then
    raise exception 'PRUEBA F3b-2 · 2: la vuelta atrás no dejó las fichas como estaban: %', r;
  end if;
  raise notice 'PRUEBA F3b-2 · 2 (vuelta atrás): %', r;
end $$;

-- 3 · El concepto elegido de un cobro de GoCardless: la Tres vuelve a tener número para que su línea entre.
update public.conta_cobro_cliente set codigo_cliente = (select v::int from _f3b2 where k = 'c3')
 where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and party_id = '00000000-0000-4000-8000-000000f3b2a3';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; m text; c3 int := (select v::int from _f3b2 where k = 'c3');
begin
  perform public.conta_cegid_elegir_concepto(e, 'cobro', 'PMF3B20001', '0039', 'Trámite inventado');
  r := public.conta_f3_apuntar(e, '2026-12', jsonb_build_array(jsonb_build_object('clave', 'PMF3B20001', 'tipo', 'gc', 'party_id', '00000000-0000-4000-8000-000000f3b2a3', 'cliente', c3, 'entra', true,
    'lineas', jsonb_build_array(jsonb_build_object('clave', 'PMF3B20001', 'concepto', '0039', 'serie', '1', 'texto', 'Trámite inventado', 'baseCent', 10000, 'totalCent', 12100, 'retencionCent', 0)))));
  if not exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = 'PMF3B20001' and estado = 'mandada') then raise exception 'PRUEBA F3b-2 · 3: la línea no entró: %', r; end if;
  r := public.conta_gc_concepto_deshacer(e, 'cobro', 'PMF3B20001', '2026-12');
  if exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = 'PMF3B20001' and estado = 'mandada')
     or exists (select 1 from public.conta_cegid_concepto_elegido where company_id = e and que = 'cobro' and gc_id = 'PMF3B20001')
     or (select entra from public.conta_cobro_emision where company_id = e and clave = 'PMF3B20001')
     or (select motivo from public.conta_cobro_emision where company_id = e and clave = 'PMF3B20001') not like 'Falta elegir con qué concepto%' then
    raise exception 'PRUEBA F3b-2 · 3: deshacer no quitó la elección, la línea o no dejó el motivo: %', r;
  end if;
  raise notice 'PRUEBA F3b-2 · 3: %', r->>'frase';
  -- Noviembre, no.
  perform public.conta_cegid_elegir_concepto(e, 'cobro', 'PMF3B20002', '0039', null);
  begin perform public.conta_gc_concepto_deshacer(e, 'cobro', 'PMF3B20002', '2026-11'); raise exception 'PRUEBA F3b-2 · 3: deshizo noviembre';
  exception when sqlstate '23514' then get stacked diagnostics m = message_text; raise notice 'PRUEBA F3b-2 · 3 (noviembre): %', m; end;
  -- Otra vez la elección y la línea, para la factura inventada de abajo.
  perform public.conta_cegid_elegir_concepto(e, 'cobro', 'PMF3B20001', '0039', 'Trámite inventado');
  perform public.conta_f3_apuntar(e, '2026-12', jsonb_build_array(jsonb_build_object('clave', 'PMF3B20001', 'tipo', 'gc', 'party_id', '00000000-0000-4000-8000-000000f3b2a3', 'cliente', c3, 'entra', true,
    'lineas', jsonb_build_array(jsonb_build_object('clave', 'PMF3B20001', 'concepto', '0039', 'serie', '1', 'texto', 'Trámite inventado', 'baseCent', 10000, 'totalCent', 12100, 'retencionCent', 0)))));
end $$;
reset role;
insert into public.customer_invoice (id, account_id, company_id, number_text)
select '00000000-0000-4000-8000-0000000f3bf2', c.account_id, c.id, 'F3B2/PRUEBA/1' from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
select c.id, c.account_id, 'PMF3B20001', '00000000-0000-4000-8000-0000000f3bf2' from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m text;
begin
  begin perform public.conta_gc_concepto_deshacer(e, 'cobro', 'PMF3B20001', '2026-12'); raise exception 'PRUEBA F3b-2 · 3: deshizo una ya emitida';
  exception when sqlstate '55000' then get stacked diagnostics m = message_text;
    if m not like 'Este cobro ya está en la factura F3B2/PRUEBA/1%' then raise exception 'PRUEBA F3b-2 · 3: no dice la factura: %', m; end if;
    raise notice 'PRUEBA F3b-2 · 3 (emitida): %', m; end;
  if not exists (select 1 from public.conta_cegid_concepto_elegido where company_id = e and que = 'cobro' and gc_id = 'PMF3B20001') then
    raise exception 'PRUEBA F3b-2 · 3: al negarse, quitó la elección igualmente';
  end if;
end $$;
reset role;

-- 4 · El .down.sql de la 0745, entero.
\i supabase/vuelta-atras/20261213T0745_f3b2_deshacer_numero_y_concepto.down.sql
do $$ begin
  if to_regprocedure('public._conta_cliente_numero_usado(uuid,uuid,integer,timestamptz)') is not null or to_regprocedure('public.conta_gc_concepto_deshacer(uuid,text,text,text)') is not null then
    raise exception 'PRUEBA F3b-2 · 4: la vuelta atrás no quitó las dos funciones nuevas';
  end if;
  if to_regprocedure('public.conta_clientes_numerar_deshacer(uuid,uuid)') is null or to_regprocedure('public._conta_clientes_lote_quitar(uuid,uuid,text)') is null then
    raise exception 'PRUEBA F3b-2 · 4: la vuelta atrás dejó sin una de las que cambian';
  end if;
  if pg_get_functiondef('public.conta_clientes_numerar_deshacer(uuid,uuid)'::regprocedure) like '%_conta_cliente_numero_usado%'
     or pg_get_functiondef('public._conta_clientes_lote_quitar(uuid,uuid,text)'::regprocedure) like '%_conta_cliente_numero_usado%' then
    raise exception 'PRUEBA F3b-2 · 4: las que cambian no volvieron a su respaldo';
  end if;
  raise notice 'PRUEBA F3b-2 · 4: el .down.sql devolvió las dos a su respaldo y quitó las nuevas.';
end $$;
rollback;
