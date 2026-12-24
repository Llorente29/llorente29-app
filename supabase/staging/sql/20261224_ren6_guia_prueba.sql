-- supabase/staging/sql/20261224_ren6_guia_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T1000 (REN6). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. quien no lleva Renta ni lee ni confirma;
--    2. confirmar: cuenta las que cambian, repetir no cambia, quitar vuelve a potencial; una de otra cuenta o inventada, no;
--    3. confirmar no marca la pre-renta como vieja;
--    4. lo que se sabe: nacimiento de la ficha (una fecha imposible no rompe), provincia, cónyuge, sociedades, año anterior y origen de los datos;
--    5. el nacimiento de la ficha, sensible: a quien lleva Renta y no ve los sensibles no le sale;
--    7. a quién se le facturó: por la palabra «renta» en sus líneas, el último año; un abono, una sociedad o «rentabilidad», no; sin ficha, cliente nulo;
--    8. la del año anterior guardada (REN5) sale en «conocidos» y en «lo que se sabe»; si hay una hecha en Sumied, manda esa;
--    6. nadie con sesión escribe directo en la tabla; la vuelta atrás, con datos.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ella text; el text; p1 uuid; p2 uuid; s uuid; d1 uuid; d0 uuid; r record; n int; per uuid; emp uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_renta_declaracion where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  delete from public.conta_crm_persona_area where account_id = c and area = 'renta';
  insert into public.party (account_id, name, tax_id, source) values (c, 'Ana Prueba Guía', '00000000T', 'manual') returning id into p1;
  insert into public.party (account_id, name, source) values (c, 'Marta Prueba Guía', 'manual') returning id into p2;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Sociedad Inventada Guía SL', 'B00000000', 'manual') returning id into s;

  -- 1
  perform set_config('request.jwt.claims', el, true);
  begin perform * from public.conta_renta_sabe(c, 2025); raise exception 'PRUEBA REN6 · 1: lee.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;
  begin perform * from public.conta_renta_conocidos(c, 2025); raise exception 'PRUEBA REN6 · 1: lee las facturadas.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;
  begin perform public.conta_renta_confirmar(c, array[gen_random_uuid()], true); raise exception 'PRUEBA REN6 · 1: confirma.'; exception when others then if sqlerrm not like '%no llevas Renta%' then raise; end if; end;

  -- 2
  perform set_config('request.jwt.claims', ella, true);
  d1 := (public.conta_renta_abrir(c, 2025, array[p1]) -> 'abiertas' ->> 0)::uuid;
  d0 := (public.conta_renta_abrir(c, 2024, array[p1]) -> 'abiertas' ->> 0)::uuid;
  update public.conta_renta_declaracion set estado = 'presentada', resultado_cents = -31240, modalidad = 'conjunta' where id = d0;
  if (select x.confirmada_at from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1) is not null then raise exception 'PRUEBA REN6 · 2: nace confirmada.'; end if;
  perform public.conta_renta_prerenta_guardar(d1, -5000, 2025, '{}'::jsonb);
  n := public.conta_renta_confirmar(c, array[d1, d1], true);
  if n <> 1 or public.conta_renta_confirmar(c, array[d1], true) <> 0 then raise exception 'PRUEBA REN6 · 2: confirmar cuenta mal: %', n; end if;
  if (select x.confirmada_at from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1) is null then raise exception 'PRUEBA REN6 · 2: no queda confirmada.'; end if;
  begin perform public.conta_renta_confirmar(c, array[d1, gen_random_uuid()], true); raise exception 'PRUEBA REN6 · 2: confirma una que no es suya.'; exception when others then if sqlerrm not like '%no es de este despacho%' then raise; end if; end;
  begin perform public.conta_renta_confirmar(c, '{}', true); raise exception 'PRUEBA REN6 · 2: confirma ninguna.'; exception when others then if sqlerrm not like '%elige al menos%' then raise; end if; end;

  -- 3
  if (select x.vieja from public.conta_renta_prerentas(c, 2025) x where x.declaracion_id = d1) then raise exception 'PRUEBA REN6 · 3: confirmar deja vieja la pre-renta.'; end if;
  n := public.conta_renta_confirmar(c, array[d1], false);
  if n <> 1 or exists (select 1 from public.conta_renta_confirmada x where x.declaracion_id = d1) then raise exception 'PRUEBA REN6 · 3: no se quita.'; end if;

  -- 4
  insert into public.conta_crm_cliente_dato (party_id, account_id, datos) values (p1, c, '{"fecha_nacimiento": "1980-02-30"}');
  if (select x.nacimiento_ficha from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1) is not null then raise exception 'PRUEBA REN6 · 4: una fecha imposible.'; end if;
  update public.conta_crm_cliente_dato set datos = '{"fecha_nacimiento": "1980-05-31"}' where party_id = p1;
  insert into public.customer_fiscal (party_id, account_id, fiscal_postal_code, fiscal_province) values (p1, c, '28002', 'Madrid')
    on conflict (party_id) do update set fiscal_postal_code = excluded.fiscal_postal_code, fiscal_province = excluded.fiscal_province;
  insert into public.conta_crm_relacion (account_id, party_id, con_party, papel) values (c, p2, p1, 'conyuge');
  insert into public.conta_crm_relacion (account_id, party_id, con_party, papel, porcentaje) values (c, s, p1, 'socio', 50);
  insert into public.conta_renta_dato (account_id, declaracion_id, fuente, casilla, importe_cents, origen) values (c, d1, 'actividad', '0171', 100, 'sumied'), (c, d1, 'trabajo', '0003', 100, 'manual');
  select * into r from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1;
  if r.nacimiento is not null or r.nacimiento_ficha <> '1980-05-31' or r.provincia <> 'Madrid' or r.codigo_postal <> '28002' or r.conyuges <> array['Marta Prueba Guía']
     or r.sociedades -> 0 ->> 'papel' <> 'socio' or jsonb_array_length(r.sociedades) <> 1 or (r.ano_antes ->> 'resultado_cents')::int <> -31240 or r.ano_antes ->> 'modalidad' <> 'conjunta'
     or r.origenes <> '{"sumied": 1, "manual": 1}'::jsonb or r.apoderado then raise exception 'PRUEBA REN6 · 4: %', r; end if;
  insert into public.conta_cyn_apoderamiento (account_id, party_id, organismo, para) values (c, p1, 'aeat', 'tramites');
  if not (select x.apoderado from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1) then raise exception 'PRUEBA REN6 · 4: el apoderamiento.'; end if;

  -- 5
  insert into public.conta_crm_persona (account_id, user_id, nombre) select c, otro, 'Otro Inventado' where not exists (select 1 from public.conta_crm_persona x where x.account_id = c and x.user_id = otro and x.baja_at is null);
  select x.id into per from public.conta_crm_persona x where x.account_id = c and x.user_id = otro and x.baja_at is null limit 1;
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel) values (c, per, 'renta', 'miembro');
  perform set_config('request.jwt.claims', el, true);
  if not public._conta_crm_ve_sensibles(c) then
    select * into r from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1;
    if r.declaracion_id is null or r.nacimiento_ficha is not null then raise exception 'PRUEBA REN6 · 5: ve el nacimiento de la ficha.'; end if;
  else raise notice 'PRUEBA REN6 · 5: este usuario ve los sensibles; no se puede probar aquí.';
  end if;

  -- 7
  perform set_config('request.jwt.claims', ella, true);
  select x.id into emp from public.company x where x.account_id = c limit 1;
  delete from public.conta_cegid_factura where account_id = c;
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, nombre_fiscal, nif, total, lineas) values
    (emp, c, 2024, 'A', 1, 'Ana', '00000000-T', 60, '[{"tituloConcepto": "Declaración de la Renta 2023"}]'), (emp, c, 2025, 'A', 2, 'Ana', '00000000T', 60, '[{"tituloConcepto": "RENTA 2024"}]'),
    (emp, c, 2025, 'A', 3, 'Luis Sin Ficha', 'X0000000T', 60, '[{"texto": "Rentas 2024"}]'), (emp, c, 2025, 'A', 4, 'Un Abono', '00000001R', -60, '[{"texto": "Renta"}]'),
    (emp, c, 2025, 'A', 5, 'Una Sociedad SL', 'B00000000', 60, '[{"texto": "Renta"}]'), (emp, c, 2025, 'A', 6, 'Otro', '00000002W', 60, '[{"texto": "Informe de rentabilidad"}]'),
    (emp, c, 2023, 'A', 7, 'Muy Antiguo', '00000003A', 60, '[{"texto": "Renta"}]');
  if (select jsonb_agg(jsonb_build_array(x.cliente, x.nombre, x.factura, x.anterior) order by x.nombre) from public.conta_renta_conocidos(c, 2025) x)
     <> jsonb_build_array(jsonb_build_array(p1, 'Ana Prueba Guía', 2025, null), jsonb_build_array(null, 'Luis Sin Ficha', 2025, null)) then
    raise exception 'PRUEBA REN6 · 7: %', (select jsonb_agg(to_jsonb(x)) from public.conta_renta_conocidos(c, 2025) x); end if;

  -- 8
  insert into public.conta_renta_anterior (account_id, nif, ejercicio, nombre, resultado_cents, datos) values
    (c, '00000000T', 2024, 'Ana', -100, '{"modalidad": "individual", "casas": [{}, {}]}'), (c, '00000004G', 2024, 'Eva Solo Bitrix', 2500, '{"modalidad": "conjunta"}'), (c, '00000005M', 2023, 'Otro Año', 1, '{}');
  if (select jsonb_agg(jsonb_build_array(x.nombre, x.factura, x.anterior ->> 'resultado_cents', x.anterior ->> 'casas') order by x.nombre) from public.conta_renta_conocidos(c, 2025) x)
     <> '[["Ana Prueba Guía", 2025, "-100", "2"], ["Eva Solo Bitrix", null, "2500", "0"], ["Luis Sin Ficha", 2025, null, null]]'::jsonb then
    raise exception 'PRUEBA REN6 · 8: %', (select jsonb_agg(to_jsonb(x)) from public.conta_renta_conocidos(c, 2025) x); end if;
  if (select x.ano_antes ->> 'resultado_cents' from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1) <> '-31240' then raise exception 'PRUEBA REN6 · 8: manda la hecha en Sumied.'; end if;
  delete from public.conta_renta_declaracion where id = d0;
  if (select x.ano_antes ->> 'casas' from public.conta_renta_sabe(c, 2025) x where x.declaracion_id = d1) <> '2' then raise exception 'PRUEBA REN6 · 8: no sale la guardada.'; end if;

  -- 6
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_renta_confirmar(c, array[d1], true);
  set local role authenticated;
  if (select count(*) from public.conta_renta_confirmada) <> 1 then raise exception 'PRUEBA REN6 · 6: la RLS no deja leer lo suyo.'; end if;
  begin insert into public.conta_renta_confirmada (declaracion_id, account_id) values (d1, c); raise exception 'PRUEBA REN6 · 6: escribe directo.'; exception when insufficient_privilege then null; end;
  reset role;
  raise notice 'PRUEBA REN6: todo bien.';
end $$;
\i supabase/vuelta-atras/20261224T1000_19mokp_ren6_guia.down.sql
do $$ begin if to_regclass('public.conta_renta_confirmada') is not null or to_regprocedure('public.conta_renta_sabe(uuid,integer)') is not null then raise exception 'PRUEBA REN6 · 6: la vuelta atrás deja algo.'; end if; end $$;
rollback;
