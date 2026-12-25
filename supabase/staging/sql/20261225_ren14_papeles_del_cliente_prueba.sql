-- supabase/staging/sql/20261225_ren14_papeles_del_cliente_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T1400 (REN14). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. el enlace: sin llevar Renta no se hace; sin DNI, tampoco; el mismo mientras vale; otro anula el de antes;
--    2. entrar: sin la clave no dice de quién es; con ella, sí; a los cinco fallos se bloquea aunque luego se acierte; caducado y renta cerrada no abren;
--    3. guardar y enviar: el borrador no lo ve el despacho; enviar avisa una vez a quien la lleva, y en la ficha no va ninguna respuesta;
--    4. los papeles: hasta que llega no cuenta; el de otra renta no se toca; el que el despacho ha abierto no se quita; tope de papeles;
--    5. revisar: vale para lo que se tenía delante; si vuelve a mandar, queda sin revisar;
--    6. una renta con papeles no se quita; los permisos de cada función; y la vuelta atrás, que se niega con datos y deja lo de antes sin ellos.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ella text; el text; p1 uuid; p2 uuid; p3 uuid; d1 uuid; d2 uuid; d3 uuid; j jsonb; t1 text; t2 text; e1 uuid; e2 uuid; pa uuid; pb uuid; n int; k int; f text; ts timestamptz; reg uuid; paso uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN14: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  delete from public.conta_crm_persona_area where account_id = c and area = 'renta';
  insert into public.party (account_id, name, tax_id, source) values (c, 'Ana Prueba Papeles', '00000000T', 'manual') returning id into p1;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Bruno Ejemplo Papeles', null, 'manual') returning id into p2;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Carla Ejemplo Papeles', '00000001R', 'manual') returning id into p3;
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_renta_abrir(c, 2025, array[p1, p2, p3]);
  select id, crm_registro_id into d1, reg from public.conta_renta_declaracion where titular_party_id = p1;
  select id into d2 from public.conta_renta_declaracion where titular_party_id = p2;
  select id into d3 from public.conta_renta_declaracion where titular_party_id = p3;
  perform public.conta_renta_responsable(d1, otro);

  -- 1
  perform set_config('request.jwt.claims', el, true);
  begin perform public.conta_renta_enlace_crear(d1); raise exception 'PRUEBA REN14 · 1: lo hace quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_enlace_ver(d1); raise exception 'PRUEBA REN14 · 1: lo ve quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_enlaces(c, 2025); raise exception 'PRUEBA REN14 · 1: ve la lista quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_renta_enlace_crear(d2); raise exception 'PRUEBA REN14 · 1: sin DNI se hace.'; exception when others then if sqlerrm not like '%falta su DNI%' then raise; end if; end;
  t1 := public.conta_renta_enlace_crear(d1) ->> 'token';
  if public.conta_renta_enlace_crear(d1) ->> 'token' <> t1 then raise exception 'PRUEBA REN14 · 1: cada vez es otro.'; end if;
  t2 := public.conta_renta_enlace_crear(d1, true) ->> 'token';
  if t2 = t1 or public.conta_renta_enlace_entrar(t1, '000T') ->> 'estado' <> 'caducado' then raise exception 'PRUEBA REN14 · 1: el de antes sigue abriendo.'; end if;

  -- 2
  if public.conta_renta_enlace_entrar(repeat('0', 32)) ->> 'estado' <> 'no_existe' then raise exception 'PRUEBA REN14 · 2: abre uno que no existe.'; end if;
  j := public.conta_renta_enlace_entrar(t2);
  if j ->> 'estado' <> 'pide_clave' or j::text like '%Ana%' or j ? 'ejercicio' then raise exception 'PRUEBA REN14 · 2: sin clave dice de más: %', j; end if;
  j := public.conta_renta_enlace_entrar(t2, '999X');
  if j ->> 'estado' <> 'clave_mal' or (j ->> 'quedan')::int <> 4 or j::text like '%Ana%' then raise exception 'PRUEBA REN14 · 2: clave mala: %', j; end if;
  j := public.conta_renta_enlace_entrar(t2, ' 000-t ');
  if j ->> 'estado' <> 'dentro' or j ->> 'nombre' <> 'Ana Prueba Papeles' or (j ->> 'ejercicio')::int <> 2025 or j -> 'papeles' <> '[]' then raise exception 'PRUEBA REN14 · 2: %', j; end if;
  e1 := (j ->> 'enlace')::uuid;
  if (select fallos from public.conta_renta_enlace where id = e1) <> 0 then raise exception 'PRUEBA REN14 · 2: acertar no pone a cero los fallos.'; end if;
  t1 := public.conta_renta_enlace_crear(d3) ->> 'token';
  for k in 1..5 loop j := public.conta_renta_enlace_entrar(t1, '123Z'); end loop;
  if j ->> 'estado' <> 'bloqueado' or public.conta_renta_enlace_entrar(t1, '001R') ->> 'estado' <> 'bloqueado' then raise exception 'PRUEBA REN14 · 2: no se bloquea: %', j; end if;
  t1 := public.conta_renta_enlace_crear(d3) ->> 'token';
  j := public.conta_renta_enlace_entrar(t1, '001R');
  if j ->> 'estado' <> 'dentro' then raise exception 'PRUEBA REN14 · 2: el nuevo no abre: %', j; end if;
  e2 := (j ->> 'enlace')::uuid;
  update public.conta_renta_enlace set caduca_at = now() - interval '1 second' where id = e2;
  if public.conta_renta_enlace_entrar(t1, '001R') ->> 'estado' <> 'caducado' then raise exception 'PRUEBA REN14 · 2: abre caducado.'; end if;
  begin perform public.conta_renta_enlace_guardar(e2, '{}'); raise exception 'PRUEBA REN14 · 2: guarda caducado.'; exception when others then if sqlerrm not like '%ya no vale%' then raise; end if; end;
  update public.conta_renta_enlace set caduca_at = now() + interval '1 day' where id = e2;
  select s.id into paso from public.conta_crm_paso s join public.conta_crm_registro r on r.embudo_id = s.embudo_id where r.id = reg and s.clave = 'no_se_hace';
  perform public.conta_renta_mover(d3, paso);
  if public.conta_renta_enlace_entrar(t1, '001R') ->> 'estado' <> 'cerrado' then raise exception 'PRUEBA REN14 · 2: abre una renta cerrada.'; end if;
  select s.id into paso from public.conta_crm_paso s join public.conta_crm_registro r on r.embudo_id = s.embudo_id where r.id = reg and s.clave = 'pedidos';
  perform public.conta_renta_mover(d3, paso);

  -- 3 (el servidor llama sin persona)
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select count(*) into n from public.conta_crm_aviso where user_id = otro;
  perform public.conta_renta_enlace_guardar(e1, '{"casas": {"valor": "si", "detalle": "Secreto inventado"}}');
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_renta_enlace_ver(d1);
  if j -> 'respuesta' ->> 'respuestas' is not null or j::text like '%Secreto%' then raise exception 'PRUEBA REN14 · 3: el despacho ve el borrador: %', j; end if;
  if (select count(*) from public.conta_crm_aviso where user_id = otro) <> n then raise exception 'PRUEBA REN14 · 3: guardar avisa.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin perform public.conta_renta_enlace_guardar(e1, '[]'); raise exception 'PRUEBA REN14 · 3: guarda una lista.'; exception when others then if sqlerrm not like '%demasiado largo%' then raise; end if; end;

  -- 4
  j := public.conta_renta_papel_pedir(e1, 'bancos', 'certificado.pdf', 'application/pdf', 1000); pa := (j ->> 'id')::uuid;
  if j ->> 'ruta' <> c || '/' || d1 || '/' || pa then raise exception 'PRUEBA REN14 · 4: la ruta: %', j; end if;
  if public.conta_renta_enlace_entrar(t2, '000T') -> 'papeles' <> '[]' then raise exception 'PRUEBA REN14 · 4: cuenta sin haber llegado.'; end if;
  begin perform public.conta_renta_papel_subido(e2, pa, 'application/pdf', 1000); raise exception 'PRUEBA REN14 · 4: toca el de otra renta.'; exception when others then if sqlerrm not like '%ya no está%' then raise; end if; end;
  if public.conta_renta_papel_de(e2, pa) is not null or public.conta_renta_papel_quitar(e2, pa) is not null then raise exception 'PRUEBA REN14 · 4: ve el de otra renta.'; end if;
  perform public.conta_renta_papel_subido(e1, pa, 'application/pdf', 1001);
  pb := (public.conta_renta_papel_pedir(e1, 'casas', 'ibi.jpg', 'image/jpeg', 2000) ->> 'id')::uuid;
  perform public.conta_renta_papel_subido(e1, pb, 'image/jpeg', 2000);
  if public.conta_renta_papel_quitar(e1, pb) is null or jsonb_array_length(public.conta_renta_enlace_entrar(t2, '000T') -> 'papeles') <> 1 then raise exception 'PRUEBA REN14 · 4: no se quita.'; end if;
  begin perform public.conta_renta_papel_pedir(e1, 'casas', 'x.pdf', 'application/pdf', 15728641); raise exception 'PRUEBA REN14 · 4: pasa de 15 MB.'; exception when check_violation then null; end;
  begin perform public.conta_renta_papel_pedir(e1, 'casas', 'x.html', 'text/html', 10); raise exception 'PRUEBA REN14 · 4: vale cualquier tipo.'; exception when check_violation then null; end;
  insert into public.conta_renta_papel (account_id, declaracion_id, pregunta, nombre, tipo, bytes, ruta, creado_at) values (c, d1, 'casas', 'perdido.pdf', 'application/pdf', 5, 'perdido', now() - interval '3 hours');
  for k in 1..59 loop perform public.conta_renta_papel_pedir(e1, 'casas', 'x.pdf', 'application/pdf', 10); end loop;
  begin perform public.conta_renta_papel_pedir(e1, 'casas', 'x.pdf', 'application/pdf', 10); raise exception 'PRUEBA REN14 · 4: sin tope.'; exception when others then if sqlerrm not like '%muchos documentos%' then raise; end if; end;

  -- 3 bis · enviar
  j := public.conta_renta_enlace_guardar(e1, '{"casas": {"valor": "si", "detalle": "Secreto inventado"}}', true);
  if j -> 'perdidos' <> '["perdido"]' then raise exception 'PRUEBA REN14 · 4: los que no llegaron: %', j; end if;
  perform public.conta_renta_enlace_guardar(e1, '{"casas": {"valor": "no"}}', true);
  if (select count(*) from public.conta_crm_aviso where user_id = otro) <> n + 1 then raise exception 'PRUEBA REN14 · 3: avisa % veces.', (select count(*) from public.conta_crm_aviso where user_id = otro) - n; end if;
  if not exists (select 1 from public.conta_crm_actividad where registro_id = reg and origen = 'renta' and datos ->> 'texto' = 'El cliente ha contestado las preguntas de su renta y ha subido 1 documento.')
     or exists (select 1 from public.conta_crm_actividad where registro_id = reg and (datos::text like '%Secreto%' or datos::text like '%certificado.pdf%')) then raise exception 'PRUEBA REN14 · 3: lo que queda en la ficha.'; end if;

  -- 5
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_renta_enlace_ver(d1); ts := (j -> 'respuesta' ->> 'enviado_at')::timestamptz;
  if j -> 'respuesta' -> 'respuestas' -> 'casas' ->> 'valor' <> 'no' or jsonb_array_length(j -> 'papeles') <> 1 then raise exception 'PRUEBA REN14 · 5: %', j; end if;
  begin perform public.conta_renta_respuesta_revisar(d1, ts - interval '1 second'); raise exception 'PRUEBA REN14 · 5: revisa lo que no tenía delante.'; exception when others then if sqlerrm not like '%otra cosa%' then raise; end if; end;
  perform public.conta_renta_respuesta_revisar(d1, ts);
  perform public.conta_renta_papel_visto(pa);
  if not exists (select 1 from public.conta_renta_enlaces(c, 2025) x where x.declaracion_id = d1 and x.revisado_at is not null and x.papeles = 1 and x.sin_ver = 0) then raise exception 'PRUEBA REN14 · 5: la lista.'; end if;
  begin perform public.conta_renta_papel_quitar(e1, pa); raise exception 'PRUEBA REN14 · 4: quita uno ya abierto.'; exception when others then if sqlerrm not like '%ya ha abierto%' then raise; end if; end;
  perform public.conta_renta_enlace_guardar(e1, '{}', true);
  if (select revisado_at from public.conta_renta_respuesta where declaracion_id = d1) is not null then raise exception 'PRUEBA REN14 · 5: vuelve a mandar y sigue revisado.'; end if;
  if public.conta_renta_enlace_anular(d1) <> 1 or public.conta_renta_enlace_entrar(t2, '000T') ->> 'estado' <> 'caducado' then raise exception 'PRUEBA REN14 · 1: anulado, abre.'; end if;

  -- 6
  begin perform public.conta_renta_quitar(c, array[d1]); raise exception 'PRUEBA REN14 · 6: quita una con papeles.'; exception when others then if sqlerrm not like '%ya ha contestado%' then raise; end if; end;
  if public.conta_renta_quitar(c, array[d3]) <> 1 then raise exception 'PRUEBA REN14 · 6: un enlace sin usar impide quitarla.'; end if;
  foreach f in array array['public.conta_renta_enlace_entrar(text,text)', 'public.conta_renta_enlace_guardar(uuid,jsonb,boolean)', 'public.conta_renta_papel_pedir(uuid,text,text,text,bigint)', 'public.conta_renta_papel_de(uuid,uuid)',
      'public.conta_renta_papel_subido(uuid,uuid,text,bigint)', 'public.conta_renta_papel_quitar(uuid,uuid)', 'public._conta_renta_enlace_vivo(uuid)', 'public._conta_renta_suya(uuid)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') then raise exception 'PRUEBA REN14 · 6: % se puede llamar desde fuera.', f; end if;
  end loop;
  foreach f in array array['public.conta_renta_enlace_crear(uuid,boolean)', 'public.conta_renta_enlace_ver(uuid)', 'public.conta_renta_enlaces(uuid,integer)', 'public.conta_renta_papel_visto(uuid)', 'public.conta_renta_enlace_anular(uuid)', 'public.conta_renta_respuesta_revisar(uuid,timestamptz,boolean)'] loop
    if has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA REN14 · 6: % sin entrar.', f; end if;
  end loop;
  foreach f in array array['conta_renta_enlace', 'conta_renta_respuesta', 'conta_renta_papel'] loop
    if has_table_privilege('anon', 'public.' || f, 'select') or has_table_privilege('authenticated', 'public.' || f, 'select, insert, update, delete') then raise exception 'PRUEBA REN14 · 6: la tabla % se lee directa.', f; end if;
  end loop;
end $$;

-- 6 bis · Como usuario: quien lleva Renta la ve por sus funciones; ni ella ni nadie, por la tabla ni por las del cliente.
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  if not exists (select 1 from public.conta_renta_enlaces('c01a0000-0000-4000-8000-00000000000a', 2025) x where x.papeles = 1) then raise exception 'PRUEBA REN14 · 6: quien lleva Renta no la ve.'; end if;
  begin perform 1 from public.conta_renta_respuesta; raise exception 'PRUEBA REN14 · 6: lee la tabla.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_enlace_entrar(repeat('0', 32)); raise exception 'PRUEBA REN14 · 6: llama a la del cliente.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
  begin perform public.conta_renta_enlaces('c01a0000-0000-4000-8000-00000000000a', 2025); raise exception 'PRUEBA REN14 · 6: la ve quien no lleva Renta.'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 7 · La vuelta atrás, sin lo de los clientes (con ello se niega: se mira en su fichero).
delete from public.conta_renta_respuesta; delete from public.conta_renta_papel;
\i supabase/vuelta-atras/20261225T1405_c47bxi_ren14_no_se_quita_lo_contestado.down.sql
\i supabase/vuelta-atras/20261225T1400_c47bxi_ren14_papeles_del_cliente.down.sql
do $$
begin
  if to_regclass('public.conta_renta_enlace') is not null or to_regprocedure('public.conta_renta_enlace_entrar(text,text)') is not null
     or pg_get_functiondef('public.conta_renta_quitar(uuid,uuid[])'::regprocedure) like '%conta_renta_papel%' then raise exception 'PRUEBA REN14 · 7: la vuelta atrás no deja lo de antes.'; end if;
  raise notice 'PRUEBA REN14: todo bien.';
end $$;
rollback;
