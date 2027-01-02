-- supabase/staging/sql/20270102_3lkfl1_rec2_aviso_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1300 (REC2 · el aviso de los que se quedan fuera: _conta_recorrido_docs, conta_recorrido_leer, _conta_recorrido_obligados,
-- conta_recorrido_filtrar, _conta_recorrido_aviso y _conta_recorrido_avisar) y de su vuelta atrás. En una transacción con ROLLBACK: no sale ningún correo. Todo inventado.
--   1 · Lo copiado que no aparece en la carpeta que se lee sale; lo que sí aparece, lo de hoy y lo que espera su turno, no. 2 · La regla: a cada cliente activo, qué le falta; a los demás no se les nombra.
--   3 · Parado es más de un día desde que entró, no desde la fecha de la factura. 4 · Un aviso al día. 5 · Sin nada que decir, no hay aviso. 6 · Nadie de fuera las llama.
--   7 · La pantalla separa a los activos del resto, y solo al resto se le puede filtrar.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REC2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.sql
\i supabase/migrations/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.sql
set local session_replication_role = replica;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9b060000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba REC2', 'prueba-rec2', now()), (pg_temp.i('b0'), 'Vacío de Prueba REC2', 'prueba-rec2-b', now());
insert into public.company (id, account_id, legal_name, tax_id, is_active) values (pg_temp.i('c1'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011', true),
  (pg_temp.i('c2'), pg_temp.i('a0'), 'Sur Inventada, S.L.', 'B00000022', true), (pg_temp.i('c3'), pg_temp.i('a0'), 'Este Inventada, S.L.', 'B00000033', true), (pg_temp.i('c4'), pg_temp.i('a0'), 'Oeste Inventada, S.L.', 'B00000044', true);
insert into public.party (id, account_id, name) select pg_temp.i('f' || n), pg_temp.i('a0'), 'Cliente ' || n from generate_series(1, 4) n;
insert into public.conta_despacho_empresa (account_id, codigo, company_id, party_id) select pg_temp.i('a0'), '91' || n, pg_temp.i('c' || n), pg_temp.i('f' || n) from generate_series(1, 4) n;
-- Norte, Sur y el 5 (sin empresa en Sumied) están activos; Este, inactivo; Oeste, sin clasificar.
insert into public.party (id, account_id, name) values (pg_temp.i('f5'), pg_temp.i('a0'), 'Cinco Sin Empresa');
insert into public.conta_crm_cliente_estado (account_id, party_id, estado, porque) values (pg_temp.i('a0'), pg_temp.i('f1'), 'activo', 'Prueba'), (pg_temp.i('a0'), pg_temp.i('f2'), 'activo', 'Prueba'),
  (pg_temp.i('a0'), pg_temp.i('f5'), 'activo', 'Prueba'), (pg_temp.i('a0'), pg_temp.i('f3'), 'inactivo', 'Prueba');
insert into auth.users (id, email) values (pg_temp.i('e1'), 'jefa@prueba-rec2.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Jefa');
insert into public.conta_drive_conexion (account_id, activa, estado, control_mirado_at, control_entero_at) values (pg_temp.i('a0'), true, 'conectada', now(), now());
insert into public.conta_drive_carpeta (id, account_id, company_id, folder_id, desde, activa, ultima_pasada_at) values (pg_temp.i('d1'), pg_temp.i('a0'), pg_temp.i('c1'), 'carpetaInventada01', '2026-10-01', true, now());
insert into public.conta_drive_pasada (carpeta_id, por, empezada_at, acabada_at, quedan) values (pg_temp.i('d1'), 'reloj', now(), now(), 0);
insert into public.conta_drive_guardado (account_id, party_id, origen, mensaje_id, nombre, sha256, estado, folder_id, drive_id, guardado_at, creado_at) values
  (pg_temp.i('a0'), pg_temp.i('f1'), 'correo', pg_temp.i('01'), 'perdido.pdf', repeat('1', 64), 'guardado', 'otra', 'driveInventado01', now() - interval '3 days', now() - interval '3 days'),
  (pg_temp.i('a0'), pg_temp.i('f1'), 'correo', pg_temp.i('02'), 'visto.pdf', repeat('2', 64), 'guardado', 'n', 'driveInventado02', now() - interval '3 days', now() - interval '3 days'),
  (pg_temp.i('a0'), pg_temp.i('f1'), 'correo', pg_temp.i('03'), 'partido.pdf', repeat('3', 64), 'guardado', 'n', 'driveInventado03', now() - interval '3 days', now() - interval '3 days'),
  (pg_temp.i('a0'), pg_temp.i('f1'), 'correo', pg_temp.i('04'), 'dehoy.pdf', repeat('4', 64), 'guardado', 'n', 'driveInventado04', now(), now());
insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, estado) values
  (pg_temp.i('d1'), pg_temp.i('a0'), pg_temp.i('c1'), 'driveInventado02', 'm2', 'visto.pdf', 'no_se_lee'), (pg_temp.i('d1'), pg_temp.i('a0'), pg_temp.i('c1'), 'driveInventado03#1', 'm3#1', 'partido.pdf', 'factura');
-- Sin validar: la de Norte entró hace tres días; la de Sur, hoy, aunque su fecha es de octubre.
insert into public.supplier_invoice (id, account_id, company_id, status, issuer_name, invoice_date, created_at) values
  (pg_temp.i('81'), pg_temp.i('a0'), pg_temp.i('c1'), 'en_revision', 'Proveedor Inventado', '2026-12-30', now() - interval '3 days'), (pg_temp.i('82'), pg_temp.i('a0'), pg_temp.i('c2'), 'en_revision', 'Proveedor Inventado', '2026-10-02', now());
set local session_replication_role = origin;
do $$
declare v jsonb; t text; v_n int;
begin
  -- 1
  if (select array_agg(nombre) from public._conta_recorrido_docs(pg_temp.i('a0')) where tipo = 'guardado' and company_id = pg_temp.i('c1')) is distinct from array['perdido.pdf'] then
    raise exception 'REC2 1 · %', (select array_agg(nombre || ':' || grupo) from public._conta_recorrido_docs(pg_temp.i('a0')) where tipo = 'guardado'); end if;
  update public.conta_drive_pasada set quedan = 5 where carpeta_id = pg_temp.i('d1');
  if exists (select 1 from public._conta_recorrido_docs(pg_temp.i('a0')) where nombre = 'perdido.pdf') then raise exception 'REC2 1 · espera su turno y sale como perdido'; end if;
  update public.conta_drive_pasada set quedan = 0 where carpeta_id = pg_temp.i('d1');
  -- 2 · los activos, y qué les falta a cada uno.
  if (select jsonb_object_agg(nombre, to_jsonb(falta)) from public._conta_recorrido_obligados(pg_temp.i('a0'))) is distinct from
     '{"Cliente 1":["cegid"],"Cliente 2":["carpeta","cegid"],"Cinco Sin Empresa":["empresa","carpeta","cegid"]}'::jsonb then
    raise exception 'REC2 2 · %', (select jsonb_object_agg(nombre, to_jsonb(falta)) from public._conta_recorrido_obligados(pg_temp.i('a0'))); end if;
  v := public._conta_recorrido_aviso(pg_temp.i('a0')); t := v ->> 'texto';
  if v ->> 'asunto' <> 'A 3 clientes activos les falta carpeta, Sumied o Cegid' then raise exception 'REC2 2 · asunto: %', v ->> 'asunto'; end if;
  if t not like '%LES FALTA ALGO (3)%· Cinco Sin Empresa: empresa en Sumied, carpeta en lectura, Cegid%· Cliente 2: carpeta en lectura, Cegid%· Cliente 1: Cegid%' then raise exception 'REC2 2 · %', t; end if;
  if t ~ 'Este|Oeste|Cliente 3|Cliente 4' then raise exception 'REC2 2 · nombra a quien no está activo: %', t; end if;
  -- 3
  if t not like '%MÁS DE UN DÍA (1)%· Norte Inventada, S.L.: 1 sin llegar a Sumied, 1 sin validar%' then raise exception 'REC2 3 · %', t; end if;
  if t not like 'NO SE ESTÁ MIRANDO%Bitrix24%' then raise exception 'REC2 3 · entradas: %', t; end if;
  -- 7 · la pantalla: el activo sin empresa sale aunque no haya mandado nada; al resto se le filtra y se deshace; a un activo, no.
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e1'), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', pg_temp.i('e1')::text, true);
  perform public.conta_recorrido_filtrar(pg_temp.i('a0'), pg_temp.i('c4'), true, 'Jefa');
  select jsonb_object_agg(x ->> 'nombre', jsonb_build_array(x -> 'falta', x -> 'filtrado' ->> 'por')) into v from jsonb_array_elements(public.conta_recorrido_leer(pg_temp.i('a0')) -> 'clientes') x;
  if v is distinct from '{"Norte Inventada, S.L.":[["cegid"],null],"Sur Inventada, S.L.":[["carpeta","cegid"],null],"Este Inventada, S.L.":[null,null],"Oeste Inventada, S.L.":[null,"Jefa"],"Cinco Sin Empresa":[["empresa","carpeta","cegid"],null]}'::jsonb then
    raise exception 'REC2 7 · %', v; end if;
  perform public.conta_recorrido_filtrar(pg_temp.i('a0'), pg_temp.i('c4'), false);
  if exists (select 1 from public.conta_recorrido_filtrado where account_id = pg_temp.i('a0')) then raise exception 'REC2 7 · no se deshace'; end if;
  begin perform public.conta_recorrido_filtrar(pg_temp.i('a0'), pg_temp.i('c1'), true); raise exception 'REC2 7 · deja filtrar a un activo'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_recorrido_filtrar(pg_temp.i('b0'), pg_temp.i('c4'), true); raise exception 'REC2 7 · otra cuenta'; exception when insufficient_privilege then null; end;
  -- 4
  if public._conta_recorrido_avisar() <> 1 or public._conta_recorrido_avisar() <> 0 then raise exception 'REC2 4 · tenía que salir uno y solo uno'; end if;
  select count(*) into v_n from public.system_alert_queue where kind = 'conta_recorrido' and account_id = pg_temp.i('a0');
  if v_n <> 1 then raise exception 'REC2 4 · en la cola hay %', v_n; end if;
  -- 5 · otro despacho, con el correo y WhatsApp mirados y sin empresas.
  insert into public.conta_drive_conexion (account_id, activa, estado, control_mirado_at, control_entero_at) values (pg_temp.i('b0'), true, 'conectada', now(), now());
  insert into public.conta_crm_bitrix_copia (account_id, encendida, ultima_pasada_at) values (pg_temp.i('b0'), true, now());
  if public._conta_recorrido_aviso(pg_temp.i('b0')) is not null then raise exception 'REC2 5 · %', public._conta_recorrido_aviso(pg_temp.i('b0')); end if;
  -- 6
  if has_function_privilege('authenticated', 'public._conta_recorrido_aviso(uuid)', 'execute') or has_function_privilege('authenticated', 'public._conta_recorrido_docs(uuid)', 'execute')
     or has_function_privilege('anon', 'public._conta_recorrido_avisar()', 'execute') then raise exception 'REC2 6 · abiertas'; end if;
end $$;
\i supabase/vuelta-atras/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.down.sql
do $$ begin
  if to_regprocedure('public._conta_recorrido_aviso(uuid)') is not null then raise exception 'REC2 · la vuelta atrás deja el aviso'; end if;
  if to_regclass('public.conta_recorrido_filtrado') is not null then raise exception 'REC2 · la vuelta atrás deja la tabla'; end if;
  if exists (select 1 from public._conta_recorrido_docs(pg_temp.i('a0')) where nombre = 'perdido.pdf') then raise exception 'REC2 · la vuelta atrás no deja la de antes'; end if;
end $$;
select 'PRUEBA REC2: bien' as resultado;
rollback;
