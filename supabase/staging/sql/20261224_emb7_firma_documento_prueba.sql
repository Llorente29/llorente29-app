-- supabase/staging/sql/20261224_emb7_firma_documento_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T0230 (EMB7). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. solo se prepara un PDF de la ficha; el borrador no se puede firmar, y sin el enlace en el mensaje no sale;
--    2. la página lee el documento y su huella, sin sesión, y cuenta las aperturas;
--    3. no se firma sin nombre, sin documento de identidad, sin aceptar, ni con otra huella;
--    4. firmado: quién, cuándo y desde dónde; historial, aviso, y la ficha pasa al paso elegido; dos veces no;
--    5. la ficha no retrocede al firmar; el enlace de antes deja de valer; caducado y anulado no se firman;
--    6. nadie lee la tabla directamente, y otra cuenta no ve ni manda nada.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  em uuid; o uuid; p_e uuid; p_f uuid; p_m uuid; r uuid; a uuid; a2 uuid; b jsonb; b2 jsonb; j jsonb; ella text; h constant text := repeat('ab', 32); anon constant text := '{"role": "anon"}'; u constant text := 'https://app.sumied.com/firmar.html?t=';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  select id into em from public.company where account_id = c limit 1;
  delete from public.conta_crm_canal_buzon where account_id = c;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at) values (c, yo, 'asesora.emb7@example.org', 'conectada', now());
  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'emb7', 'Encargos EMB7', '[{"clave": "enviado", "nombre": "Enviado"}, {"clave": "firmado", "nombre": "Firmado"}, {"clave": "marcha", "nombre": "En marcha"}, {"clave": "hecho", "nombre": "Entregado", "cierre": "ganado"}]');
  select max(s.id::text) filter (where s.clave = 'enviado'), max(s.id::text) filter (where s.clave = 'firmado'), max(s.id::text) filter (where s.clave = 'marcha') into p_e, p_f, p_m
    from public.conta_crm_paso s join public.conta_crm_embudo e on e.id = s.embudo_id where e.objeto_id = o and e.clave = 'emb7';
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Empresa Inventada', 'correo', 'empresa.emb7@example.org', 'embudo', 'emb7', 'responsable_id', otro));
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime) values (c, 'registro', r, c || '/registro/' || r || '/1-hoja.pdf', 'hoja.pdf', 'application/pdf') returning id into a;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime) values (c, 'registro', r, c || '/registro/' || r || '/2-foto.png', 'foto.png', 'image/png') returning id into a2;

  -- 1
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_crm_firma_preparar(a2, em, 'Foto', h, 'a.b.c'); raise exception 'PRUEBA EMB7 · 1: se firma una foto.'; exception when others then if sqlerrm not like '%Solo se puede firmar un PDF%' then raise; end if; end;
  begin perform public.conta_crm_firma_preparar(a, gen_random_uuid(), 'Hoja', h, 'a.b.c'); raise exception 'PRUEBA EMB7 · 1: vale cualquier empresa.'; exception when others then if sqlerrm not like '%qué empresa%' then raise; end if; end;
  begin perform public.conta_crm_firma_preparar(a, em, 'Hoja', h, 'https://otro.example/x'); raise exception 'PRUEBA EMB7 · 1: vale una dirección de fuera.'; exception when check_violation then null; end;
  b := public.conta_crm_firma_preparar(a, em, 'Hoja de encargo', h, 'a.b.c');
  if public.conta_crm_firma_preparar(a, em, 'Hoja de encargo 2026', h, 'a.b.c')->>'id' is distinct from b->>'id' then raise exception 'PRUEBA EMB7 · 1: prepararlo dos veces deja dos.'; end if;
  begin perform public.conta_crm_firmar(b->>'token', 'Persona Inventada', '00000000T', null, h, true); raise exception 'PRUEBA EMB7 · 1: se firma un borrador.'; exception when others then if sqlerrm not like '%ya no se puede firmar%' then raise; end if; end;
  begin perform public.conta_crm_firma_mandar((b->>'id')::uuid, array['correo'], 'x', 'Hola'); raise exception 'PRUEBA EMB7 · 1: sale sin enlace.'; exception when others then if sqlerrm not like '%falta el enlace%' then raise; end if; end;
  begin perform public.conta_crm_firma_mandar((b->>'id')::uuid, array['correo'], 'x', u || (b->>'token'), null, gen_random_uuid()); raise exception 'PRUEBA EMB7 · 1: vale un paso de otro sitio.'; exception when others then if sqlerrm not like '%no es de este embudo%' then raise; end if; end;
  if public.conta_crm_firmas(r) <> '[]'::jsonb then raise exception 'PRUEBA EMB7 · 1: el borrador sale en la ficha.'; end if;
  perform public.conta_crm_firma_mandar((b->>'id')::uuid, array['correo'], 'Para firmar', u || (b->>'token'), null, p_f);

  -- 2
  perform set_config('request.jwt.claims', anon, true);
  j := public.conta_crm_firma_ver(b->>'token');
  if j->>'estado' <> 'por_firmar' or j->>'huella' <> h or j->>'titulo' <> 'Hoja de encargo 2026' or j->>'descarga' <> 'a.b.c' or j->>'ruta' not like '%hoja.pdf' then raise exception 'PRUEBA EMB7 · 2: la página lee %.', j; end if;
  perform public.conta_crm_firma_ver(b->>'token');
  if public.conta_crm_firma_ver(repeat('0', 64))->>'estado' <> 'no_existe' or public.conta_crm_firma_ver('x')->>'estado' <> 'no_existe' then raise exception 'PRUEBA EMB7 · 2: un enlace inventado enseña algo.'; end if;

  -- 3
  perform set_config('request.headers', '{"x-forwarded-for": "203.0.113.7, 10.0.0.1", "user-agent": "Navegador inventado"}', true);
  begin perform public.conta_crm_firmar(b->>'token', ' ', '00000000T', null, h, true); raise exception 'PRUEBA EMB7 · 3: sin nombre.'; exception when others then if sqlerrm not like '%nombre y los apellidos%' then raise; end if; end;
  begin perform public.conta_crm_firmar(b->>'token', 'Persona Inventada', 'nada', null, h, true); raise exception 'PRUEBA EMB7 · 3: sin DNI.'; exception when others then if sqlerrm not like '%DNI, NIE%' then raise; end if; end;
  begin perform public.conta_crm_firmar(b->>'token', 'Persona Inventada', '00000000T', null, h, null); raise exception 'PRUEBA EMB7 · 3: sin aceptar.'; exception when others then if sqlerrm not like '%lo aceptas%' then raise; end if; end;
  begin perform public.conta_crm_firmar(b->>'token', 'Persona Inventada', '00000000T', null, repeat('cd', 32), true); raise exception 'PRUEBA EMB7 · 3: con otra huella.'; exception when others then if sqlerrm not like '%no es el que te mandaron%' then raise; end if; end;
  if (select estado from public.conta_crm_firma where id = (b->>'id')::uuid) <> 'enviado' then raise exception 'PRUEBA EMB7 · 3: algo ha quedado firmado.'; end if;

  -- 4
  j := public.conta_crm_firmar(b->>'token', '  Persona   Inventada ', '00.000.000-t', 'Administradora', h, true);
  if j->>'estado' <> 'firmado' or j->'firmado'->>'nombre' <> 'Persona Inventada' or j->'firmado'->>'documento' <> '00000000T' or j->'firmado'->>'cargo' <> 'Administradora' then raise exception 'PRUEBA EMB7 · 4: queda %.', j; end if;
  begin perform public.conta_crm_firmar(b->>'token', 'Otra', '00000000T', null, h, true); raise exception 'PRUEBA EMB7 · 4: se firma dos veces.'; exception when others then if sqlerrm not like '%ya está firmado%' then raise; end if; end;
  if (select paso_id from public.conta_crm_registro where id = r) <> p_f then raise exception 'PRUEBA EMB7 · 4: firmado y no pasa: %.', (select string_agg(datos->>'texto', ' / ') from public.conta_crm_actividad where registro_id = r); end if;
  if not exists (select 1 from public.conta_crm_actividad where registro_id = r and datos->>'texto' = 'Persona Inventada ha firmado «Hoja de encargo 2026» desde su enlace.')
     or not exists (select 1 from public.conta_crm_aviso where user_id = otro and texto like 'Empresa Inventada: Persona Inventada ha firmado%') then raise exception 'PRUEBA EMB7 · 4: falta el historial o el aviso.'; end if;
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_crm_firmas(r)->0;
  if j->>'ip' <> '203.0.113.7' or j->>'navegador' <> 'Navegador inventado' or j->>'token' is not null or (j->>'aperturas')::int <> 2 then raise exception 'PRUEBA EMB7 · 4: la ficha lee %.', j; end if;
  begin perform public.conta_crm_firma_sin_efecto((b->>'id')::uuid); raise exception 'PRUEBA EMB7 · 4: se quita una firmada.'; exception when others then if sqlerrm not like '%ya está firmado%' then raise; end if; end;

  -- 5
  perform public.conta_crm_mover(r, p_m);
  b := public.conta_crm_firma_preparar(a, em, 'Otra vez', h, 'a.b.c');
  perform public.conta_crm_firma_mandar((b->>'id')::uuid, array['correo'], 'x', u || (b->>'token'), null, p_f);
  b2 := public.conta_crm_firma_preparar(a, em, 'La buena', h, 'a.b.c');
  perform public.conta_crm_firma_mandar((b2->>'id')::uuid, array['correo'], 'x', u || (b2->>'token'), null, p_f);
  if public.conta_crm_firma_ver(b->>'token')->>'estado' <> 'anulado' or public.conta_crm_firma_ver(b->>'token')->>'descarga' is not null then raise exception 'PRUEBA EMB7 · 5: el enlace de antes sigue enseñando el documento.'; end if;
  update public.conta_crm_firma set caduca_at = now() - interval '1 day' where id = (b2->>'id')::uuid;
  if public.conta_crm_firma_ver(b2->>'token')->>'estado' <> 'caducado' then raise exception 'PRUEBA EMB7 · 5: no caduca.'; end if;
  begin perform public.conta_crm_firmar(b2->>'token', 'Persona Inventada', '00000000T', null, h, true); raise exception 'PRUEBA EMB7 · 5: se firma caducado.'; exception when others then if sqlerrm not like '%ha caducado%' then raise; end if; end;
  update public.conta_crm_firma set caduca_at = now() + interval '1 day' where id = (b2->>'id')::uuid;
  perform public.conta_crm_firmar(b2->>'token', 'Persona Inventada', '00000000T', null, h, true);
  if (select paso_id from public.conta_crm_registro where id = r) <> p_m then raise exception 'PRUEBA EMB7 · 5: la ficha retrocede al firmar.'; end if;

  -- 6
  if has_table_privilege('authenticated', 'public.conta_crm_firma', 'select') or has_table_privilege('anon', 'public.conta_crm_firma', 'select') then raise exception 'PRUEBA EMB7 · 6: la tabla se lee directamente.'; end if;
  if has_function_privilege('anon', 'public.conta_crm_firmas(uuid)', 'execute') or not has_function_privilege('anon', 'public.conta_crm_firmar(text,text,text,text,text,boolean)', 'execute') then raise exception 'PRUEBA EMB7 · 6: los permisos no son los suyos.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_firmas(r); raise exception 'PRUEBA EMB7 · 6: otra persona ve las firmas.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_firma_preparar(a, em, 'x', h, 'a.b.c'); raise exception 'PRUEBA EMB7 · 6: otra persona lo manda.'; exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA EMB7: bien.';
end $$;
rollback;
