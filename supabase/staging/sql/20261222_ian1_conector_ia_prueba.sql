-- supabase/staging/sql/20261222_ian1_conector_ia_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de IAN1 (20261222T0030_ian1_conector_ia): el conector de la IA. Todo en una
-- transacción con ROLLBACK y con datos inventados. Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Apagado de fábrica: nadie da permiso. Solo un administrador lo enciende.
--   2 · Permiso, código y llaves: el código vale una vez y con su PKCE y su vuelta; la llave de refresco, una vez.
--   3 · Un código o un refresco copiados cortan el permiso. Cortar y apagar cierran al momento. Una baja, también.
--   4 · El tope del día y el rastro.
--   5 · Las tres consultas, con la sesión de la persona: su cliente y su deuda; B no ve nada de A; sin sesión, nada.
--   6 · Lo de dentro (tablas y funciones conta_conector_*) no lo toca ninguna persona con su sesión.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IAN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_conector_entrar(text)') is null then raise exception 'PRUEBA IAN1 · 0: falta la 0030 delante.'; end if;
end $$;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
        b constant uuid := (select account_id from public.user_profiles where user_id = 'c01b0000-0000-4000-8000-0000000000b1' and active order by created_at limit 1);
        ub constant uuid := 'c01b0000-0000-4000-8000-0000000000b1';
        vuelta constant text := 'https://claude.ai/api/mcp/auth_callback'; reto constant text := repeat('r', 43);
        app uuid; otra uuid; p uuid; q uuid; j jsonb; n integer; v_e text;
        h1 constant text := repeat('1', 64); h2 constant text := repeat('2', 64); h3 constant text := repeat('3', 64); h4 constant text := repeat('4', 64);
        h5 constant text := repeat('5', 64); h6 constant text := repeat('6', 64); h7 constant text := repeat('7', 64); h8 constant text := repeat('8', 64);
begin
  -- 1 · apagado
  delete from public.conta_conector_ajuste where account_id in (a, b);
  app := public.conta_conector_registrar('Claude', array[vuelta]);
  otra := public.conta_conector_registrar('Otra', array[vuelta]);
  begin perform public.conta_conector_autorizar(ua, a, app, vuelta, reto, h1); raise exception 'PRUEBA IAN1 · 1: ¡da permiso con el despacho apagado!';
  exception when insufficient_privilege then get stacked diagnostics v_e = message_text; end;
  if v_e not like '%no tiene encendida%' then raise exception 'PRUEBA IAN1 · 1: no dice por qué: %', v_e; end if;
  begin perform public.conta_conector_encender(ub, a, true); raise exception 'PRUEBA IAN1 · 1: ¡B enciende el despacho de A!'; exception when insufficient_privilege then null; end;
  perform public.conta_conector_encender(ua, a, true);
  if not (public.conta_conector_estado(ua, a) ->> 'activo')::boolean then raise exception 'PRUEBA IAN1 · 1: no queda encendido'; end if;
  begin perform public.conta_conector_estado(ub, a); raise exception 'PRUEBA IAN1 · 1: ¡B lee el estado de A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_conector_autorizar(ub, a, app, vuelta, reto, h1); raise exception 'PRUEBA IAN1 · 1: ¡B da permiso en A!'; exception when insufficient_privilege then null; end;

  -- 2 · permiso, código y llaves
  begin perform public.conta_conector_autorizar(ua, a, app, 'https://ejemplo.invalid/', reto, h1); raise exception 'PRUEBA IAN1 · 2: ¡vale una vuelta que no está dada de alta!'; exception when invalid_parameter_value then null; end;
  p := public.conta_conector_autorizar(ua, a, app, vuelta, reto, h1);
  if public.conta_conector_canjear(app, h1, vuelta, repeat('x', 43), h2, h3) then raise exception 'PRUEBA IAN1 · 2: ¡canjea sin su PKCE!'; end if;
  if public.conta_conector_canjear(otra, h1, vuelta, reto, h2, h3) then raise exception 'PRUEBA IAN1 · 2: ¡canjea otra aplicación!'; end if;
  if not public.conta_conector_canjear(app, h1, vuelta, reto, h2, h3) then raise exception 'PRUEBA IAN1 · 2: no canjea el código bueno'; end if;
  j := public.conta_conector_entrar(h2);
  if j ->> 'persona' <> ua::text or j ->> 'cuenta' <> a::text or j ->> 'porque_no' is not null then raise exception 'PRUEBA IAN1 · 2: la llave no es de quien es: %', j; end if;
  if public.conta_conector_entrar(h3) is not null then raise exception 'PRUEBA IAN1 · 2: ¡la llave de refresco sirve para preguntar!'; end if;
  if jsonb_array_length(public.conta_conector_estado(ua, a) -> 'conexiones') <> 1 then raise exception 'PRUEBA IAN1 · 2: la conexión no sale en la pantalla'; end if;
  if not public.conta_conector_renovar(app, h3, h4, h5) then raise exception 'PRUEBA IAN1 · 2: no renueva'; end if;
  if not public.conta_conector_renovar(app, h3, h6, h7) then raise exception 'PRUEBA IAN1 · 2: el reintento seguido de la IA no se atiende'; end if;

  -- 4 · el tope y el rastro
  n := public.conta_conector_apuntar(p, 'buscar_cliente', null)::integer;
  perform public.conta_conector_resultado(n, true, 3);
  if not exists (select 1 from public.conta_conector_peticion where id = n and account_id = a and user_id = ua and ok and filas = 3) then raise exception 'PRUEBA IAN1 · 4: no queda el rastro'; end if;
  insert into public.conta_conector_peticion (account_id, user_id, permiso_id, consulta) select a, ua, p, 'buscar_cliente' from generate_series(1, public.conta_conector_tope() - 1);
  if public.conta_conector_apuntar(p, 'buscar_cliente', null) is not null then raise exception 'PRUEBA IAN1 · 4: ¡pasa del tope!'; end if;

  -- 3 · copias, cortes y bajas
  update public.conta_conector_llave set usada_at = now() - interval '5 minutes' where huella = h3;
  if public.conta_conector_renovar(app, h3, h8, repeat('9', 64)) then raise exception 'PRUEBA IAN1 · 3: ¡un refresco copiado vale!'; end if;
  if public.conta_conector_entrar(h4) is not null then raise exception 'PRUEBA IAN1 · 3: el refresco copiado no corta el permiso'; end if;
  p := public.conta_conector_autorizar(ua, a, app, vuelta, reto, repeat('a', 64));
  perform public.conta_conector_canjear(app, repeat('a', 64), vuelta, reto, repeat('b', 64), repeat('c', 64));
  if public.conta_conector_canjear(app, repeat('a', 64), vuelta, reto, repeat('d', 64), repeat('e', 64)) then raise exception 'PRUEBA IAN1 · 3: ¡el código vale dos veces!'; end if;
  if public.conta_conector_entrar(repeat('b', 64)) is not null then raise exception 'PRUEBA IAN1 · 3: el código copiado no corta el permiso'; end if;
  p := public.conta_conector_autorizar(ua, a, app, vuelta, reto, repeat('f', 64));
  perform public.conta_conector_canjear(app, repeat('f', 64), vuelta, reto, repeat('0', 64), '01' || repeat('0', 62));
  if public.conta_conector_cortar(ub, a, p) then raise exception 'PRUEBA IAN1 · 3: ¡B corta la conexión de A!'; end if;
  update public.user_profiles set active = false where user_id = ua and account_id = a;
  if public.conta_conector_entrar(repeat('0', 64)) ->> 'porque_no' is null then raise exception 'PRUEBA IAN1 · 3: ¡quien ya no está en el despacho sigue entrando!'; end if;
  update public.user_profiles set active = true where user_id = ua and account_id = a;
  if public.conta_conector_encender(ua, a, false) <> 1 then raise exception 'PRUEBA IAN1 · 3: apagar no corta la conexión'; end if;
  if public.conta_conector_entrar(repeat('0', 64)) is not null then raise exception 'PRUEBA IAN1 · 3: ¡apagado, sigue entrando!'; end if;

  -- Los datos de las consultas
  insert into public.party (id, account_id, name, source) values
    ('1a010000-0000-4000-8000-000000000001', a, 'Peluquería Inventada IAN1 SL', 'manual'),
    ('1a010000-0000-4000-8000-000000000002', a, 'Proveedor Inventado IAN1 SL', 'manual');
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque) values ('1a010000-0000-4000-8000-000000000001', a, 'activo', 'tiene cuota');
  insert into public.conta_deuda_anterior (account_id, company_id, party_id, concepto, origen, cent, creado_por_nombre)
  values (a, (select id from public.company where account_id = a order by id limit 1), '1a010000-0000-4000-8000-000000000001', 'Cuota inventada IAN1', date '2026-06-01', 12345, 'Prueba IAN1');
  update public.user_active_account set account_id = a where user_id = ua;
end $$;

-- 5 · Con la sesión de la persona
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c constant uuid := '1a010000-0000-4000-8000-000000000001'; j jsonb; t text;
begin
  j := public.conta_crm_conector_buscar(a, 'peluqueria IAN1');
  if (j ->> 'total')::int <> 1 or j -> 'clientes' -> 0 ->> 'id' <> c::text then raise exception 'PRUEBA IAN1 · 5: no encuentra al cliente (sin tilde): %', j; end if;
  if (public.conta_crm_conector_buscar(a, 'Proveedor Inventado IAN1') ->> 'total')::int <> 0 then raise exception 'PRUEBA IAN1 · 5: sale quien no es cliente'; end if;
  begin perform public.conta_crm_conector_buscar(a, ' - '); raise exception 'PRUEBA IAN1 · 5: ¡una búsqueda vacía saca la lista!'; exception when invalid_parameter_value then null; end;
  if public.conta_crm_conector_ficha(a, c) ->> 'cliente' <> 'Peluquería Inventada IAN1 SL' then raise exception 'PRUEBA IAN1 · 5: la ficha no es la suya'; end if;
  j := public.conta_cobro_conector_deuda(a, c);
  if jsonb_array_length(j -> 'empresas') <> 1 or jsonb_array_length(j -> 'empresas' -> 0 -> 'cuotas') <> 1 or (j -> 'empresas' -> 0 -> 'cuotas' -> 0 ->> 'cent')::int <> 12345 then
    raise exception 'PRUEBA IAN1 · 5: la deuda no es la suya: %', left(j::text, 600); end if;
  -- 6 · lo de dentro, cerrado
  foreach t in array array['ajuste', 'cliente', 'permiso', 'codigo', 'llave', 'peticion'] loop
    begin execute format('select 1 from public.conta_conector_%s', t); raise exception 'PRUEBA IAN1 · 6: ¡una persona lee conta_conector_%!', t; exception when insufficient_privilege then null; end;
  end loop;
  begin perform public.conta_conector_encender(auth.uid(), a, true); raise exception 'PRUEBA IAN1 · 6: ¡una persona llama a lo de dentro!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('folvy.cuenta_activa', '', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c constant uuid := '1a010000-0000-4000-8000-000000000001';
begin
  begin perform public.conta_crm_conector_buscar(a, 'Peluquería'); raise exception 'PRUEBA IAN1 · 5: ¡B busca en A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_conector_ficha(a, c); raise exception 'PRUEBA IAN1 · 5: ¡B lee la ficha de A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cobro_conector_deuda(a, c); raise exception 'PRUEBA IAN1 · 5: ¡B lee la deuda de A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cobro_conector_deuda(public._cuenta_activa(), c); raise exception 'PRUEBA IAN1 · 5: ¡B lee la deuda del cliente de A desde su cuenta!'; exception when no_data_found then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_conector_buscar(uuid,text)', 'execute') or has_function_privilege('anon', 'public.conta_cobro_conector_deuda(uuid,uuid)', 'execute') then
    raise exception 'PRUEBA IAN1 · 6: ¡sin sesión se puede preguntar!'; end if;
  raise notice 'PRUEBA IAN1 EN VERDE';
end $$;
rollback;
