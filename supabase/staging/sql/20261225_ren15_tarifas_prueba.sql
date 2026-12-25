-- supabase/staging/sql/20261225_ren15_tarifas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T1700 (REN15). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. quien no lleva Renta ni las ve ni las cambia; sin guardar, las de fábrica;
--    2. el precio de cada caso: sencilla, inversiones, autónomo con cuota y sin ella; el más alto si cumple dos; conjunta y familia; antes y después del día;
--    3. con algo que Sumied no calcula no hay precio hasta que lo pone una persona;
--    4. cambiar la tabla mueve las demás y no la puesta a mano; dos personas a la vez no se pisan; el año siguiente hereda la tabla;
--    5. lo que no vale no se guarda; y la vuelta atrás, que se niega si hay algo guardado.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ella text; el text; p uuid[]; d uuid[]; j jsonb; k jsonb; e uuid; s uuid; r record; malo jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN15: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  delete from public.conta_crm_persona_area where account_id = c and area = 'renta';
  delete from public.conta_renta_tarifa where account_id = c;
  with n as (insert into public.party (account_id, name, source) select c, 'Persona Inventada Tarifa ' || g, 'manual' from generate_series(1, 4) g returning id, name) select array_agg(id order by name) into p from n;
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_renta_abrir(c, 2026, p);
  select array_agg(x.id order by array_position(p, x.titular_party_id)) into d from public.conta_renta_declaracion x where x.titular_party_id = any (p) and x.ejercicio = 2026;

  -- 1
  perform set_config('request.jwt.claims', el, true);
  begin perform public.conta_renta_tarifa(c, 2026); raise exception 'PRUEBA REN15 · 1: las ve quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_precios(c, 2026); raise exception 'PRUEBA REN15 · 1: ve los precios quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_precio_poner(d[1], null, false, 1, null); raise exception 'PRUEBA REN15 · 1: pone un precio quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_tarifa_guardar(c, 2026, '{}'); raise exception 'PRUEBA REN15 · 1: las cambia quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_renta_tarifa(c, 2026);
  if j ->> 'de' <> 'fabrica' or j ->> 'reserva_hasta' <> '2027-03-19' or j #>> '{precios,autonomo,despues}' <> '19000' or j ->> 'conjunta_cents' <> '3500' then raise exception 'PRUEBA REN15 · 1: de fábrica %', j; end if;

  -- 2 · 1: sencilla; 2: vende; 3: autónomo; 4: autónomo con cuota que además vende.
  update public.conta_renta_persona set datos = datos || '{"ingresos": {"listas": {"ventas": [{"clase": "fondo", "venta": 100}]}}}' where declaracion_id in (d[2], d[4]) and papel = 'declarante';
  update public.conta_renta_persona set datos = datos || '{"ingresos": {"sueltos": {"ingresosSinLibros": 100}}}' where declaracion_id = d[3] and papel = 'declarante';
  select x.id into e from public.company x where x.account_id = c order by x.id limit 1;
  delete from public.conta_despacho_empresa where account_id = c and company_id = e;
  insert into public.conta_despacho_empresa (account_id, company_id, party_id) values (c, e, p[4]);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (e, c, 'directa_simplificada') on conflict (company_id) do update set tax_regime = excluded.tax_regime;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (c, e, 'ren15_prueba', 'Cuota inventada', 'fijo_mes') returning id into s;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde) values (c, e, p[4], s, 'manual', '2026-01-01');
  update public.conta_renta_declaracion set modalidad = 'conjunta' where id = d[1];
  perform public.conta_renta_confirmar(c, d, true);
  update public.conta_renta_confirmada set confirmada_at = '2027-03-19 22:30+00' where declaracion_id = any (d);
  select jsonb_object_agg(array_position(d, x.declaracion_id), jsonb_build_array(x.clase, x.reservada, x.total_cents)) into k from public.conta_renta_precios(c, 2026) x where x.declaracion_id = any (d);
  if k <> '{"1": ["sencilla", true, 9000], "2": ["inversiones", true, 10500], "3": ["autonomo", true, 16500], "4": ["inversiones", true, 10500]}' then raise exception 'PRUEBA REN15 · 2: reservando %', k; end if;
  -- En Madrid ya es día 20.
  update public.conta_renta_confirmada set confirmada_at = '2027-03-19 23:30+00' where declaracion_id = any (d);
  perform public.conta_renta_precio_poner(d[1], null, true, null, null);
  perform public.conta_renta_precio_poner(d[4], 'autonomo_cuota', false, null, null);
  select jsonb_object_agg(array_position(d, x.declaracion_id), jsonb_build_array(x.clase, x.propuesta, x.reservada, x.total_cents)) into k from public.conta_renta_precios(c, 2026) x where x.declaracion_id = any (d);
  if k <> '{"1": ["sencilla", "sencilla", false, 8000], "2": ["inversiones", "inversiones", false, 12000], "3": ["autonomo", "autonomo", false, 19000], "4": ["autonomo_cuota", "inversiones", false, 11000]}' then
    raise exception 'PRUEBA REN15 · 2: después %', k; end if;
  update public.conta_renta_persona set datos = datos - 'ingresos' where declaracion_id = d[4];
  perform public.conta_renta_precio_poner(d[4], null, false, null, null);
  select x.clase into r from public.conta_renta_precios(c, 2026, d[4]) x;
  if r.clase <> 'autonomo_cuota' or exists (select 1 from public.conta_renta_precio where declaracion_id = d[4]) then raise exception 'PRUEBA REN15 · 2: con cuota sale %', r.clase; end if;
  update public.conta_linea set hasta = '2026-02-01' where servicio_id = s;
  select x.clase into r from public.conta_renta_precios(c, 2026, d[4]) x;
  if r.clase <> 'autonomo' then raise exception 'PRUEBA REN15 · 2: una cuota acabada cuenta.'; end if;

  -- 3
  update public.conta_renta_persona set datos = datos || '{"ingresos": {"aparte": "Renta de otro país"}}' where declaracion_id = d[2] and papel = 'declarante';
  select * into r from public.conta_renta_precios(c, 2026, d[2]);
  if not r.a_mano or r.total_cents is not null then raise exception 'PRUEBA REN15 · 3: pone precio solo.'; end if;
  perform public.conta_renta_precio_poner(d[2], null, false, 25000, ' Rentas de fuera ');
  select * into r from public.conta_renta_precios(c, 2026, d[2]);
  if r.a_mano or r.total_cents <> 25000 or r.motivo <> 'Rentas de fuera' then raise exception 'PRUEBA REN15 · 3: a mano %', r; end if;

  -- 4
  j := jsonb_set(jsonb_set(j, '{precios,sencilla,despues}', '7000'), '{precios,inversiones,despues}', '13000');
  k := public.conta_renta_tarifa_guardar(c, 2026, j || '{"otra": 1}', null);
  if k ->> 'de' <> 'guardada' or k ? 'otra' or k ->> 'guardada_por' <> yo::text then raise exception 'PRUEBA REN15 · 4: guardada %', k; end if;
  select jsonb_object_agg(array_position(d, x.declaracion_id), x.total_cents) into k from public.conta_renta_precios(c, 2026) x where x.declaracion_id = any (d[1:2]);
  if k <> '{"1": 8400, "2": 25000}' then raise exception 'PRUEBA REN15 · 4: tras cambiar la tabla %', k; end if;
  begin perform public.conta_renta_tarifa_guardar(c, 2026, j, null); raise exception 'PRUEBA REN15 · 4: pisa lo de otra persona.'; exception when serialization_failure then null; end;
  perform public.conta_renta_tarifa_guardar(c, 2026, j, (public.conta_renta_tarifa(c, 2026) ->> 'guardada_at')::timestamptz);
  if (select count(*) from public.conta_renta_tarifa where account_id = c) <> 2 then raise exception 'PRUEBA REN15 · 4: no queda la de antes.'; end if;
  k := public.conta_renta_tarifa(c, 2027);
  if k ->> 'de' <> 'anterior' or k ->> 'reserva_hasta' <> '2028-03-19' or k #>> '{precios,sencilla,despues}' <> '7000' then raise exception 'PRUEBA REN15 · 4: el año siguiente %', k; end if;
  if public.conta_renta_tarifa(c, 2025) ->> 'de' <> 'fabrica' then raise exception 'PRUEBA REN15 · 4: la de un año cambia el anterior.'; end if;

  -- 5
  foreach malo in array array[j #- '{precios,trabajador}', jsonb_set(j, '{precios,sencilla,reserva}', '-1'), jsonb_set(j, '{precios,sencilla,reserva}', '1000001'), j || '{"familia_pct": 101}', j || '{"reserva_hasta": "2027-02-30"}',
      j || '{"reserva_hasta": "2031-01-01"}', j - 'conjunta_cents', '{}'::jsonb] loop
    begin perform public.conta_renta_tarifa_guardar(c, 2026, malo, (public.conta_renta_tarifa(c, 2026) ->> 'guardada_at')::timestamptz); raise exception 'PRUEBA REN15 · 5: guarda %', malo; exception when invalid_parameter_value then null; end;
  end loop;
  begin perform public.conta_renta_precio_poner(d[1], 'regalo', false, null, null); raise exception 'PRUEBA REN15 · 5: vale cualquier clase.'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_renta_precio_poner(d[1], null, false, -1, null); raise exception 'PRUEBA REN15 · 5: vale un precio negativo.'; exception when invalid_parameter_value then null; end;
  if has_function_privilege('anon', 'public.conta_renta_precios(uuid, integer, uuid)', 'execute') or has_function_privilege('authenticated', 'public._conta_renta_tarifa(uuid, integer)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_renta_tarifa', 'select') or has_table_privilege('authenticated', 'public.conta_renta_precio', 'select') then raise exception 'PRUEBA REN15 · 5: permisos.'; end if;
  -- Una renta con precio puesto se puede quitar si sigue vacía.
  perform public.conta_renta_precio_poner(d[1], null, false, null, null);
  raise notice 'PRUEBA REN15: todo bien.';
end $$;

-- La vuelta atrás, sin lo guardado (con ello se niega: se mira en su fichero).
delete from public.conta_renta_precio; delete from public.conta_renta_tarifa;
\i supabase/vuelta-atras/20261225T1700_c47bxi_ren15_tarifas.down.sql
do $$ begin
  if to_regclass('public.conta_renta_tarifa') is not null or to_regclass('public.conta_renta_precio') is not null or to_regprocedure('public.conta_renta_precios(uuid,integer,uuid)') is not null then raise exception 'PRUEBA REN15 · 6: la vuelta atrás deja algo.'; end if;
end $$;
rollback;
