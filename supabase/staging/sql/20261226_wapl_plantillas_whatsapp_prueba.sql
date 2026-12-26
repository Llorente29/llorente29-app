-- supabase/staging/sql/20261226_wapl_plantillas_whatsapp_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1720 y la 1725 (WAPL, escribir primero por WhatsApp). Todo en ROLLBACK, con cuentas suyas. Nombra lo que cambia:
-- public._conta_crm_canal_ficha. No habla con Meta: lo que contesta Meta lo pone la prueba.
--    1. quién prepara plantillas y qué texto no vale (hueco mal escrito, al final, dos seguidos o sin ejemplo);
--    2. una sin aprobar no se manda; aprobada, sale rellena, con sus huecos en orden, a una ficha sin conversación; dos veces seguidas, no;
--    3. texto libre: fuera de las 24 horas, no; dentro, sí;
--    4. a un cliente del despacho: su conversación es suya, contesta y no nace un prospecto, y lo hablado queda en su historial; un
--       desconocido que escribe sigue abriendo su prospecto;
--    5. lo que falta en la lista entera de Meta deja de estar; un aviso suelto cambia el estado; otra cuenta y las del servidor, cerradas;
--    6. la vuelta atrás, con esos datos: se van la tabla y las funciones, las conversaciones se quedan, y vuelve la ficha de antes.
begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA WAPL: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-00000000a1b1', 'Cuenta de prueba WAPL', 'prueba-wapl'), ('cf000000-0000-4000-8000-00000000a1b2', 'Otra cuenta WAPL', 'prueba-wapl-otra');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-00000000a1c1', 'admin.wapl@despacho.example.com'), ('cf000000-0000-4000-8000-00000000a1c2', 'trabajo.wapl@despacho.example.com'),
  ('cf000000-0000-4000-8000-00000000a1c3', 'ajena.wapl@otro.example.com');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  ('cf000000-0000-4000-8000-00000000a1c1', 'cf000000-0000-4000-8000-00000000a1b1', 'admin', true, 'Admin Inventada'),
  ('cf000000-0000-4000-8000-00000000a1c2', 'cf000000-0000-4000-8000-00000000a1b1', 'worker', true, 'Trabajo Inventado'),
  ('cf000000-0000-4000-8000-00000000a1c3', 'cf000000-0000-4000-8000-00000000a1b2', 'admin', true, 'Ajena');
insert into public.party (id, account_id, name) values ('cf000000-0000-4000-8000-00000000a1d1', 'cf000000-0000-4000-8000-00000000a1b1', 'Cliente Inventado WAPL');
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-00000000a1b1', 'prospecto', 'Prospecto', 'Prospectos');
insert into public.conta_crm_canal_wa (account_id, phone_number_id, waba_id, numero_visible, estado) values ('cf000000-0000-4000-8000-00000000a1b1', '900000000000171', '900000000000170', '+34 600 00 01 71', 'conectado');

do $$
declare
  a constant uuid := 'cf000000-0000-4000-8000-00000000a1b1'; cli constant uuid := 'cf000000-0000-4000-8000-00000000a1d1';
  jefa constant text := '{"sub":"cf000000-0000-4000-8000-00000000a1c1","role":"authenticated"}';
  peon constant text := '{"sub":"cf000000-0000-4000-8000-00000000a1c2","role":"authenticated"}';
  ajena constant text := '{"sub":"cf000000-0000-4000-8000-00000000a1c3","role":"authenticated"}';
  servidor constant text := '{"role":"service_role"}';
  f uuid; pl uuid; pl2 uuid; j jsonb; m record; c record; n int; x text;
begin
  f := public.conta_crm_crear_registro(a, 'prospecto', '{"titulo": "Ficha WAPL", "telefono": "600 000 172"}', 'prueba');

  -- 1
  perform set_config('request.jwt.claims', peon, true);
  begin perform public.conta_crm_wa_plantilla_guardar(a, '{"titulo":"x","texto":"Hola"}'); raise exception 'PRUEBA · 1: un trabajador prepara plantillas.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jefa, true);
  foreach x in array array['Hola {{Nombre}}, te escribo', 'Hola, soy {{quien}}.', '{{nombre}}, hola', 'Hola {{nombre}} {{quien}} de aquí', 'Hola {{nombre}, sigue', 'Hola {{nombre}}, sin ejemplo'] loop
    begin
      perform public.conta_crm_wa_plantilla_guardar(a, jsonb_build_object('titulo', 'Mala', 'texto', x, 'ejemplos', case when x like '%sin ejemplo' then '{}'::jsonb else '{"nombre":"Ana","quien":"Luis"}' end));
      raise exception 'PRUEBA · 1: ha pasado «%».', x;
    exception when sqlstate '22023' then null; end;
  end loop;
  pl := public.conta_crm_wa_plantilla_guardar(a, '{"titulo":"Pedir documentación","categoria":"utilidad","texto":"Hola {{nombre}}, soy {{quien}}. {{nombre}}, nos falta: {{que_falta}}. Gracias.","ejemplos":{"nombre":"Ana","quien":"Luis","que_falta":"el DNI"}}');
  select * into m from public.conta_crm_canal_wa_plantilla where id = pl;
  if m.nombre !~ '^pedir_documentacion_[0-9a-f]{6}$' or m.estado <> 'borrador' or (select string_agg(h ->> 'clave', ',' order by o) from jsonb_array_elements(m.huecos) with ordinality u(h, o)) <> 'nombre,quien,que_falta' then
    raise exception 'PRUEBA · 1: %', row_to_json(m); end if;

  -- 2
  begin perform public.conta_crm_wa_escribir(jsonb_build_object('registro', f, 'plantilla', pl, 'valores', '{"nombre":"Ana","quien":"Luis","que_falta":"el DNI"}'::jsonb)); raise exception 'PRUEBA · 2: sale un borrador.';
  exception when sqlstate '22023' then if sqlerrm not like '%no está aprobada%' then raise; end if; end;
  perform set_config('request.jwt.claims', servidor, true);
  perform public.conta_crm_canal_wa_plantillas_apuntar(a, '900000000000170', jsonb_build_array(jsonb_build_object('meta_id', '71', 'nombre', m.nombre, 'idioma', 'es', 'categoria', 'utilidad', 'estado', 'aprobada',
    'texto', m.texto, 'huecos', m.huecos), '{"meta_id":"72","nombre":"aviso_viejo","idioma":"es","categoria":"utilidad","estado":"aprobada","texto":"Hola {{1}}, hay novedades.","huecos":[{"clave":"1","ejemplo":"Ana"}],"posicional":true}'::jsonb), true);
  if (select count(*) from public.conta_crm_canal_wa_plantilla where account_id = a) <> 2 or (select estado from public.conta_crm_canal_wa_plantilla where id = pl) <> 'aprobada' then raise exception 'PRUEBA · 2: no se apunta lo de Meta.'; end if;
  select id into pl2 from public.conta_crm_canal_wa_plantilla where account_id = a and nombre = 'aviso_viejo';
  perform set_config('request.jwt.claims', peon, true);
  begin perform public.conta_crm_wa_escribir(jsonb_build_object('registro', f, 'plantilla', pl, 'valores', '{"nombre":"Ana","quien":" ","que_falta":"el DNI"}'::jsonb)); raise exception 'PRUEBA · 2: sale con un hueco vacío.';
  exception when sqlstate '22023' then if sqlerrm not like 'Falta rellenar%' then raise; end if; end;
  j := public.conta_crm_wa_escribir(jsonb_build_object('registro', f, 'plantilla', pl, 'valores', jsonb_build_object('nombre', 'Ana', 'quien', 'Luis', 'que_falta', E'el DNI\n  y la  nómina')));
  select * into m from public.conta_crm_canal_mensaje where id = (j ->> 'mensaje')::uuid;
  if j ->> 'contacto' <> '34600000172' or m.texto <> 'Hola Ana, soy Luis. Ana, nos falta: el DNI y la nómina. Gracias.' or m.estado <> 'pendiente' or m.tipo <> 'plantilla'
     or m.plantilla -> 'variables' <> '["Ana","Luis","el DNI y la nómina"]' or m.plantilla -> 'claves' <> '["nombre","quien","que_falta"]' then raise exception 'PRUEBA · 2: % %', j, row_to_json(m); end if;
  if (select registro_id from public.conta_crm_canal_conversacion where id = m.conversacion_id) is distinct from f then raise exception 'PRUEBA · 2: la conversación no es de la ficha.'; end if;
  begin perform public.conta_crm_wa_escribir(jsonb_build_object('conversacion', m.conversacion_id, 'plantilla', pl, 'valores', '{"nombre":"Ana","quien":"Luis","que_falta":"el DNI y la nómina"}'::jsonb)); raise exception 'PRUEBA · 2: sale dos veces.';
  exception when sqlstate '22023' then if sqlerrm not like 'Ese mismo mensaje%' then raise; end if; end;
  j := public.conta_crm_wa_escribir(jsonb_build_object('conversacion', m.conversacion_id, 'plantilla', pl2, 'valores', '{"1":"Ana"}'::jsonb));
  if (select plantilla ? 'claves' from public.conta_crm_canal_mensaje where id = (j ->> 'mensaje')::uuid) then raise exception 'PRUEBA · 2: una numerada lleva nombres.'; end if;

  -- 3
  begin perform public.conta_crm_wa_escribir(jsonb_build_object('registro', f, 'texto', 'Hola')); raise exception 'PRUEBA · 3: texto libre sin ventana.'; exception when sqlstate '22023' then if sqlerrm not like 'Han pasado%' then raise; end if; end;
  update public.conta_crm_canal_conversacion set ultima_entrada_at = now() - interval '1 hour' where id = m.conversacion_id;
  perform public.conta_crm_wa_escribir(jsonb_build_object('registro', f, 'texto', 'Hola'));

  -- 4
  j := public.conta_crm_wa_escribir(jsonb_build_object('cuenta', a, 'party', cli, 'telefono', '+34 600 000 173', 'plantilla', pl2, 'valores', '{"1":"Eva"}'::jsonb));
  select * into c from public.conta_crm_canal_conversacion where id = (j ->> 'conversacion')::uuid;
  if c.cliente_party_id is distinct from cli or c.registro_id is not null or c.cliente_nombre <> 'Cliente Inventado WAPL' or c.contacto <> '34600000173' then raise exception 'PRUEBA · 4: %', row_to_json(c); end if;
  perform set_config('request.jwt.claims', servidor, true);
  perform public.conta_crm_canal_wa_resultado((j ->> 'mensaje')::uuid, 'wamid.wapl.1');
  perform public.conta_crm_canal_wa_resultado((j ->> 'mensaje')::uuid, 'wamid.wapl.1');
  select count(*) into n from public.conta_crm_registro where account_id = a;
  perform public.conta_crm_canal_wa_apuntar(null, jsonb_build_array(jsonb_build_object('phoneNumberId', '900000000000171', 'de', '34600000173', 'nombre', 'Eva', 'wamid', 'wamid.wapl.2', 'ts', now(), 'tipo', 'text', 'texto', 'Vale, gracias')), '[]');
  if (select count(*) from public.conta_crm_registro where account_id = a) <> n then raise exception 'PRUEBA · 4: un cliente que contesta abre un prospecto.'; end if;
  if (select string_agg(texto, ' | ' order by texto) from public.conta_crm_cliente_nota where party_id = cli) <> 'WhatsApp enviado al +34600000173: Hola Eva, hay novedades. | WhatsApp recibido del +34600000173: Vale, gracias' then
    raise exception 'PRUEBA · 4: el historial del cliente: %', (select jsonb_agg(texto) from public.conta_crm_cliente_nota where party_id = cli); end if;
  perform public.conta_crm_canal_wa_apuntar(null, jsonb_build_array(jsonb_build_object('phoneNumberId', '900000000000171', 'de', '34600000174', 'nombre', 'Nueva', 'wamid', 'wamid.wapl.3', 'ts', now(), 'tipo', 'text', 'texto', 'Hola')), '[]');
  if (select count(*) from public.conta_crm_registro where account_id = a) <> n + 1 then raise exception 'PRUEBA · 4: un desconocido ya no abre su prospecto.'; end if;
  perform set_config('request.jwt.claims', peon, true);
  perform public.conta_crm_wa_escribir(jsonb_build_object('conversacion', c.id, 'texto', 'De nada'));

  -- 5
  perform set_config('request.jwt.claims', servidor, true);
  perform public.conta_crm_canal_wa_plantillas_estado(null, '[{"waba":"900000000000170","meta_id":"71","estado":"pausada","motivo":"Quejas"}]');
  if (select estado || motivo from public.conta_crm_canal_wa_plantilla where id = pl) <> 'pausadaQuejas' then raise exception 'PRUEBA · 5: el aviso no cambia el estado.'; end if;
  perform public.conta_crm_canal_wa_plantillas_apuntar(a, '900000000000170', '[]', true);
  perform set_config('request.jwt.claims', jefa, true);
  if jsonb_array_length(public.conta_crm_wa_plantillas(a) -> 'plantillas') <> 0 then raise exception 'PRUEBA · 5: sigue lo que ya no está en Meta.'; end if;
  perform set_config('request.jwt.claims', ajena, true);
  begin perform public.conta_crm_wa_plantillas(a); raise exception 'PRUEBA · 5: otra cuenta las ve.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_wa_escribir(jsonb_build_object('registro', f, 'texto', 'Hola')); raise exception 'PRUEBA · 5: otra cuenta escribe.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_wa_escribir(jsonb_build_object('conversacion', c.id, 'texto', 'Hola')); raise exception 'PRUEBA · 5: otra cuenta escribe en la conversación.'; exception when insufficient_privilege then null; end;
  if has_function_privilege('authenticated', 'public.conta_crm_canal_wa_plantillas_apuntar(uuid,text,jsonb,boolean)', 'execute') or has_function_privilege('authenticated', 'public.conta_crm_canal_wa_plantillas_estado(uuid,jsonb)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_wa_escribir(jsonb)', 'execute') or has_table_privilege('authenticated', 'public.conta_crm_canal_wa_plantilla', 'select') then raise exception 'PRUEBA · 5: permisos de más.'; end if;
  raise notice 'PRUEBA WAPL: todo bien';
end $$;

-- 5 · Y entrando de verdad como usuario: guarda y lee por las funciones, y la tabla no la ve.
select set_config('request.jwt.claims', '{"sub":"cf000000-0000-4000-8000-00000000a1c1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare a constant uuid := 'cf000000-0000-4000-8000-00000000a1b1';
begin
  perform public.conta_crm_wa_plantilla_guardar(a, '{"titulo":"Como usuario","categoria":"utilidad","texto":"Hola, tenemos novedades.","ejemplos":{}}');
  if jsonb_array_length(public.conta_crm_wa_plantillas(a) -> 'plantillas') <> 1 then raise exception 'PRUEBA · 5: como usuario no ve la suya.'; end if;
  begin perform 1 from public.conta_crm_canal_wa_plantilla; raise exception 'PRUEBA · 5: lee la tabla directamente.'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 6 · La vuelta atrás, con los mismos datos.
\i supabase/vuelta-atras/20261226T1725_lp07cd_wapl_cliente_que_contesta.down.sql
\i supabase/vuelta-atras/20261226T1720_lp07cd_wapl_plantillas_whatsapp.down.sql
do $$
declare a constant uuid := 'cf000000-0000-4000-8000-00000000a1b1'; n int;
begin
  if to_regclass('public.conta_crm_canal_wa_plantilla') is not null or to_regprocedure('public.conta_crm_wa_escribir(jsonb)') is not null then raise exception 'PRUEBA · 6: queda algo de la 1720.'; end if;
  if (select count(*) from public.conta_crm_canal_conversacion where account_id = a) <> 3 then raise exception 'PRUEBA · 6: la vuelta atrás toca las conversaciones.'; end if;
  select count(*) into n from public.conta_crm_registro where account_id = a;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform public.conta_crm_canal_wa_apuntar(null, jsonb_build_array(jsonb_build_object('phoneNumberId', '900000000000171', 'de', '34600000175', 'nombre', 'Otra', 'wamid', 'wamid.wapl.4', 'ts', now(), 'tipo', 'text', 'texto', 'Hola')), '[]');
  if (select count(*) from public.conta_crm_registro where account_id = a) <> n + 1 then raise exception 'PRUEBA · 6: tras la vuelta atrás, un desconocido no abre su prospecto.'; end if;
  raise notice 'PRUEBA WAPL · 6: la vuelta atrás, bien';
end $$;
rollback;
