-- supabase/staging/sql/20261224_ren4_prerentas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T0900 (REN4). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. quien no lleva Renta no ve candidatos ni pre-rentas, ni guarda;
--    2. los candidatos: los autónomos (también en módulos), con su código postal y si ya la tienen abierta; una sociedad no; otra cuenta no;
--    3. conta_renta_pasar_libros: como antes sin «pagos»; con ellos, 0599 y 0604 aparte; repetirlo sustituye y no duplica; otra casilla o negativo, no;
--    4. guardar: aproximado, aparte de resultado_cents; repetir sustituye; «vieja» al cambiar la familia; presentada, no;
--    5. quitar: con solo lo de los libros, sí; con algo metido a mano, no;
--    6. la RLS de la tabla nueva, como usuario; nadie con sesión escribe directo en ella;
--    7. la vuelta atrás, con datos.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ella text; el text; p1 uuid; s uuid; co uuid; aj uuid; j jsonb; d1 uuid; r record; n int; fam jsonb; paso uuid;
  libros constant jsonb := '[{"actividad_id": null, "nombre": "Actividad", "modalidad": "simplificada", "casillas": {"0171": 3000000, "0186": 300000}}]';
  pagos constant jsonb := '[{"pagos": {"0599": 150000, "0604": 210000}, "de": {"trimestres": [1, 2, 3]}}]';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_renta_declaracion where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  delete from public.conta_crm_persona_area where account_id = c and area = 'renta';
  insert into public.party (account_id, name, tax_id, source) values (c, 'Ana Prueba Pre', '00000000T', 'manual') returning id into p1;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Sociedad Inventada Pre SL', 'B00000000', 'manual') returning id into s;
  select x.company_id into co from public.company_tax_profile x where x.account_id = c order by x.company_id limit 1;
  delete from public.conta_despacho_empresa where account_id = c and company_id = co;
  insert into public.conta_despacho_empresa (account_id, origen, company_id, party_id) values (c, 'sumied', co, p1);
  update public.company_tax_profile set tax_regime = 'directa_simplificada' where company_id = co;
  update public.company set fiscal_postal_code = '28001' where id = co;
  select a.id into aj from public.accounts a where a.id <> c limit 1;

  -- 1
  perform set_config('request.jwt.claims', el, true);
  begin perform * from public.conta_renta_prerenta_candidatos(c, 2025); raise exception 'PRUEBA REN4 · 1: ve los candidatos.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;
  begin perform * from public.conta_renta_prerentas(c, 2025); raise exception 'PRUEBA REN4 · 1: ve las pre-rentas.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;

  -- 2
  perform set_config('request.jwt.claims', ella, true);
  select * into r from public.conta_renta_prerenta_candidatos(c, 2025) x where x.cliente = p1;
  if r.company_id is distinct from co or r.regimen <> 'directa_simplificada' or r.codigo_postal <> '28001' or r.declaracion_id is not null then raise exception 'PRUEBA REN4 · 2: %', r; end if;
  -- Sin código postal en la empresa, el de su ficha de cliente; y sin provincia en ninguna de las dos, la de ERP10.
  update public.company set fiscal_postal_code = null, fiscal_province = null where id = co;
  update public.conta_despacho_empresa set erp10 = '{"provincia": "MADRID"}' where company_id = co and account_id = c;
  insert into public.customer_fiscal (party_id, account_id, fiscal_postal_code) values (p1, c, '28002')
    on conflict (party_id) do update set fiscal_postal_code = excluded.fiscal_postal_code, fiscal_province = null;
  select * into r from public.conta_renta_prerenta_candidatos(c, 2025) x where x.cliente = p1;
  if r.codigo_postal is distinct from '28002' or r.provincia is distinct from 'MADRID' then raise exception 'PRUEBA REN4 · 2: el domicilio: %', r; end if;
  update public.company set fiscal_postal_code = '28001' where id = co;
  update public.company_tax_profile set tax_regime = 'objetiva' where company_id = co;
  if (select x.regimen from public.conta_renta_prerenta_candidatos(c, 2025) x where x.cliente = p1) <> 'objetiva' then raise exception 'PRUEBA REN4 · 2: los de módulos no salen.'; end if;
  update public.company_tax_profile set tax_regime = 'plan_general' where company_id = co;
  if exists (select 1 from public.conta_renta_prerenta_candidatos(c, 2025) x where x.cliente = p1) then raise exception 'PRUEBA REN4 · 2: sale quien lleva plan general.'; end if;
  update public.company_tax_profile set tax_regime = 'directa_simplificada' where company_id = co;
  update public.conta_despacho_empresa set party_id = s where account_id = c and company_id = co;
  if exists (select 1 from public.conta_renta_prerenta_candidatos(c, 2025) x where x.cliente = s) then raise exception 'PRUEBA REN4 · 2: sale una sociedad.'; end if;
  update public.conta_despacho_empresa set party_id = p1 where account_id = c and company_id = co;
  begin perform * from public.conta_renta_prerenta_candidatos(aj, 2025); raise exception 'PRUEBA REN4 · 2: ve otra cuenta.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;

  -- 3
  j := public.conta_renta_pasar_libros(c, co, 2025, libros);
  d1 := (j ->> 'declaracion_id')::uuid;
  if not (j ->> 'creada')::boolean or (j ->> 'casillas')::int <> 2 or (j ->> 'actividades')::int <> 1 then raise exception 'PRUEBA REN4 · 3: sin pagos no es como antes: %', j; end if;
  j := public.conta_renta_pasar_libros(c, co, 2025, libros || pagos);
  if (j ->> 'casillas')::int <> 4 or (j ->> 'sustituidas')::int <> 2 or (j ->> 'actividades')::int <> 1 then raise exception 'PRUEBA REN4 · 3: con pagos: %', j; end if;
  j := public.conta_renta_pasar_libros(c, co, 2025, libros || pagos);
  if (j ->> 'sustituidas')::int <> 4 or (select count(*) from public.conta_renta_dato where declaracion_id = d1) <> 4 then raise exception 'PRUEBA REN4 · 3: se duplica: %', j; end if;
  if (select string_agg(casilla || '=' || importe_cents, ' ' order by casilla) from public.conta_renta_dato where declaracion_id = d1 and fuente = 'pago_cuenta') <> '0599=150000 0604=210000' then raise exception 'PRUEBA REN4 · 3: los pagos no son esos.'; end if;
  begin perform public.conta_renta_pasar_libros(c, co, 2025, '[{"pagos": {"0596": 5}}]'); raise exception 'PRUEBA REN4 · 3: vale otra casilla.'; exception when others then if sqlerrm not like '%pago a cuenta no válido%' then raise; end if; end;
  begin perform public.conta_renta_pasar_libros(c, co, 2025, '[{"pagos": {"0604": -5}}]'); raise exception 'PRUEBA REN4 · 3: vale un pago negativo.'; exception when others then if sqlerrm not like '%pago a cuenta no válido%' then raise; end if; end;

  -- 4
  perform public.conta_renta_prerenta_guardar(d1, -12345, 2025, '{"faltan": ["la familia"]}');
  perform public.conta_renta_prerenta_guardar(d1, -23456, 2025, '{"faltan": ["la familia"]}');
  select * into r from public.conta_renta_prerentas(c, 2025) x where x.declaracion_id = d1;
  if r.resultado_cents <> -23456 or r.reglas <> 2025 or r.detalle -> 'faltan' ->> 0 <> 'la familia' then raise exception 'PRUEBA REN4 · 4: %', r; end if;
  if (select l.resultado_cents from public.conta_renta_lista(c, 2025) l where l.id = d1) is not null then raise exception 'PRUEBA REN4 · 4: la estimación sale como resultado.'; end if;
  -- «vieja» compara horas: aquí todo va en la misma transacción y now() no avanza, así que se pone la hora a mano.
  update public.conta_renta_prerenta set calculado_at = now() + interval '1 minute' where declaracion_id = d1;
  if (select x.vieja from public.conta_renta_prerentas(c, 2025) x where x.declaracion_id = d1) then raise exception 'PRUEBA REN4 · 4: recién hecha y ya vieja.'; end if;
  update public.conta_renta_prerenta set calculado_at = now() - interval '1 minute' where declaracion_id = d1;
  select jsonb_agg(jsonb_build_object('id', x.id, 'papel', x.papel, 'nombre', x.nombre, 'nacimiento', '1980-05-01')) into fam from public.conta_renta_persona x where x.declaracion_id = d1;
  perform public.conta_renta_familia_guardar(d1, 'individual', fam);
  if not (select x.vieja from public.conta_renta_prerentas(c, 2025) x where x.declaracion_id = d1) then raise exception 'PRUEBA REN4 · 4: cambia la familia y no queda vieja.'; end if;
  begin perform public.conta_renta_prerenta_guardar(gen_random_uuid(), 1, 2025, '{}'); raise exception 'PRUEBA REN4 · 4: guarda en una que no existe.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', el, true);
  begin perform public.conta_renta_prerenta_guardar(d1, 1, 2025, '{}'); raise exception 'PRUEBA REN4 · 4: guarda sin llevar Renta.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', ella, true);
  select z.id into paso from public.conta_crm_paso z join public.conta_crm_embudo e on e.id = z.embudo_id where e.account_id = c and e.clave = 'renta' and z.clave = 'presentada';
  perform public.conta_renta_presentar(d1, paso, date '2026-05-10', 100, null, 'Prueba');
  begin perform public.conta_renta_prerenta_guardar(d1, 1, 2025, '{}'); raise exception 'PRUEBA REN4 · 4: guarda en una presentada.'; exception when others then if sqlerrm not like '%ya está presentada%' then raise; end if; end;
  select z.id into paso from public.conta_crm_paso z join public.conta_crm_embudo e on e.id = z.embudo_id where e.account_id = c and e.clave = 'renta' and z.clave = 'por_pedir';
  perform public.conta_renta_mover(d1, paso);

  -- 5
  update public.conta_renta_persona set fecha_nacimiento = null where declaracion_id = d1;
  insert into public.conta_renta_dato (account_id, declaracion_id, fuente, casilla, importe_cents, origen) values (c, d1, 'trabajo', '0003', 100, 'manual');
  begin perform public.conta_renta_quitar(c, array[d1]); raise exception 'PRUEBA REN4 · 5: quita una con datos a mano.'; exception when others then if sqlerrm not like '%ya tiene datos%' then raise; end if; end;
  delete from public.conta_renta_dato where declaracion_id = d1 and origen = 'manual';
  if public.conta_renta_quitar(c, array[d1]) <> 1 then raise exception 'PRUEBA REN4 · 5: con solo los libros no se quita.'; end if;
  if exists (select 1 from public.conta_renta_prerenta where declaracion_id = d1) or exists (select 1 from public.conta_renta_declaracion where id = d1) then raise exception 'PRUEBA REN4 · 5: se quita a medias.'; end if;

  -- para 6 y 7
  j := public.conta_renta_pasar_libros(c, co, 2025, libros || pagos);
  perform public.conta_renta_prerenta_guardar((j ->> 'declaracion_id')::uuid, null, 2025, '{"porque": "otra comunidad"}');
  if has_function_privilege('anon', 'public.conta_renta_prerentas(uuid, integer)', 'execute') or has_function_privilege('anon', 'public.conta_renta_prerenta_guardar(uuid, bigint, integer, jsonb)', 'execute') then raise exception 'PRUEBA REN4 · 6: permisos de más.'; end if;
  -- (en una base sin las reglas de permisos, como la local, la tabla no se clasifica y no hay nada que mirar)
  if exists (select 1 from public.conta_acceso_recurso where recurso = 'conta_renta_prerenta' and propia) and not exists (select 1 from pg_policies where tablename = 'conta_renta_prerenta' and policyname = 'acc_limite') then raise exception 'PRUEBA REN4 · 6: la tabla nueva sin los permisos de ERP10.'; end if;
end $$;

-- 6
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
  if exists (select 1 from public.conta_renta_prerenta) then raise exception 'PRUEBA REN4 · 6: sin llevar Renta se ven pre-rentas.'; end if;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  if (select count(*) from public.conta_renta_prerenta) <> 1 then raise exception 'PRUEBA REN4 · 6: quien lleva Renta no ve la suya.'; end if;
  begin update public.conta_renta_prerenta set resultado_cents = 1; raise exception 'PRUEBA REN4 · 6: se escribe directo en la tabla.'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 7
\i supabase/vuelta-atras/20261224T0900_k3xvyw_ren4_prerentas.down.sql
do $$
begin
  if (select count(*) from public.conta_renta_declaracion where account_id = 'c01a0000-0000-4000-8000-00000000000a') <> 1 then raise exception 'PRUEBA REN4 · 7: la vuelta atrás se lleva rentas.'; end if;
  if to_regclass('public.conta_renta_prerenta') is not null or to_regprocedure('public.conta_renta_prerentas(uuid,integer)') is not null
     or pg_get_functiondef('public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb)'::regprocedure) like '%pago_cuenta%' then raise exception 'PRUEBA REN4 · 7: la vuelta atrás no deja lo de antes.'; end if;
  raise notice 'PRUEBA REN4: todo bien.';
end $$;
rollback;
