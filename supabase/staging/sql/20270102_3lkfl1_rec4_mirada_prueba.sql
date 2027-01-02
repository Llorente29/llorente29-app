-- supabase/staging/sql/20270102_3lkfl1_rec4_mirada_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1700 (REC4 · cuántas carpetas tiene cada cliente activo) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REC4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T1700_3lkfl1_rec4_cuantas_carpetas_tiene_cada_uno.sql
\i supabase/migrations/20270102T1700_3lkfl1_rec4_cuantas_carpetas_tiene_cada_uno.sql
set local session_replication_role = replica;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9b080000-0000-4000-8000-0000000000' || n)::uuid $$;
delete from public.conta_drive_mirada;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba REC4', 'prueba-rec4', now());
insert into public.company (id, account_id, legal_name, trade_name, tax_id, is_active) values (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada Uno', 'Bar Ficticio', 'B00000071', true);
insert into public.party (id, account_id, name) select pg_temp.i('f' || n), pg_temp.i('a0'), 'Cliente ' || n from generate_series(1, 4) n;
insert into public.conta_despacho_empresa (account_id, codigo, company_id, party_id) values (pg_temp.i('a0'), '921', pg_temp.i('c1'), pg_temp.i('f1'));
insert into public.conta_crm_cliente_estado (account_id, party_id, estado, porque) select pg_temp.i('a0'), pg_temp.i('f' || n), case n when 4 then 'inactivo' else 'activo' end, 'Prueba' from generate_series(1, 4) n;
insert into public.conta_drive_conexion (account_id, activa, estado, carpeta_madre_id, correo) values (pg_temp.i('a0'), true, 'conectada', 'madreInventada01', 'despacho@inventado.test');
insert into public.conta_drive_cliente (account_id, party_id, folder_id, nombre, origen, creada_at) values (pg_temp.i('a0'), pg_temp.i('f1'), 'carpetaInventada01', 'Cliente 1', 'creada', '2027-01-02 10:50+00'), (pg_temp.i('a0'), pg_temp.i('f4'), 'carpetaInventada04', 'Cliente 4', 'apuntada', now());
insert into public.conta_drive_mirada (account_id) values (pg_temp.i('a0'));
set local session_replication_role = origin;
do $$
declare a uuid := pg_temp.i('a0'); j jsonb; t text;
begin
  -- 1 · Toca buscar: los tres activos, con su NIF y su nombre comercial, la suya, y las que ya son de alguien.
  j := public._conta_drive_mirada_tomar();
  if j ->> 'paso' <> 'buscar' or jsonb_array_length(j -> 'clientes') <> 3 or jsonb_array_length(j -> 'puestas') <> 1 or not (j -> 'ocupadas') @> '["carpetaInventada01","carpetaInventada04"]' then raise exception 'REC4 1 · %', j; end if;
  if not exists (select 1 from jsonb_array_elements(j -> 'clientes') c where c ->> 'nif' = 'B00000071' and c ->> 'comercial' = 'Bar Ficticio' and c -> 'nombres' = '["Cliente 1", "Empresa Inventada Uno"]') then raise exception 'REC4 1 · %', j -> 'clientes'; end if;
  if public._conta_drive_mirada_tomar() is not null then raise exception 'REC4 1 · dos a la vez'; end if;
  -- 2 · Un fallo se apunta; lo hallado se guarda, y lo de otra cuenta no.
  perform public._conta_drive_mirada_buscada(a, null, null, 'Google caído');
  if (select fallo from public.conta_drive_mirada where account_id = a) is distinct from 'Google caído' then raise exception 'REC4 2 · el fallo'; end if;
  if public._conta_drive_mirada_buscada(a, '{"carpetas": 9, "completa": true}', jsonb_build_array(
      jsonb_build_object('party_id', pg_temp.i('f1'), 'folder_id', 'carpetaInventada01', 'nombre', 'Cliente 1', 'ruta', 'CLIENTES', 'por', 'suya', 'en_clientes', true, 'de_varios', false, 'dentro', '[]'::jsonb),
      jsonb_build_object('party_id', pg_temp.i('f1'), 'folder_id', 'carpetaVieja0001', 'nombre', 'CLIENTE 1', 'ruta', 'Archivo', 'por', 'nombre', 'en_clientes', false, 'de_varios', false, 'dentro', '["d1","d2"]'::jsonb),
      jsonb_build_object('party_id', pg_temp.i('f2'), 'folder_id', 'carpetaParecida1', 'nombre', 'Dos', 'ruta', '', 'por', 'parte', 'en_clientes', false, 'de_varios', false, 'dentro', '[]'::jsonb),
      jsonb_build_object('party_id', gen_random_uuid(), 'folder_id', 'carpetaDeNadie01', 'nombre', 'X', 'ruta', '', 'por', 'nif', 'en_clientes', false, 'de_varios', false, 'dentro', '[]'::jsonb))) <> 3 then raise exception 'REC4 2 · guardadas'; end if;
  -- 3 · Toca mirarlas por dentro, las de fuera antes que las de Sumied.
  j := public._conta_drive_mirada_tomar(2);
  if j ->> 'paso' <> 'mirar' or jsonb_array_length(j -> 'filas') <> 2 or j -> 'filas' @> '[{"folder_id":"carpetaInventada01"}]' or not j -> 'filas' @> '[{"folder_id":"carpetaVieja0001","dentro":["d1","d2"]}]' then raise exception 'REC4 3 · %', j; end if;
  if public._conta_drive_mirada_vistas(a, jsonb_build_array(
      jsonb_build_object('party_id', pg_temp.i('f1'), 'folder_id', 'carpetaVieja0001', 'ficheros', 7, 'hay_mas', false, 'ultimo_en', now(), 'ultimo_persona_en', now(), 'dueno', 'despacho@inventado.test', 'se_puede_guardar', true,
        'manos', '[{"correo":"cliente@inventado.example","n":3}]'::jsonb, 'accesos', '[{"correo":"cliente@inventado.example","tipo":"user","rol":"writer","heredado":false,"dentro":true},{"correo":"otra@inventado.test","tipo":"user","rol":"writer","heredado":true,"dentro":false}]'::jsonb),
      jsonb_build_object('party_id', pg_temp.i('f2'), 'folder_id', 'carpetaParecida1', 'ficheros', 0, 'fallo', 'Drive: no'))) <> 1 then raise exception 'REC4 3 · quedan'; end if;
  if (select acabada_en from public.conta_drive_mirada where account_id = a) is not null then raise exception 'REC4 3 · acaba antes'; end if;
  perform public._conta_drive_mirada_tomar();
  if public._conta_drive_mirada_vistas(a, jsonb_build_array(jsonb_build_object('party_id', pg_temp.i('f1'), 'folder_id', 'carpetaInventada01', 'ficheros', 0))) <> 0 or public._conta_drive_mirada_tomar() is not null then raise exception 'REC4 3 · no acaba'; end if;
  -- 4 · Los números. Los del mismo dominio del despacho son el equipo; el cliente, no.
  select string_agg(orden || ':' || valor, ' ' order by orden) into t from public._conta_drive_mirada_numeros(a) where orden in (1, 2, 3, 4, 5, 10, 11, 15, 16, 17, 18, 20, 23, 26, 41, 44, 50, 51, 52, 56, 57, 80, 81, 82, 83);
  if t is distinct from '1:3 2:1 3:0 4:1 5:1 10:2 11:1 15:1 16:1 17:1 18:0 20:1 23:1 26:0 41:1 44:1 50:1 51:1 52:0 56:1 57:0 80:1 81:1 82:1 83:1' then raise exception 'REC4 4 · %', t; end if;
  -- 5 · Nadie de fuera lo lee ni lo llama.
  if has_function_privilege('authenticated', 'public._conta_drive_mirada_numeros(uuid)', 'execute') or has_function_privilege('anon', 'public._conta_drive_mirada_tomar(integer)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_drive_vista', 'select') then raise exception 'REC4 5 · abierto'; end if;
end $$;
\i supabase/vuelta-atras/20270102T1700_3lkfl1_rec4_cuantas_carpetas_tiene_cada_uno.down.sql
do $$ begin if to_regclass('public.conta_drive_vista') is not null or to_regprocedure('public._conta_drive_mirada_numeros(uuid)') is not null then raise exception 'REC4 · la vuelta atrás deja algo'; end if; end $$;
select 'PRUEBA REC4: bien' as resultado;
rollback;
