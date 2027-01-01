-- supabase/staging/sql/20270101_130_presentados_del_correo_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270101T2000 (rama claude/project-thread-7h81uf), que el ensayo pone delante en la misma sesión: traer los 130 ya presentados
-- desde el correo del despacho. Todo en una transacción con ROLLBACK, en la gestoría de ejemplo y con datos inventados (T11).
--   1. La cola: solo un buzón compartido y conectado, sin repetir, y cinco intentos. 2. Un justificante bueno va a su 130, tal cual, y repetirlo no cambia nada.
--   3. Lo que no entra: cifras que no casan, sin NIF, sin CSV, presentado antes de tiempo y lo de 2025. 4. El NIF que no es de un autónomo del despacho.
--   5. Lo revisado o apuntado por una persona no se toca. 6. Dos del mismo trimestre: queda el último. 7. Con un permiso abierto, espera.
--   8. El PDF. 9. Nadie más que el servidor. 10. La vuelta atrás, que deja lo traído.
-- sin usuario: todo lo llama el servidor; el paso 9 comprueba que un usuario no puede.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA T130: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_presentados_correo_guardar(uuid,jsonb)') is null then raise exception 'PRUEBA T130 · 0: falta la 20270101T2000 delante.'; end if;
end $$;
set local statement_timeout = '60s';

create function pg_temp.dice(p_sql text, p_que text, p_donde text) returns void language plpgsql as $$
declare v_msg text;
begin
  begin execute p_sql; exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg not like p_que then raise exception 'PRUEBA T130 · %: tenía que decir «%» y dice «%».', p_donde, p_que, coalesce(v_msg, 'nada: ha dejado hacerlo'); end if;
end $$;
-- Un justificante inventado: el trimestre, el CSV y lo que haga falta cambiar.
create function pg_temp.doc(p_t integer, p_csv text, p_mas jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('ejercicio', 2026, 'trimestre', p_t, 'nif', '00000000T', 'csv', p_csv, 'justificante', '1300000000000', 'presentado_el', make_date(2026, p_t * 3, 1) + interval '1 month 14 days', 'hora', '10:00:00',
    'casillas', (select jsonb_object_agg(lpad(g::text, 2, '0'), 0) from generate_series(1, 19) g) || '{"01":10000,"02":4000,"03":6000,"04":1200,"05":300,"06":100,"07":800,"12":800,"14":800,"17":800,"19":800}') || p_mas $$;
create function pg_temp.trae(p_donde text, p_doc jsonb, p_estado text) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  x := public.conta_presentados_correo_guardar((select id from public.conta_presentado_correo where gmail_id = 'aaaa0000aaaa0001'), jsonb_build_array(p_doc));
  if x #>> '{0,estado}' is distinct from p_estado then raise exception 'PRUEBA T130 · %: tenía que ser «%» y es %.', p_donde, p_estado, x; end if;
  return x -> 0;
end $$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; yo constant uuid := 'c0e20000-0000-4000-8000-0000000000e1';
  b uuid := gen_random_uuid(); b2 uuid := gen_random_uuid(); x jsonb; r record; m public.conta_modelo_fraccionado; n integer; s constant text := repeat('c', 64); ruta text;
begin
  update public.company set entity_kind = 'self_employed', legal_name = 'APELLIDO INVENTADO, NOMBRE', tax_id = '00000000-t' where id = emp;
  insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (a, '9X1', emp) on conflict do nothing;
  if not exists (select 1 from public.conta_despacho_empresa where account_id = a and company_id = emp) then raise exception 'PRUEBA T130 · 0: la empresa de ejemplo no está en la cartera.'; end if;
  delete from public.conta_modelo_fraccionado where company_id = emp;
  delete from public.conta_erp10_traida_libros_permiso where company_id = emp;
  insert into public.conta_crm_canal_buzon (id, account_id, user_id, correo, estado, compartido) values (b, a, yo, 't130@ejemplo.invalid', 'conectada', true);
  insert into public.conta_crm_canal_buzon (id, account_id, user_id, correo, estado, compartido) values (b2, a, yo, 't130.personal@ejemplo.invalid', 'conectada', false);

  -- 1 · La cola.
  perform pg_temp.dice(format('select public.conta_presentados_correo_apuntar(%L, array[''aaaa0000aaaa0001''])', b2), 'Ese correo no es uno compartido%', '1a');
  if public.conta_presentados_correo_apuntar(b, array['aaaa0000aaaa0001', 'aaaa0000aaaa0001', 'aaaa0000aaaa0002']) <> 2 or public.conta_presentados_correo_apuntar(b, array['aaaa0000aaaa0001']) <> 0 then raise exception 'PRUEBA T130 · 1b: la cola repite.'; end if;
  update public.conta_presentado_correo set estado = 'sin_130' where buzon_id <> b;
  select * into r from public.conta_presentados_correo_tomar();
  if r.gmail_id not like 'aaaa0000aaaa000_' or r.buzon_id <> b or r.account_id <> a then raise exception 'PRUEBA T130 · 1c: coge %.', r; end if;
  perform public.conta_presentados_correo_tomar();
  if exists (select 1 from public.conta_presentados_correo_tomar()) then raise exception 'PRUEBA T130 · 1d: da dos veces el mismo correo.'; end if;
  update public.conta_presentado_correo set intentos = 5, siguiente_intento = now() - interval '1 minute' where gmail_id = 'aaaa0000aaaa0002';
  select count(*) into n from public.conta_presentados_correo_tomar();
  if n <> 0 or not exists (select 1 from public.conta_presentado_correo where gmail_id = 'aaaa0000aaaa0002' and estado = 'fallo' and motivo is not null) then raise exception 'PRUEBA T130 · 1e: al quinto intento no se aparta.'; end if;

  n := public.conta_presentados_correo_apuntar(b, array['aaaa0000aaaa0002']);
  if n <> 1 or (select estado || intentos from public.conta_presentado_correo where gmail_id = 'aaaa0000aaaa0002') <> 'pendiente0' then raise exception 'PRUEBA T130 · 1f: volver a buscar no reabre el que falló.'; end if;
  perform public.conta_presentados_correo_cerrar((select id from public.conta_presentado_correo where gmail_id = 'aaaa0000aaaa0001'), 'devuelto', 'Google no contesta');
  if (select estado || intentos from public.conta_presentado_correo where gmail_id = 'aaaa0000aaaa0001') <> 'pendiente0' then raise exception 'PRUEBA T130 · 1g: un corte de Google gasta intentos.'; end if;
  update public.conta_crm_canal_buzon set estado = 'reconectar' where id = b;
  if exists (select 1 from public.conta_presentados_correo_tomar()) then raise exception 'PRUEBA T130 · 1h: coge correos de un buzón sin conectar.'; end if;
  update public.conta_crm_canal_buzon set estado = 'conectada' where id = b;

  -- 2 · Uno bueno, tal cual. Repetirlo no cambia nada.
  x := pg_temp.trae('2a', pg_temp.doc(1, 'AAAA000000000001'), 'guardado');
  select * into m from public.conta_modelo_fraccionado where company_id = emp and modelo = '130' and ejercicio = 2026 and trimestre = 1;
  if m.estado <> 'presentado' or m.origen <> 'erp10' or m.csv <> 'AAAA000000000001' or m.justificante <> '1300000000000' or m.presentado_el <> '2026-04-15' or m.casillas <> pg_temp.doc(1, 'X') -> 'casillas'
     or m.presentado_en < now() - interval '1 minute' or not (x ->> 'falta_pdf')::boolean or (x ->> 'empresa')::uuid <> emp then raise exception 'PRUEBA T130 · 2b: el 130 traído: %', to_jsonb(m); end if;
  perform pg_temp.trae('2c', pg_temp.doc(1, 'AAAA000000000001'), 'guardado');
  if (select to_jsonb(f) from public.conta_modelo_fraccionado f where f.id = m.id) is distinct from to_jsonb(m) then raise exception 'PRUEBA T130 · 2d: repetirlo lo cambia.'; end if;

  -- 3 · Lo que no entra.
  select count(*) into n from public.conta_presentado_justificante;
  perform pg_temp.trae('3a', pg_temp.doc(2, 'AAAA000000000031', '{"nif":null}'), 'mal');
  perform pg_temp.trae('3b', pg_temp.doc(2, 'corto'), 'mal');
  perform pg_temp.trae('3c', pg_temp.doc(2, 'AAAA000000000032', '{"presentado_el":"2026-06-30"}'), 'mal');
  perform pg_temp.trae('3d', jsonb_set(pg_temp.doc(2, 'AAAA000000000033'), '{casillas,07}', '801'), 'mal');
  perform pg_temp.trae('3e', jsonb_set(pg_temp.doc(2, 'AAAA000000000034'), '{casillas,03}', '6001'), 'mal');
  perform pg_temp.trae('3f', pg_temp.doc(2, 'AAAA000000000035') #- '{casillas,13}', 'mal');
  perform pg_temp.trae('3i', pg_temp.doc(2, 'AAAA000000000037') || jsonb_build_object('casillas', pg_temp.doc(2, 'X') -> 'casillas' || '{"12":0,"14":0,"17":0,"19":0}'), 'mal');
  perform pg_temp.trae('3j', jsonb_set(pg_temp.doc(2, 'AAAA000000000038'), '{casillas,13}', '100'), 'mal');
  perform pg_temp.trae('3g', pg_temp.doc(4, 'AAAA000000000036', '{"ejercicio":2025,"presentado_el":"2026-01-20"}'), null);
  if (select count(*) from public.conta_presentado_justificante) <> n or exists (select 1 from public.conta_modelo_fraccionado where company_id = emp and (trimestre <> 1 or ejercicio <> 2026)) then raise exception 'PRUEBA T130 · 3h: ha entrado algo que no debía.'; end if;

  -- 4 · El NIF de otro; y cuando ese cliente llega, entra solo.
  perform pg_temp.trae('4a', pg_temp.doc(2, 'AAAA000000000041', '{"nif":"00000001R"}'), 'sin_empresa');
  update public.company set entity_kind = 'company' where id = emp;
  perform pg_temp.trae('4b', pg_temp.doc(2, 'AAAA000000000042'), 'sin_empresa');
  update public.company set entity_kind = 'self_employed' where id = emp;
  update public.conta_presentado_correo set estado = 'hecho' where estado = 'pendiente';
  update public.conta_crm_canal_buzon set estado = 'reconectar' where id = b;  -- sin ningún buzón conectado, despertar no llama a nadie
  update public.conta_presentado_justificante set cambiado_en = now() - interval '7 hours' where csv in ('AAAA000000000041', 'AAAA000000000042');
  perform public._conta_presentados_correo_despertar();
  update public.conta_crm_canal_buzon set estado = 'conectada' where id = b;
  if (select string_agg(estado, ',' order by csv) from public.conta_presentado_justificante where csv in ('AAAA000000000041', 'AAAA000000000042')) <> 'sin_empresa,guardado' then raise exception 'PRUEBA T130 · 4c: al despertar no entra solo el del cliente nuevo.'; end if;
  if (select estado from public.conta_presentado_correo where gmail_id = 'aaaa0000aaaa0001') <> 'pendiente' then raise exception 'PRUEBA T130 · 4d: no se reabre su correo para guardar el PDF.'; end if;
  update public.conta_presentado_correo set estado = 'hecho' where estado = 'pendiente';
  delete from public.conta_modelo_fraccionado where company_id = emp and trimestre = 2;

  -- 5 · Lo revisado o apuntado por una persona, intacto.
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, casillas, revisado_en) values (a, emp, '130', 2026, 2, 'revisado', pg_temp.doc(2, 'X') -> 'casillas', now()) returning * into m;
  perform pg_temp.trae('5a', pg_temp.doc(2, 'AAAA000000000051'), 'hay_otro');
  if (select to_jsonb(f) from public.conta_modelo_fraccionado f where f.id = m.id) is distinct from to_jsonb(m) then raise exception 'PRUEBA T130 · 5b: cambia uno revisado.'; end if;
  update public.conta_modelo_fraccionado set estado = 'presentado', presentado_el = '2026-07-10', presentado_en = now(), csv = null where id = m.id returning * into m;
  x := pg_temp.trae('5c', pg_temp.doc(2, 'AAAA000000000051'), 'hay_otro');
  if (x ->> 'falta_pdf')::boolean or (select to_jsonb(f) from public.conta_modelo_fraccionado f where f.id = m.id) is distinct from to_jsonb(m) then raise exception 'PRUEBA T130 · 5d: cambia uno apuntado a mano.'; end if;
  update public.conta_modelo_fraccionado set csv = 'AAAA000000000051' where id = m.id;
  perform pg_temp.trae('5e', pg_temp.doc(2, 'AAAA000000000051'), 'ya_estaba');
  perform pg_temp.trae('5f', pg_temp.doc(2, 'AAAA000000000052', '{"presentado_el":"2026-07-19"}'), 'hay_otro');

  -- 6 · Dos del mismo trimestre: manda el último presentado, llegue cuando llegue.
  perform pg_temp.trae('6a', jsonb_set(pg_temp.doc(1, 'AAAA000000000061', '{"hora":"10:00:01"}'), '{casillas,18}', '0'), 'guardado');
  perform pg_temp.trae('6b', pg_temp.doc(1, 'AAAA000000000062', '{"presentado_el":"2026-04-10"}'), 'hay_posterior');
  if (select csv from public.conta_modelo_fraccionado where company_id = emp and trimestre = 1) <> 'AAAA000000000061' or (select estado from public.conta_presentado_justificante where csv = 'AAAA000000000001') <> 'hay_posterior' then raise exception 'PRUEBA T130 · 6c: no queda el último.'; end if;
  perform pg_temp.trae('6d', pg_temp.doc(1, 'AAAA000000000001'), 'hay_posterior');

  -- Lo mismo, pero una persona lo ha vuelto a apuntar con ese CSV, o lo ha deshecho: es suyo.
  update public.conta_modelo_fraccionado set presentado_por_nombre = 'Persona' where company_id = emp and trimestre = 1;
  perform pg_temp.trae('6e', pg_temp.doc(1, 'AAAA000000000063', '{"presentado_el":"2026-04-19"}'), 'hay_otro');
  update public.conta_modelo_fraccionado set presentado_por_nombre = null, antes = '{"csv":"AAAA000000000061"}', estado = 'borrador', casillas = null, csv = null, presentado_el = null, presentado_en = null, origen = 'sumied' where company_id = emp and trimestre = 1;
  perform pg_temp.trae('6f', pg_temp.doc(1, 'AAAA000000000061', '{"hora":"10:00:01"}'), 'hay_otro');
  if (select estado from public.conta_modelo_fraccionado where company_id = emp and trimestre = 1) <> 'borrador' then raise exception 'PRUEBA T130 · 6g: vuelve a poner uno deshecho.'; end if;

  -- 7 · Con un permiso abierto para traer algo de ese trimestre, espera; al acabar, entra.
  insert into public.conta_erp10_traida_libros_permiso (company_id, account_id, ejercicio, trimestre, quien_nombre, motivo) values (emp, a, 2026, 2, 'Prueba', 'Prueba');
  perform pg_temp.trae('7a', pg_temp.doc(3, 'AAAA000000000071'), 'espera');
  if exists (select 1 from public.conta_modelo_fraccionado where company_id = emp and trimestre = 3) then raise exception 'PRUEBA T130 · 7b: entra con el permiso abierto.'; end if;
  update public.conta_erp10_traida_libros_permiso set hasta = now() - interval '1 minute' where company_id = emp;
  perform pg_temp.trae('7c', pg_temp.doc(3, 'AAAA000000000071'), 'guardado');

  -- 8 · El PDF, en su carpeta y una vez.
  select f.* into m from public.conta_modelo_fraccionado f where company_id = emp and trimestre = 3;
  select id::text into ruta from public.conta_presentado_justificante where csv = 'AAAA000000000071';
  perform pg_temp.dice(format('select public.conta_presentados_correo_documento(%L, %L, %L, 10)', ruta, 'otra/ruta.pdf', s), 'La ruta del PDF no es la de este 130.', '8a');
  perform pg_temp.dice(format('select public.conta_presentados_correo_documento(%L, %L, %L, 10)', ruta, format('%s/modelos/%s/130-2026-3-%s.pdf', a, emp, s), s), 'El PDF no está subido%', '8b');
  insert into storage.objects (bucket_id, name, metadata) values ('conta-documentos', format('%s/modelos/%s/130-2026-3-%s.pdf', a, emp, s), '{"size":10,"mimetype":"application/pdf"}');
  perform public.conta_presentados_correo_documento(ruta::uuid, format('%s/modelos/%s/130-2026-3-%s.pdf', a, emp, s), s, 10);
  x := pg_temp.trae('8c', pg_temp.doc(3, 'AAAA000000000071'), 'guardado');
  if (x ->> 'falta_pdf')::boolean or not exists (select 1 from public.conta_modelo_fraccionado where id = m.id and documento_nombre = '130_2026_3T.pdf' and documento_bytes = 10) then raise exception 'PRUEBA T130 · 8d: el PDF no queda enlazado.'; end if;
  perform pg_temp.dice(format('select public.conta_presentados_correo_buscar(%L, ''2026-01-01'')', b), 'Desde el 1 de abril de 2026%', '8e');
end $$;

-- 9 · Nadie más que el servidor.
do $$ declare f text; t text; begin
  foreach t in array array['conta_presentado_correo', 'conta_presentado_justificante'] loop
    if has_table_privilege('authenticated', 'public.' || t, 'select') or has_table_privilege('anon', 'public.' || t, 'select') or not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then raise exception 'PRUEBA T130 · 9a: % abierta.', t; end if;
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'conta\_presentados\_correo\_%' or p.proname in ('_conta_presentado_aplicar', '_conta_presentados_correo_despertar')) loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA T130 · 9b: % la puede llamar cualquiera.', f; end if;
  end loop;
end $$;

-- 10 · La vuelta atrás: fuera lo nuevo, y los 130 traídos se quedan.
\i supabase/vuelta-atras/20270101T2000_7h81uf_130_presentados_del_correo.down.sql
do $$ begin
  if to_regclass('public.conta_presentado_correo') is not null or to_regclass('public.conta_presentado_justificante') is not null
     or exists (select 1 from pg_proc where proname like 'conta\_presentados\_correo\_%' or proname in ('_conta_presentado_aplicar', '_conta_presentados_correo_despertar')) then raise exception 'PRUEBA T130 · 10a: la vuelta atrás deja algo.'; end if;
  if (select count(*) from public.conta_modelo_fraccionado where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and estado = 'presentado') <> 2 then raise exception 'PRUEBA T130 · 10b: la vuelta atrás se lleva los 130 traídos.'; end if;
  raise notice 'PRUEBA T130: comprobaciones en verde';
end $$;
rollback;
