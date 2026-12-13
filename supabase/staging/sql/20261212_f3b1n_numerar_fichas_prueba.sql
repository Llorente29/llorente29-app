-- supabase/staging/sql/20261212_f3b1n_numerar_fichas_prueba.sql
--
-- SOLO STAGING. Prueba del F3b-1n (20261212T2345_f3b1n_numerar_fichas). Todo en una transacción con ROLLBACK: staging no cambia.
-- En la gestoría del núcleo (semilla K02), SIN usuario conectado (como el workflow de producción). Fichas, NIF (todo ceros, con su
-- letra), clientes de Cegid y subcuentas INVENTADOS (T11), dentro de la transacción.
--   0. La 2345, pasada delante, no numera nada en una base sin QBO ni la autónoma (ninguna fila con sus dos lotes).
--   1. Numerar un lote (_conta_clientes_numerar_lote): la que coincide con Cegid, su número; las dos nuevas, el siguiente libre
--      (distintos y por encima del más alto de Cegid); la que no tiene NIF y la «posible el mismo», sin número; el registro, con el lote.
--   2. La comprobación (_conta_clientes_numeros_sanos): pasa; con la subcuenta de un número abierta para otro cliente, PARA.
--   3. La vuelta atrás (_conta_clientes_lote_quitar, lo que llama el .down.sql): quita el número a las que no lo usan y borra sus
--      filas; la que abrió su subcuenta DESPUÉS de numerarse se queda con número y fila; la que ya tenía su subcuenta abierta ANTES
--      (como el 999 de QBO, ensayo 49072270321) pierde el número y la fila, como estaba; no toca un número de otro lote.
--   4. El .down.sql entero: sin QBO ni la autónoma no quita nada, no toca los lotes de otros y quita las tres funciones.
-- sin usuario: la tanda la aplica el workflow de producción, sin nadie conectado, y las tres funciones no tienen permiso para
-- authenticated; la prueba entra como entra el workflow.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA F3b-1n: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_clientes_numerar_lote(uuid,uuid,text)') is null or to_regprocedure('public._conta_clientes_lote_quitar(uuid,uuid,text)') is null
     or to_regprocedure('public._conta_clientes_numeros_sanos(uuid)') is null then
    raise exception 'PRUEBA F3b-1n · 0: falta la 2345 delante.';
  end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA F3b-1n · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
  -- 0 · Sin QBO ni la autónoma en esta base, la tanda no numeró nada.
  if exists (select 1 from public.conta_cliente_numeracion where lote in ('7dc63e91-4ef6-44c0-bdb0-c3b01a89b286', '2772921a-2743-43cf-b611-a4b26f2b3681')) then
    raise exception 'PRUEBA F3b-1n · 0: la 2345 numeró algo en una base sin QBO ni la autónoma.';
  end if;
end $$;
set local statement_timeout = '120s';

-- Las fichas inventadas: N1 y N2 nuevas, C3 = el 9905 de Cegid, S4 sin NIF, P5 a un paso del 9906 de Cegid (dos cifras vecinas al revés).
-- Y O6, ya con el 9800 de otro lote (no se toca); y C7 = el 9909 de Cegid, con su subcuenta 43009909 abierta ayer (antes de numerar).
insert into public.party (id, account_id, name, tax_id)
select x.id::uuid, c.account_id, x.n, x.nif from public.company c, (values
  ('00000000-0000-4000-8000-000000f3b1a1', 'F3b1n Prueba Uno', '00000006Y'),
  ('00000000-0000-4000-8000-000000f3b1a2', 'F3b1n Prueba Dos', '00000007F'),
  ('00000000-0000-4000-8000-000000f3b1a3', 'F3b1n Prueba Tres', '00000008P'),
  ('00000000-0000-4000-8000-000000f3b1a4', 'F3b1n Prueba Cuatro', null),
  ('00000000-0000-4000-8000-000000f3b1a5', 'F3b1n Prueba Cinco', '00000009D'),
  ('00000000-0000-4000-8000-000000f3b1a6', 'F3b1n Prueba Seis', '00000011B'),
  ('00000000-0000-4000-8000-000000f3b1a7', 'F3b1n Prueba Siete', '00000012N')) x(id, n, nif)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente)
select 'c0e20000-0000-4000-8000-0000000000e3', p.id, p.account_id, case when p.id = '00000000-0000-4000-8000-000000f3b1a6' then 9800 end
  from public.party p where p.id::text like '00000000-0000-4000-8000-000000f3b1a%';
insert into public.conta_cliente_numeracion (account_id, company_id, party_id, codigo, como, lote, quien)
select p.account_id, 'c0e20000-0000-4000-8000-0000000000e3', p.id, 9800, 'nuevo', '00000000-0000-4000-8000-0000000f3b1f', 'Otro lote (prueba)'
  from public.party p where p.id = '00000000-0000-4000-8000-000000f3b1a6';
insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, leido_at)
select c.id, c.account_id, x.cod, x.n, x.nif, now() from public.company c, (values
  (9905, 'F3B1N PRUEBA TRES', '00000008P'), (9906, 'F3B1N OTRA PERSONA', '00000090D'), (9909, 'F3B1N PRUEBA SIETE', '00000012N')) x(cod, n, nif)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
with s as (
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select c.account_id, c.id, 'pymes', '43009909', '4300', 'F3b1n Prueba Siete (cliente)', 'own', 'manual' from public.company c
   where c.id = 'c0e20000-0000-4000-8000-0000000000e3' returning id, account_id, company_id)
insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source, created_at)
select s.account_id, s.company_id, s.id, 'customer', '00000000-0000-4000-8000-000000f3b1a7', 'principal', 'manual', now() - interval '1 day' from s;

do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; a uuid := (select account_id from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3');
  l uuid := '00000000-0000-4000-8000-0000000f3b1e'; r jsonb; c1 int; c2 int; c3 int; c7 int; n int; v_sub uuid; m text;
begin
  -- 1 · Numerar el lote.
  r := public._conta_clientes_numerar_lote(e, l, 'Prueba F3b-1n');
  select codigo_cliente into c1 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b1a1';
  select codigo_cliente into c2 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b1a2';
  select codigo_cliente into c3 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b1a3';
  select codigo_cliente into c7 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b1a7';
  if c3 is distinct from 9905 or c7 is distinct from 9909 or c1 is null or c2 is null or c1 = c2 or least(c1, c2) <= 9909 then
    raise exception 'PRUEBA F3b-1n · 1: números mal dados: tres %, siete %, uno %, dos % (%)', c3, c7, c1, c2, r;
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = e and party_id in ('00000000-0000-4000-8000-000000f3b1a4', '00000000-0000-4000-8000-000000f3b1a5') and codigo_cliente is not null) then
    raise exception 'PRUEBA F3b-1n · 1: numeró la que no tiene NIF o la «posible el mismo»';
  end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b1a6') <> 9800 then
    raise exception 'PRUEBA F3b-1n · 1: tocó un número que ya estaba';
  end if;
  if not (r->'codigos_cegid' @> '[9905, 9909]'::jsonb and r->'codigos_nuevos' @> to_jsonb(array[c1, c2]) and (r->'sin_numerar'->>'sin_nif')::int >= 1
          and (r->'sin_numerar'->>'posible_el_mismo')::int >= 1) then
    raise exception 'PRUEBA F3b-1n · 1: el resumen no cuadra: %', r;
  end if;
  select count(*) into n from public.conta_cliente_numeracion where company_id = e and lote = l and party_id::text like '00000000-0000-4000-8000-000000f3b1a%';
  if n <> 4 or not exists (select 1 from public.conta_cliente_numeracion where lote = l and party_id = '00000000-0000-4000-8000-000000f3b1a3' and como = 'cegid' and quien = 'Prueba F3b-1n') then
    raise exception 'PRUEBA F3b-1n · 1: el registro no tiene las cuatro del lote (tiene %)', n;
  end if;
  raise notice 'PRUEBA F3b-1n · 1: %', r;

  -- 2 · La comprobación: pasa; y con la subcuenta del número de la Uno abierta para la Cuatro, para.
  perform public._conta_clientes_numeros_sanos(e);
  begin
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (a, e, 'pymes', '430' || lpad(c1::text, 5, '0'), '4300', 'F3b1n Prueba (cliente de otro)', 'own', 'manual') returning id into v_sub;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    values (a, e, v_sub, 'customer', '00000000-0000-4000-8000-000000f3b1a4', 'principal', 'manual');
    perform public._conta_clientes_numeros_sanos(e);
    raise exception 'PRUEBA F3b-1n · 2: la comprobación no paró con la subcuenta de otro';
  exception when others then
    get stacked diagnostics m = message_text;
    if m not like '%la subcuenta de estos números es de otro cliente (' || c1 || ')%' then raise exception 'PRUEBA F3b-1n · 2: paró por otra cosa: %', m; end if;
    raise notice 'PRUEBA F3b-1n · 2 (para): %', m;
  end;

  -- 3 · La vuelta atrás: la Dos abre su subcuenta después de numerarse (la usa) y se queda; la Uno, la Tres y la Siete (su subcuenta
  --     es de antes de numerar: no es usarlo) pierden número y fila.
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  values (a, e, 'pymes', '430' || lpad(c2::text, 5, '0'), '4300', 'F3b1n Prueba Dos (cliente)', 'own', 'manual') returning id into v_sub;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (a, e, v_sub, 'customer', '00000000-0000-4000-8000-000000f3b1a2', 'principal', 'manual');
  r := public._conta_clientes_lote_quitar(e, l, 'Prueba F3b-1n');
  if exists (select 1 from public.conta_cobro_cliente where company_id = e and party_id in ('00000000-0000-4000-8000-000000f3b1a1', '00000000-0000-4000-8000-000000f3b1a3', '00000000-0000-4000-8000-000000f3b1a7') and codigo_cliente is not null) then
    raise exception 'PRUEBA F3b-1n · 3: la vuelta atrás no quitó los números (%)', r;
  end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b1a2') is distinct from c2
     or not exists (select 1 from public.conta_cliente_numeracion where lote = l and party_id = '00000000-0000-4000-8000-000000f3b1a2') then
    raise exception 'PRUEBA F3b-1n · 3: quitó el número (o la fila) de la que ya lo usa';
  end if;
  if exists (select 1 from public.conta_cliente_numeracion where lote = l and party_id in ('00000000-0000-4000-8000-000000f3b1a1', '00000000-0000-4000-8000-000000f3b1a3', '00000000-0000-4000-8000-000000f3b1a7')) then
    raise exception 'PRUEBA F3b-1n · 3: no borró las filas del registro';
  end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-000000f3b1a6') <> 9800
     or not exists (select 1 from public.conta_cliente_numeracion where lote = '00000000-0000-4000-8000-0000000f3b1f') then
    raise exception 'PRUEBA F3b-1n · 3: tocó otro lote';
  end if;
  if (r->>'usados')::int <> 1 or (r->>'quitados')::int < 3 then raise exception 'PRUEBA F3b-1n · 3: el resumen no cuadra: %', r; end if;
  raise notice 'PRUEBA F3b-1n · 3 (vuelta atrás): %', r;
end $$;

-- 4 · El .down.sql de la 2345, entero.
\i supabase/vuelta-atras/20261212T2345_f3b1n_numerar_fichas.down.sql
do $$ begin
  if to_regprocedure('public._conta_clientes_numerar_lote(uuid,uuid,text)') is not null or to_regprocedure('public._conta_clientes_lote_quitar(uuid,uuid,text)') is not null
     or to_regprocedure('public._conta_clientes_numeros_sanos(uuid)') is not null then
    raise exception 'PRUEBA F3b-1n · 4: la vuelta atrás no quitó las tres funciones';
  end if;
  if not exists (select 1 from public.conta_cliente_numeracion where lote = '00000000-0000-4000-8000-0000000f3b1f')
     or not exists (select 1 from public.conta_cliente_numeracion where lote = '00000000-0000-4000-8000-0000000f3b1e' and party_id = '00000000-0000-4000-8000-000000f3b1a2') then
    raise exception 'PRUEBA F3b-1n · 4: la vuelta atrás tocó lotes que no son los suyos';
  end if;
  raise notice 'PRUEBA F3b-1n · 4: el .down.sql no tocó otros lotes y quitó las tres funciones.';
end $$;
rollback;
