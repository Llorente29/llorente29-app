-- supabase/staging/sql/20261226_ren24_lista_para_presentar_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T0010 (REN24). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…). No llama a Hacienda.
--    1. sin el cobro hecho, o sin el visto bueno a ese resultado y modalidad no se reserva; con él sí, y una segunda vez a la vez no;
--    2. rechazada: queda apuntado el error, la renta no se mueve y se puede volver a mandar;
--    3. a medias: no reserva otra, devuelve la misma para preguntar a Hacienda;
--    4. presentada: la renta pasa a «Presentada» con su CSV y su resultado, y no se vuelve a mandar ni a cerrar. Y los permisos.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; h constant text := repeat('a', 64);
  p uuid; d uuid; v uuid; j jsonb; e1 uuid; r record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN24: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Persona Inventada Envío', '00000000T', 'manual') returning id into p;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  perform public.conta_renta_abrir(c, 2025, array[p]);
  select x.id into d from public.conta_renta_declaracion x where x.titular_party_id = p;

  -- 1. Sin el cobro, ninguna; luego uno de prueba, que se va con el ROLLBACK.
  insert into public.conta_renta_visto (account_id, declaracion_id, resultado_cents, precio_cents, modalidad, puesto_por, aprobado_at) values (c, d, -45000, 9900, 'individual', yo, now()) returning id into v;
  if to_regprocedure('public._conta_renta_cobro_estado(uuid)') is null then
    begin perform public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h); raise exception 'PRUEBA REN24 · 1: sin cobro.'; exception when invalid_parameter_value then null; end;
    create function public._conta_renta_cobro_estado(p uuid) returns text language sql as 'select coalesce(current_setting(''prueba.cobro'', true), ''por_pagar'')';
    begin perform public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h); raise exception 'PRUEBA REN24 · 1: sin pagar.'; exception when invalid_parameter_value then null; end;
    perform set_config('prueba.cobro', 'pagada', true);
  end if;
  update public.conta_renta_visto set aprobado_at = null where id = v;
  begin perform public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h); raise exception 'PRUEBA REN24 · 1: sin visto.'; exception when invalid_parameter_value then null; end;
  update public.conta_renta_visto set aprobado_at = now() where id = v;
  begin perform public.conta_renta_envio_abrir(d, yo, -45001, 'individual', h); raise exception 'PRUEBA REN24 · 1: otro resultado.'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_renta_envio_abrir(d, yo, -45000, 'conjunta', h); raise exception 'PRUEBA REN24 · 1: otra modalidad.'; exception when invalid_parameter_value then null; end;
  j := public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h); e1 := (j ->> 'id')::uuid;
  if (j ->> 'pendiente')::boolean or j ->> 'nif' <> '00000000T' or (j ->> 'ejercicio')::int <> 2025 then raise exception 'PRUEBA REN24 · 1: %', j; end if;
  begin perform public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h); raise exception 'PRUEBA REN24 · 1: dos a la vez.'; exception when lock_not_available then null; end;

  -- 2
  perform public.conta_renta_envio_cerrar(e1, 'rechazada', null, '[{"codigo": "E254", "texto": "No cuadra"}]');
  if (select x.estado from public.conta_renta_declaracion x where x.id = d) = 'presentada' then raise exception 'PRUEBA REN24 · 2: se ha movido.'; end if;
  if (select x.errores #>> '{0,codigo}' from public.conta_renta_envios(c, 2025) x where x.declaracion_id = d) <> 'E254' then raise exception 'PRUEBA REN24 · 2: el error.'; end if;

  -- 3
  e1 := (public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h) ->> 'id')::uuid;
  perform public.conta_renta_envio_cerrar(e1, 'sin_saber');
  j := public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h);
  if not (j ->> 'pendiente')::boolean or (j ->> 'id')::uuid <> e1 then raise exception 'PRUEBA REN24 · 3: %', j; end if;

  -- 4
  perform public.conta_renta_envio_cerrar(e1, 'presentada', 'ABCD1234EFGH5678');
  select x.estado, x.resultado_cents n, x.justificante t, s.clave k into r from public.conta_renta_declaracion x join public.conta_crm_registro g on g.id = x.crm_registro_id join public.conta_crm_paso s on s.id = g.paso_id where x.id = d;
  if r.estado <> 'presentada' or r.n <> -45000 or r.t <> 'ABCD1234EFGH5678' or r.k <> 'presentada' then raise exception 'PRUEBA REN24 · 4: %', r; end if;
  begin perform public.conta_renta_envio_abrir(d, yo, -45000, 'individual', h); raise exception 'PRUEBA REN24 · 4: otra vez.'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_renta_envio_cerrar(e1, 'rechazada'); raise exception 'PRUEBA REN24 · 4: reabre.'; exception when invalid_parameter_value then null; end;
  -- Su enlace: pide la clave, y con ella enseña el justificante. Nada más.
  insert into public.conta_renta_enlace (account_id, declaracion_id, token, caduca_at) values (c, d, repeat('b', 32), now() + interval '1 day');
  if public.conta_renta_enlace_entrar(repeat('b', 32)) ->> 'estado' <> 'pide_clave' then raise exception 'PRUEBA REN24 · 4: su enlace no pide la clave.'; end if;
  j := public.conta_renta_enlace_entrar(repeat('b', 32), '000T');
  if j ->> 'estado' <> 'presentada' or j ->> 'csv' <> 'ABCD1234EFGH5678' or (j ->> 'resultado_cents')::int <> -45000 or j ? 'enlace' or j ? 'papeles' then raise exception 'PRUEBA REN24 · 4: su enlace %', j; end if;
  if has_function_privilege('authenticated', 'public.conta_renta_envio_cerrar(uuid,text,text,jsonb,text)', 'execute') or has_function_privilege('authenticated', 'public.conta_renta_envio_abrir(uuid,uuid,bigint,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_renta_envio', 'select') or has_function_privilege('anon', 'public.conta_renta_envios(uuid,integer)', 'execute') then raise exception 'PRUEBA REN24 · 4: permisos.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform * from public.conta_renta_envios(c, 2025); raise exception 'PRUEBA REN24 · 4: otro lee.'; exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA REN24: bien.';
end $$;
rollback;
