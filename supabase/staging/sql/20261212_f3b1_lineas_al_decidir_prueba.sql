-- supabase/staging/sql/20261212_f3b1_lineas_al_decidir_prueba.sql
--
-- SOLO STAGING. Prueba del F3b-1 (20261212T2130_f3b1_numerar_clientes y 20261212T2140_f3b1_lineas_al_decidir). Todo en una
-- transacción con ROLLBACK: staging no cambia (la numeración, medida y deshecha aquí dentro, no aplicada de verdad). En la gestoría
-- del núcleo (semilla K02), como su usuario. Fichas, NIF (todo ceros, con su letra), clientes de Cegid, cobros y claves INVENTADOS
-- (T11), dentro de la transacción. Nombra lo que cambia: public.conta_banco_decision_deshacer.
-- Por sus caminos:
--   1. Medir la numeración (conta_clientes_numeracion): coincide con Cegid, nueva (por encima del más alto de Sumied y de Cegid,
--      sin el 99999 y el 909 apuntados como «no cuentan» y saltando el 909, que existe en Cegid),
--      posible el mismo (NIF a un paso: dos cifras vecinas al revés), sin NIF, su cliente de GoCardless ya en otra ficha con número;
--      y el hallazgo de un número distinto del de Cegid.
--   2. Numerar (conta_clientes_numerar): las que coinciden con su número de Cegid y las nuevas con el siguiente libre, con su
--      registro; lo que ya tenía número no se toca; las dudosas, sin número. Deshacer la tanda las deja como estaban.
--   3. Numerar las fichas de los cobros (conta_f3_numerar_fichas), con el motivo de la que se queda sin número.
--   4. Lo listo de GoCardless (conta_f3_apuntar): la línea entra sola; la ficha sin dirección no entra y su motivo queda guardado;
--      dos veces no duplica; una línea que no cuadra no entra y deja su porqué sin parar a las demás; un mes de antes de
--      diciembre, no.
--   5. Decidir un cobro con tarjeta (conta_f3_decidir): la decisión y su línea, juntas; cambiar la decisión quita la línea sin
--      emitir; repartido después en dos líneas, el mes entero cambia la de antes por las dos; noviembre, solo la decisión.
--   6. «Deshacer» (conta_banco_decision_deshacer, cambia): quita la línea sin emitir (si había otra decisión antes, vuelve esa);
--      con la línea ya en una factura (una inventada, en borrador), se niega diciendo cuál, y volver a decidir tampoco.
--   7. «Añadir» ya no hace falta y no duplica: una segunda línea viva del mismo cobro, la base la impide.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA F3b-1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_clientes_numerar(uuid)') is null or to_regprocedure('public.conta_f3_apuntar(uuid,text,jsonb)') is null then
    raise exception 'PRUEBA F3b-1 · 0: faltan la 2130 y la 2140 delante.';
  end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA F3b-1 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';

-- Las fichas inventadas: P1 nueva con dirección, P2 nueva sin dirección, P3 = el 905 de Cegid, P4 a un paso del 906 de Cegid,
-- P5 sin NIF, P6 ya con el 900 (y en Cegid su NIF es el 907: hallazgo), P7 nueva pero con el mismo cliente de GoCardless que P6.
insert into public.party (id, account_id, name, tax_id)
select x.id::uuid, c.account_id, x.n, x.nif from public.company c, (values
  ('00000000-0000-4000-8000-0000000f3b01', 'F3b1 Prueba Uno', '00000000T'),
  ('00000000-0000-4000-8000-0000000f3b02', 'F3b1 Prueba Dos', '00000001R'),
  ('00000000-0000-4000-8000-0000000f3b03', 'F3b1 Prueba Tres', '00000002W'),
  ('00000000-0000-4000-8000-0000000f3b04', 'F3b1 Prueba Cuatro', '00000003A'),
  ('00000000-0000-4000-8000-0000000f3b05', 'F3b1 Prueba Cinco', null),
  ('00000000-0000-4000-8000-0000000f3b06', 'F3b1 Prueba Seis', '00000004G'),
  ('00000000-0000-4000-8000-0000000f3b07', 'F3b1 Prueba Siete', '00000005M')) x(id, n, nif)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.customer_fiscal (party_id, account_id, country_code, fiscal_street, fiscal_postal_code, fiscal_city)
select p.id, p.account_id, 'ES', 'Calle Inventada 1', '28000', 'Madrid' from public.party p
 where p.id in ('00000000-0000-4000-8000-0000000f3b01', '00000000-0000-4000-8000-0000000f3b03', '00000000-0000-4000-8000-0000000f3b06');
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id)
select 'c0e20000-0000-4000-8000-0000000000e3', p.id, p.account_id, case when p.id = '00000000-0000-4000-8000-0000000f3b06' then 900 end,
       case when p.id in ('00000000-0000-4000-8000-0000000f3b06', '00000000-0000-4000-8000-0000000f3b07') then 'CUF3B1PRUEBA' end
  from public.party p where p.id::text like '00000000-0000-4000-8000-0000000f3b0%';
insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, leido_at)
select c.id, c.account_id, x.cod, x.n, x.nif, now() from public.company c, (values
  (905, 'F3B1 PRUEBA TRES', '00000002W'), (906, 'F3B1 OTRA PERSONA', '00000030A'), (907, 'F3B1 PRUEBA SEIS', '00000004G'),
  (99999, 'F3B1 EMPRESA DE PRUEBAS', null), (908, 'F3B1 OCHO', null), (909, 'F3B1 SUELTO', null)) x(cod, n, nif)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
-- El 99999 y el 909 de Cegid no cuentan para el más alto (conta_cegid_numero_no_cuenta): el más alto es el 908; el siguiente sería
-- el 909, pero existe en Cegid y se salta: el 910.
insert into public.conta_cegid_numero_no_cuenta (company_id, account_id, codigo, motivo, quien)
select c.id, c.account_id, x.cod, 'Inventado para la prueba.', 'Prueba F3b-1' from public.company c, (values (99999), (909)) x(cod) where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
-- Un cobro de GoCardless de diciembre de cada ficha nueva y un pago con tarjeta (sin abono en el banco).
insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda)
select c.id, x.gc, c.account_id, 'confirmed', date '2026-12-03', x.imp, 'EUR' from public.company c, (values ('PMF3B10001', 121.00), ('PMF3B10002', 60.50)) x(gc, imp)
 where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, crm_id, etapa, estado, porque, party_id)
select c.id, timestamptz '2026-12-04 10:00:00+00', 60.50, c.account_id, 'F3B1-CRM-1', 'enlace_pago', 'casado', 'Prueba', '00000000-0000-4000-8000-0000000f3b01'
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
create temp table _f3b1 (k text primary key, v text) on commit drop;
grant all on _f3b1 to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; f jsonb; v_lote uuid; n int; c1 int; c2 int; c3 int; m text;
  k text := 'tpv:2026-12-04T10:00:00Z|60.50';
begin
  -- 1 · Medir.
  r := public.conta_clientes_numeracion(e);
  select x into f from jsonb_array_elements(r->'fichas') x where x->>'party_id' = '00000000-0000-4000-8000-0000000f3b03';
  if f->>'clase' <> 'coincide_cegid' or (f->>'codigo')::int <> 905 then raise exception 'PRUEBA F3b-1 · 1: la Tres no coincide con el 905 de Cegid: %', f; end if;
  select x into f from jsonb_array_elements(r->'fichas') x where x->>'party_id' = '00000000-0000-4000-8000-0000000f3b04';
  if f->>'clase' <> 'posible_el_mismo' or f->>'motivo' not like 'Puede ser el mismo cliente que 906 de Cegid%' then raise exception 'PRUEBA F3b-1 · 1: la Cuatro no sale como posible el mismo: %', f; end if;
  select x into f from jsonb_array_elements(r->'fichas') x where x->>'party_id' = '00000000-0000-4000-8000-0000000f3b05';
  if f->>'clase' <> 'sin_nif' then raise exception 'PRUEBA F3b-1 · 1: la Cinco no sale sin NIF: %', f; end if;
  select x into f from jsonb_array_elements(r->'fichas') x where x->>'party_id' = '00000000-0000-4000-8000-0000000f3b01';
  -- Sin el 99999 ni el 909 (no cuentan), el más alto de Cegid es el 908; el 909 existe en Cegid: el siguiente es el 910.
  if f->>'clase' <> 'nuevo' or (f->>'codigo')::int <> greatest(910, (select max(codigo_cliente) + 1 from public.conta_cobro_cliente where company_id = e)) then
    raise exception 'PRUEBA F3b-1 · 1: la Uno no lleva el siguiente libre (sin el 99999, que no cuenta): %', f;
  end if;
  select x into f from jsonb_array_elements(r->'fichas') x where x->>'party_id' = '00000000-0000-4000-8000-0000000f3b07';
  if f->>'clase' <> 'otra_ficha_gc' or (f->>'otro')::int <> 900 then raise exception 'PRUEBA F3b-1 · 1: la Siete (mismo cliente de GoCardless que la del 900) no sale aparte: %', f; end if;
  if not exists (select 1 from jsonb_array_elements(r->'hallazgos') x where x->>'party_id' = '00000000-0000-4000-8000-0000000f3b06' and x->>'hallazgo' = 'distinto_de_cegid') then
    raise exception 'PRUEBA F3b-1 · 1: falta el hallazgo de la Seis (900 en Sumied, 907 en Cegid)';
  end if;
  raise notice 'PRUEBA F3b-1 · 1: %', r->'resumen';

  -- 2 · Numerar y deshacer.
  r := public.conta_clientes_numerar(e);
  v_lote := (r->>'lote')::uuid;
  select codigo_cliente into c3 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-0000000f3b03';
  select codigo_cliente into c1 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-0000000f3b01';
  select codigo_cliente into c2 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-0000000f3b02';
  if c3 is distinct from 905 or c1 is null or c2 is null or c1 = c2 or least(c1, c2) <= 909 then raise exception 'PRUEBA F3b-1 · 2: números mal dados: tres %, uno %, dos %', c3, c1, c2; end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-0000000f3b06') <> 900 then raise exception 'PRUEBA F3b-1 · 2: tocó un número que ya estaba'; end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = e and party_id in ('00000000-0000-4000-8000-0000000f3b04', '00000000-0000-4000-8000-0000000f3b05', '00000000-0000-4000-8000-0000000f3b07') and codigo_cliente is not null) then
    raise exception 'PRUEBA F3b-1 · 2: numeró una dudosa, una sin NIF o una con su cliente de GoCardless en otra ficha';
  end if;
  select count(*) into n from public.conta_cliente_numeracion where company_id = e and lote = v_lote;
  if n <> 3 or not exists (select 1 from public.conta_cliente_numeracion where lote = v_lote and party_id = '00000000-0000-4000-8000-0000000f3b03' and como = 'cegid' and quien is not null) then
    raise exception 'PRUEBA F3b-1 · 2: el registro no tiene las tres (tiene %)', n;
  end if;
  raise notice 'PRUEBA F3b-1 · 2: %', r->>'frase';
  r := public.conta_clientes_numerar_deshacer(e, v_lote);
  if exists (select 1 from public.conta_cobro_cliente where company_id = e and party_id in ('00000000-0000-4000-8000-0000000f3b01', '00000000-0000-4000-8000-0000000f3b02', '00000000-0000-4000-8000-0000000f3b03') and codigo_cliente is not null) then
    raise exception 'PRUEBA F3b-1 · 2: deshacer no quitó los números';
  end if;
  raise notice 'PRUEBA F3b-1 · 2 (deshacer): %', r->>'frase';

  -- 3 · Las fichas de los cobros.
  r := public.conta_f3_numerar_fichas(e, array['00000000-0000-4000-8000-0000000f3b01', '00000000-0000-4000-8000-0000000f3b02', '00000000-0000-4000-8000-0000000f3b04']::uuid[]);
  if (r->>'numeradas')::int <> 2 or r->'sin_numero'->>'00000000-0000-4000-8000-0000000f3b04' not like 'Puede ser el mismo cliente que 906%' then raise exception 'PRUEBA F3b-1 · 3: %', r; end if;
  select codigo_cliente into c1 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-0000000f3b01';
  select codigo_cliente into c2 from public.conta_cobro_cliente where company_id = e and party_id = '00000000-0000-4000-8000-0000000f3b02';
  insert into _f3b1 values ('c1', c1::text), ('c2', c2::text);
  raise notice 'PRUEBA F3b-1 · 3: %', r;

  -- 4 · Lo listo de GoCardless.
  r := public.conta_f3_apuntar(e, '2026-12', jsonb_build_array(
    jsonb_build_object('clave', 'PMF3B10001', 'tipo', 'gc', 'party_id', '00000000-0000-4000-8000-0000000f3b01', 'cliente', c1, 'entra', true,
      'lineas', jsonb_build_array(jsonb_build_object('clave', 'PMF3B10001', 'concepto', '00001', 'serie', '1', 'texto', 'GESTORIA MENSUAL', 'baseCent', 10000, 'totalCent', 12100, 'retencionCent', 0))),
    jsonb_build_object('clave', 'PMF3B10002', 'tipo', 'gc', 'party_id', '00000000-0000-4000-8000-0000000f3b02', 'cliente', c2, 'entra', true,
      'lineas', jsonb_build_array(jsonb_build_object('clave', 'PMF3B10002', 'concepto', '00001', 'serie', '1', 'texto', 'GESTORIA MENSUAL', 'baseCent', 5000, 'totalCent', 6050, 'retencionCent', 0)))));
  if not exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = 'PMF3B10001' and estado = 'mandada' and solo_sumied and cliente = c1 and base = 100 and total = 121) then
    raise exception 'PRUEBA F3b-1 · 4: la línea de la Uno no entró';
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = 'PMF3B10002' and estado = 'mandada')
     or (select motivo from public.conta_cobro_emision where company_id = e and clave = 'PMF3B10002') is distinct from 'Le falta la dirección en la ficha.' then
    raise exception 'PRUEBA F3b-1 · 4: la Dos entró sin dirección o sin su motivo';
  end if;
  raise notice 'PRUEBA F3b-1 · 4: %', r->>'frase';
  r := public.conta_f3_apuntar(e, '2026-12', jsonb_build_array(
    jsonb_build_object('clave', 'PMF3B10001', 'tipo', 'gc', 'cliente', c1, 'entra', true,
      'lineas', jsonb_build_array(jsonb_build_object('clave', 'PMF3B10001', 'concepto', '00001', 'serie', '1', 'texto', 'GESTORIA MENSUAL', 'baseCent', 10000, 'totalCent', 12100, 'retencionCent', 0)))));
  if (r->>'lineas_nuevas')::int <> 0 or (select count(*) from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = 'PMF3B10001') <> 1 then raise exception 'PRUEBA F3b-1 · 4: dos veces duplicó'; end if;
  -- Una línea que no cuadra no entra, no para a las demás y deja su porqué.
  r := public.conta_f3_apuntar(e, '2026-12', jsonb_build_array(jsonb_build_object('clave', 'PMF3B10002', 'tipo', 'gc', 'cliente', c1, 'entra', true,
      'lineas', jsonb_build_array(jsonb_build_object('clave', 'PMF3B10002', 'concepto', '00001', 'serie', '1', 'texto', 'X', 'baseCent', 5000, 'totalCent', 6000, 'retencionCent', 0)))));
  m := (select motivo from public.conta_cobro_emision where company_id = e and clave = 'PMF3B10002');
  if (r->>'fallos')::int <> 1 or m not like 'No se ha podido apuntar: Una línea del cobro PMF3B10002 no da su total%'
     or exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = 'PMF3B10002' and estado = 'mandada') then
    raise exception 'PRUEBA F3b-1 · 4: la línea que no cuadra: % · %', r, m;
  end if;
  raise notice 'PRUEBA F3b-1 · 4 (no cuadra): %', m;
  begin
    perform public.conta_f3_apuntar(e, '2026-11', '[]'::jsonb);
    raise exception 'PRUEBA F3b-1 · 4: apuntó noviembre';
  exception when sqlstate '23514' then get stacked diagnostics m = message_text; raise notice 'PRUEBA F3b-1 · 4 (noviembre): %', m; end;

  -- 5 · Decidir con su línea.
  r := public.conta_f3_decidir(e, k, 'facturar', '0039', c1, 'Trámite inventado', null, '2026-12',
    jsonb_build_object('clave', k, 'tipo', 'tarjeta', 'cliente', c1, 'entra', true,
      'lineas', jsonb_build_array(jsonb_build_object('clave', k, 'concepto', '0039', 'serie', '1', 'texto', 'Trámite inventado', 'baseCent', 5000, 'totalCent', 6050, 'retencionCent', 0, 'parte', 'decision'))));
  if not exists (select 1 from public.conta_banco_decision where company_id = e and clave = k and decision = 'facturar')
     or not exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = k and estado = 'mandada' and solo_sumied and origen_clave = k) then
    raise exception 'PRUEBA F3b-1 · 5: la decisión y su línea no están juntas';
  end if;
  raise notice 'PRUEBA F3b-1 · 5: %', r->>'frase';
  r := public.conta_f3_decidir(e, k, 'no_es_cobro', null, null, null, null, '2026-12',
    jsonb_build_object('clave', k, 'tipo', 'tarjeta', 'entra', false, 'motivo', 'No es un cobro.'));
  if exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = k and estado = 'mandada') then raise exception 'PRUEBA F3b-1 · 5: cambiar la decisión no quitó la línea'; end if;
  r := public.conta_f3_decidir(e, k, 'facturar', '0039', c1, 'Trámite inventado', null, '2026-12',
    jsonb_build_object('clave', k, 'tipo', 'tarjeta', 'cliente', c1, 'entra', true,
      'lineas', jsonb_build_array(jsonb_build_object('clave', k, 'concepto', '0039', 'serie', '1', 'texto', 'Trámite inventado', 'baseCent', 5000, 'totalCent', 6050, 'retencionCent', 0, 'parte', 'decision'))));
  -- 5c · Repartido después en dos líneas (el mes entero): la de antes sale y entran las dos.
  r := public.conta_f3_apuntar(e, '2026-12', jsonb_build_array(jsonb_build_object('clave', k, 'tipo', 'tarjeta', 'cliente', c1, 'entra', true,
      'lineas', jsonb_build_array(
        jsonb_build_object('clave', k, 'concepto', '0039', 'serie', '1', 'texto', 'Trámite inventado', 'baseCent', 2500, 'totalCent', 3025, 'retencionCent', 0, 'parte', 'decision'),
        jsonb_build_object('clave', k || ':l2', 'concepto', '0022', 'serie', '1', 'texto', 'Alta inventada', 'baseCent', 2500, 'totalCent', 3025, 'retencionCent', 0, 'parte', 'decision')))));
  if (select count(*) from public.conta_cegid_incidencia where company_id = e and origen_clave = k and estado = 'mandada') <> 2
     or (select sum(total) from public.conta_cegid_incidencia where company_id = e and origen_clave = k and estado = 'mandada') <> 60.50 then
    raise exception 'PRUEBA F3b-1 · 5c: el reparto no quedó en dos líneas: %', r;
  end if;
  raise notice 'PRUEBA F3b-1 · 5c: %', r->>'frase';

  -- 6 · Deshacer (cambia): quita la línea sin emitir.
  r := public.conta_banco_decision_deshacer(e, k);
  -- Pisó a «no es un cobro» (paso 5): vuelve esa, y la línea sale de lo que se emite.
  if exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = k and estado = 'mandada')
     or (select decision from public.conta_banco_decision where company_id = e and clave = k) is distinct from 'no_es_cobro'
     or (select entra from public.conta_cobro_emision where company_id = e and clave = k) then
    raise exception 'PRUEBA F3b-1 · 6: deshacer no quitó la línea o no volvió la decisión de antes';
  end if;
  raise notice 'PRUEBA F3b-1 · 6: %', r->>'frase';
end $$;
reset role;
-- 6b · Con la línea ya en una factura, se niega diciendo cuál: una factura inventada, en borrador (su número, el que se le pone aquí).
insert into public.customer_invoice (id, account_id, company_id, number_text)
select '00000000-0000-4000-8000-0000000f3bf1', c.account_id, c.id, 'F3B1/PRUEBA/1' from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into _f3b1 values ('factura', '00000000-0000-4000-8000-0000000f3bf1');
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m text; c1 int := (select v::int from _f3b1 where k = 'c1'); k text := 'tpv:2026-12-04T10:00:00Z|60.50';
begin
  -- 5b · Noviembre: solo la decisión, como siempre (sin línea: después, «Añadir»).
  perform public.conta_f3_decidir(e, k, 'facturar', '0039', c1, 'Trámite inventado', null, '2026-11', null);
  if (select decision from public.conta_banco_decision where company_id = e and clave = k) <> 'facturar'
     or exists (select 1 from public.conta_cegid_incidencia where company_id = e and gc_cobro_id = k and estado = 'mandada') then
    raise exception 'PRUEBA F3b-1 · 5b: noviembre no decidió o apuntó una línea';
  end if;
  raise notice 'PRUEBA F3b-1 · 5b: noviembre decide sin línea.';
  perform public.conta_f3_decidir(e, k, 'facturar', '0039', c1, 'Trámite inventado', null, '2026-12',
    jsonb_build_object('clave', k, 'tipo', 'tarjeta', 'cliente', c1, 'entra', true,
      'lineas', jsonb_build_array(jsonb_build_object('clave', k, 'concepto', '0039', 'serie', '1', 'texto', 'Trámite inventado', 'baseCent', 5000, 'totalCent', 6050, 'retencionCent', 0, 'parte', 'decision'))));
end $$;
reset role;
insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
select c.id, c.account_id, 'tpv:2026-12-04T10:00:00Z|60.50', (select v::uuid from _f3b1 where k = 'factura')
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3' and exists (select 1 from _f3b1 where k = 'factura');
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m text; c1 int := (select v::int from _f3b1 where k = 'c1');
begin
  begin perform public.conta_banco_decision_deshacer(e, 'tpv:2026-12-04T10:00:00Z|60.50'); raise exception 'PRUEBA F3b-1 · 6b: deshizo una ya emitida';
    exception when sqlstate '55000' then get stacked diagnostics m = message_text;
      if m not like 'Este cobro ya está en la factura %' then raise exception 'PRUEBA F3b-1 · 6b: no dice la factura: %', m; end if;
      raise notice 'PRUEBA F3b-1 · 6b: %', m; end;
  -- Y volver a decidir, tampoco.
  begin perform public.conta_f3_decidir(e, 'tpv:2026-12-04T10:00:00Z|60.50', 'no_es_cobro', null, null, null, null, '2026-12',
      jsonb_build_object('clave', 'tpv:2026-12-04T10:00:00Z|60.50', 'tipo', 'tarjeta', 'entra', false, 'motivo', 'No es un cobro.'));
    raise exception 'PRUEBA F3b-1 · 6b: volvió a decidir una ya emitida';
  exception when sqlstate '55000' then get stacked diagnostics m = message_text; raise notice 'PRUEBA F3b-1 · 6b (decidir): %', m; end;
  -- 7 · «Añadir» no duplica: una segunda línea viva del mismo cobro, la base la impide (conta_cegid_incidencia_viva_uq).
  begin
    insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, solo_sumied)
    values (e, (select account_id from public.company where id = e), 'PMF3B10001', '2026-12', c1, '00001', '1', 'GESTORIA MENSUAL', 100, 121, 'mandada', true);
    raise exception 'PRUEBA F3b-1 · 7: entró dos veces';
  exception when unique_violation then raise notice 'PRUEBA F3b-1 · 7: «Añadir» no duplica (la base lo impide).';
            when insufficient_privilege then raise notice 'PRUEBA F3b-1 · 7: el usuario no escribe la tabla directamente (y la base lo impediría igual).'; end;
end $$;
reset role;
-- 7b · La misma, como el servidor (sin el permiso de la tabla de por medio): la clave única la para.
do $$ begin
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, solo_sumied)
  values ('c0e20000-0000-4000-8000-0000000000e3', (select account_id from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3'), 'PMF3B10001', '2026-12',
          (select v::int from _f3b1 where k = 'c1'), '00001', '1', 'GESTORIA MENSUAL', 100, 121, 'mandada', true);
  raise exception 'PRUEBA F3b-1 · 7b: entró dos veces';
exception when unique_violation then raise notice 'PRUEBA F3b-1 · 7b: una segunda línea viva del mismo cobro no entra.'; end $$;
rollback;
