-- supabase/staging/sql/20270102_3lkfl1_rec1_recorrido_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1100 (REC1 · qué falta por llegar). En una transacción con ROLLBACK. Todo inventado.
--   1 · Cada entrada sale con su grupo y a nombre de quien toca. 2 · Lo que llegó bien no sale. 3 · Lo que no se comprueba se dice con su porqué. 4 · Los recuentos son los de la
--   lista que se abre, cliente a cliente. 5 · El cortado dice su total. 6 · Solo un administrador o encargado de la cuenta; otro, no. 7 · Otra cuenta no se cuela.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T1100_3lkfl1_rec1_recorrido.sql
\i supabase/migrations/20270102T1100_3lkfl1_rec1_recorrido.sql
set local session_replication_role = replica;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9b040000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba REC1', 'prueba-rec1', now()), (pg_temp.i('b0'), 'Ajena de Prueba REC1', 'prueba-rec1-b', null);
insert into auth.users (id, email) values (pg_temp.i('e1'), 'jefa@prueba-rec1.example'), (pg_temp.i('e2'), 'turno@prueba-rec1.example'), (pg_temp.i('e3'), 'fuera@prueba-rec1.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Jefa'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Turno'), (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'De fuera');
-- Norte (c1, ficha f1) y Sur (c2) llevan la contabilidad aquí; Este (f3) no; Oeste (f4) la lleva en la otra cuenta (c4).
insert into public.company (id, account_id, legal_name, tax_id, is_active) values (pg_temp.i('c1'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Sur Inventada, S.L.', 'B00000022', true),
  (pg_temp.i('c4'), pg_temp.i('b0'), 'Oeste Inventada, S.L.', 'B00000044', true);
insert into public.party (id, account_id, name, tax_id) values (pg_temp.i('f1'), pg_temp.i('a0'), 'Norte Inventada', 'B00000011'), (pg_temp.i('f3'), pg_temp.i('a0'), 'Este Inventada', 'B00000033'), (pg_temp.i('f4'), pg_temp.i('a0'), 'Oeste Inventada', 'B00000044');
insert into public.conta_despacho_empresa (account_id, codigo, company_id, party_id) values (pg_temp.i('a0'), '901', pg_temp.i('c1'), pg_temp.i('f1')), (pg_temp.i('a0'), '904', pg_temp.i('c4'), pg_temp.i('f4'));
-- El correo del despacho.
insert into public.conta_crm_canal_buzon (id, account_id, user_id, correo) values (pg_temp.i('d1'), pg_temp.i('a0'), pg_temp.i('e1'), 'docs@prueba-rec1.example');
insert into public.conta_drive_correo (buzon_id, gmail_id, account_id, estado, motivo, party_id, asunto, de, momento_at, adjuntos) values
  (pg_temp.i('d1'), 'g1', pg_temp.i('a0'), 'falta', 'no_guardado', pg_temp.i('f1'), 'Dos papeles', 'norte@prueba.example', now(), '[{"n":"uno.pdf","e":"falta","m":"error"},{"n":"dos.pdf","e":"guardado"},{"n":"tres.pdf","e":"falta"}]'),
  (pg_temp.i('d1'), 'g2', pg_temp.i('a0'), 'falta', 'sin_cliente', null, 'Sin dueño', 'nadie@prueba.example', now(), '[]'),
  (pg_temp.i('d1'), 'g3', pg_temp.i('a0'), 'completo', null, pg_temp.i('f1'), 'Bien', 'norte@prueba.example', now(), '[{"n":"bien.pdf","e":"guardado"}]'),
  (pg_temp.i('d1'), 'g4', pg_temp.i('a0'), 'mirando', null, pg_temp.i('f3'), 'En ello', 'este@prueba.example', now(), '[]'),
  (pg_temp.i('d1'), 'g5', pg_temp.i('a0'), 'falta', 'sin_carpeta', pg_temp.i('f4'), 'Oeste', 'oeste@prueba.example', now(), '[]');
-- WhatsApp: uno de Este que falta y uno de Norte ya copiado.
insert into public.conta_drive_whatsapp (account_id, ref, nombre, momento_at, archivos, party_id, estado, motivo, adjuntos) values
  (pg_temp.i('a0'), 'bitrix:1', 'Este', now(), '[]', pg_temp.i('f3'), 'falta', 'fallo', '[{"n":"foto.jpg","e":"falta","m":"fallo"}]'),
  (pg_temp.i('a0'), 'bitrix:2', 'Norte', now(), '[]', pg_temp.i('f1'), 'completo', null, '[{"n":"bien.jpg","e":"guardado"}]');
-- Copiado a la carpeta: el de Norte se lee y no sale; los de Este (sin empresa, y dado de baja) y Oeste, sí, menos el que ya entró en la bandeja. Uno de la cola, atascado.
insert into public.conta_crm_cliente_estado (account_id, party_id, estado, porque) values (pg_temp.i('a0'), pg_temp.i('f3'), 'inactivo', 'Prueba');
insert into public.conta_drive_guardado (account_id, party_id, origen, mensaje_id, nombre, sha256, estado, motivo, folder_id, guardado_at, creado_at) values
  (pg_temp.i('a0'), pg_temp.i('f1'), 'correo', pg_temp.i('01'), 'norte.pdf', repeat('1', 64), 'guardado', null, 'n', now(), now()),
  (pg_temp.i('a0'), pg_temp.i('f3'), 'correo', pg_temp.i('02'), 'este1.pdf', repeat('2', 64), 'guardado', null, 'e', now(), now()), (pg_temp.i('a0'), pg_temp.i('f3'), 'correo', pg_temp.i('03'), 'este2.pdf', repeat('3', 64), 'guardado', null, 'e', now(), now()),
  (pg_temp.i('a0'), pg_temp.i('f3'), 'correo', pg_temp.i('04'), 'entro.pdf', repeat('4', 64), 'guardado', null, 'e', now(), now()), (pg_temp.i('a0'), pg_temp.i('f4'), 'whatsapp', pg_temp.i('05'), 'oeste.jpg', repeat('5', 64), 'guardado', null, 'o', now(), now()),
  (pg_temp.i('a0'), pg_temp.i('f3'), 'whatsapp', null, 'atascado.pdf', repeat('6', 64), 'pendiente', null, null, null, now() - interval '3 days');
insert into public.document_inbox (account_id, channel, status, sha256, file_name, supplier_invoice_id) values (pg_temp.i('a0'), 'subida', 'factura', repeat('4', 64), 'entro.pdf', pg_temp.i('71'));
-- Drive: Norte tiene carpeta leída; Sur, ninguna.
insert into public.conta_drive_carpeta (id, account_id, company_id, folder_id, desde, activa, ultima_pasada_at) values (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c1'), 'carpetaInventada01', '2026-10-01', true, now());
insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, estado, texto, visto_at) values
  (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c1'), 'ficheroInventado01', 'm1', 'roto.pdf', 'error', 'No se ha podido leer.', now() - interval '1 day'),
  (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c1'), 'ficheroInventado01', 'm2', 'roto.pdf', 'factura', null, now()), -- se arregló después: no sale
  (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c1'), 'ficheroInventado02', 'm3', 'foto.pdf', 'no_se_lee', 'No se lee.', now()),
  (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c1'), 'ficheroInventado03', 'm4', 'contrato.pdf', 'no_es_factura', 'Es un contrato.', now());
insert into public.conta_drive_pasada (carpeta_id, por, empezada_at, acabada_at, quedan) values (pg_temp.i('d2'), 'reloj', now(), now(), 7);
-- La bandeja: una sin destino, una de hace un minuto, una ya factura.
insert into public.document_inbox (id, account_id, company_id, channel, status, file_name, email_id) values
  (pg_temp.i('61'), pg_temp.i('a0'), null, 'correo', 'sin_destino', 'suelta.pdf', 'x1'), (pg_temp.i('62'), pg_temp.i('a0'), pg_temp.i('c2'), 'subida', 'leyendo', 'ahora.pdf', null),
  (pg_temp.i('63'), pg_temp.i('a0'), pg_temp.i('c2'), 'portal', 'error', 'portal.pdf', null);
insert into public.document_inbox (id, account_id, company_id, channel, status, file_name, email_id, supplier_invoice_id) values (pg_temp.i('64'), pg_temp.i('a0'), pg_temp.i('c1'), 'correo', 'factura', 'd.pdf', 'drive:x', pg_temp.i('71'));
insert into public.conta_portal_subida (account_id, party_id, ruta, nombre, estado) values (pg_temp.i('a0'), pg_temp.i('f3'), 'x', 'este.pdf', 'sin_buzon');
insert into public.payroll_inbox (account_id, company_id, status) values (pg_temp.i('a0'), pg_temp.i('c2'), 'unmatched');
-- Sin validar: una de Drive (Norte) y una a mano (Sur). La descartada, no.
insert into public.supplier_invoice (id, account_id, company_id, status, issuer_name, invoice_number, inbox_id, grand_total) values
  (pg_temp.i('71'), pg_temp.i('a0'), pg_temp.i('c1'), 'en_revision', 'Proveedor Inventado', 'F1', pg_temp.i('64'), 121), (pg_temp.i('72'), pg_temp.i('a0'), pg_temp.i('c2'), 'borrador', 'Proveedor Inventado', 'F2', null, 10);
insert into public.supplier_invoice (id, account_id, company_id, status, issuer_name, discarded_at, discard_reason, status_before_discard) values (pg_temp.i('73'), pg_temp.i('a0'), pg_temp.i('c1'), 'descartada', 'Proveedor Inventado', now(), 'prueba', 'borrador');
-- Lo de la otra cuenta no puede salir.
insert into public.document_inbox (account_id, company_id, channel, status, file_name) values (pg_temp.i('b0'), pg_temp.i('c4'), 'subida', 'error', 'ajeno.pdf');
set local session_replication_role = origin;

create function pg_temp.soy(n text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(n), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', pg_temp.i(n)::text, true); end $$;
do $$ begin execute format('grant usage on schema %s to authenticated', pg_my_temp_schema()::regnamespace); end $$;
select pg_temp.soy('e1');
set local role authenticated;
do $$
declare v jsonb := public.conta_recorrido_leer(pg_temp.i('a0')); c jsonb; d jsonb; v_n integer; v_m integer;
  n constant jsonb := (select jsonb_object_agg(x ->> 'nombre', x) from jsonb_array_elements(v -> 'clientes') x);
begin
  -- 1, 2 y 7 · cada cual con lo suyo, exacto.
  if (select jsonb_agg(x order by x::text) from jsonb_array_elements(n -> 'Norte Inventada, S.L.' -> 'docs') x) is distinct from
     (select jsonb_agg(x order by x::text) from jsonb_array_elements('[[1,"correo","falta",2],[1,"drive","aparte",1],[1,"drive","curso",7],[1,"drive","falta",1],[2,"drive","falta",1]]'::jsonb) x) then
    raise exception 'REC1 1 · Norte: %', n -> 'Norte Inventada, S.L.' -> 'docs'; end if;
  if (select jsonb_agg(x order by x::text) from jsonb_array_elements(n -> 'Sur Inventada, S.L.' -> 'docs') x) is distinct from
     (select jsonb_agg(x order by x::text) from jsonb_array_elements('[[1,"a_mano","curso",1],[1,"portal","falta",1],[1,"nominas","falta",1],[2,"a_mano","falta",1]]'::jsonb) x) then
    raise exception 'REC1 1 · Sur: %', n -> 'Sur Inventada, S.L.' -> 'docs'; end if;
  if (select jsonb_agg(x order by x::text) from jsonb_array_elements(n -> 'Sin cliente conocido' -> 'docs') x) is distinct from
     (select jsonb_agg(x order by x::text) from jsonb_array_elements('[[1,"correo","falta",1],[1,"facturas","falta",1]]'::jsonb) x) then
    raise exception 'REC1 1 · Sin cliente: %', n -> 'Sin cliente conocido' -> 'docs'; end if;
  if n -> 'Este Inventada' ->> 'contabilidad' <> 'ninguna' or jsonb_array_length(n -> 'Este Inventada' -> 'docs') <> 4 or not n -> 'Este Inventada' -> 'docs' @> '[[1,"whatsapp","falta",2],[1,"correo","guardado",2]]' then raise exception 'REC1 1 · Este: %', n -> 'Este Inventada'; end if;
  if n -> 'Oeste Inventada' ->> 'contabilidad' <> 'otra_cuenta' or jsonb_array_length(n -> 'Oeste Inventada' -> 'docs') <> 2 or not n -> 'Oeste Inventada' -> 'docs' @> '[[1,"whatsapp","falta",1]]' then raise exception 'REC1 7 · Oeste: %', n -> 'Oeste Inventada'; end if;
  if jsonb_array_length(v -> 'clientes') <> 5 then raise exception 'REC1 1 · clientes: %', v -> 'clientes'; end if;
  -- 3 · lo que no se comprueba.
  if n -> 'Norte Inventada, S.L.' -> 'sin' ? '1' then raise exception 'REC1 3 · la carpeta de Norte se ha leído: %', n -> 'Norte Inventada, S.L.' -> 'sin'; end if;
  if coalesce(n -> 'Sur Inventada, S.L.' -> 'sin' ->> '1', '') not like '%carpeta de Drive%' then raise exception 'REC1 3 · Sur: %', n -> 'Sur Inventada, S.L.' -> 'sin'; end if;
  if coalesce(n -> 'Norte Inventada, S.L.' -> 'sin' ->> '3', '') not like 'Esta empresa no tiene puesta la subida a Cegid.%' then raise exception 'REC1 3 · Cegid: %', n -> 'Norte Inventada, S.L.' -> 'sin'; end if;
  if not (v -> 'fuentes' ? 'correo') or not (v -> 'fuentes' ? 'whatsapp') or not (v -> 'fuentes' ? 'personales') then raise exception 'REC1 3 · entradas: %', v -> 'fuentes'; end if;
  -- 4 · los recuentos, los de la lista.
  for c in select * from jsonb_array_elements(v -> 'clientes') loop
    d := public.conta_recorrido_cliente(pg_temp.i('a0'), c ->> 'clave');
    select coalesce(sum((x ->> 3)::int), 0) into v_n from jsonb_array_elements(c -> 'docs') x;
    select coalesce(sum((x ->> 'n')::int), 0) into v_m from jsonb_array_elements(d -> 'docs') x;
    if v_n <> v_m or v_n = 0 then raise exception 'REC1 4 · % cuenta % y abre %', c ->> 'nombre', v_n, v_m; end if;
    if exists (select 1 from jsonb_array_elements(d -> 'docs') x where coalesce(x ->> 'motivo', '') = '') then raise exception 'REC1 4 · sin motivo: %', d; end if;
  end loop;
  -- 5 · cortada, dice cuántos hay.
  d := public.conta_recorrido_cliente(pg_temp.i('a0'), pg_temp.i('c1')::text, 1);
  if not exists (select 1 from jsonb_array_elements(d -> 'docs') x where x ->> 'paso' = '1' and x ->> 'grupo' = 'falta' and (x ->> 'total')::int = 3) then raise exception 'REC1 5 · %', d; end if;
  -- 6 · a la cuenta ajena no llega, ni a las de dentro.
  begin perform public.conta_recorrido_leer(pg_temp.i('b0')); raise exception 'REC1 6 · ha leído una cuenta ajena'; exception when insufficient_privilege then null; end;
  begin perform * from public._conta_recorrido_docs(pg_temp.i('a0')); raise exception 'REC1 6 · la de dentro está abierta'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.soy('e2');
set local role authenticated;
do $$ begin
  begin perform public.conta_recorrido_leer(pg_temp.i('a0')); raise exception 'REC1 6 · un trabajador lo lee'; exception when insufficient_privilege then null; end;
  begin perform public.conta_recorrido_cliente(pg_temp.i('a0'), 'sin'); raise exception 'REC1 6 · un trabajador abre'; exception when insufficient_privilege then null; end;
end $$;
reset role;
\i supabase/vuelta-atras/20270102T1100_3lkfl1_rec1_recorrido.down.sql
do $$ begin if exists (select 1 from pg_proc where proname like '%conta_recorrido%') then raise exception 'REC1 · la vuelta atrás deja algo'; end if; end $$;
select 'PRUEBA REC1: bien' as resultado;
rollback;
