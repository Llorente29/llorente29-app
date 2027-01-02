-- supabase/staging/sql/20270102_3lkfl1_rec5_compartidas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1830 (REC5 · las carpetas que comparten los clientes) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REC5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T1830_3lkfl1_rec5_las_que_comparten_los_clientes.sql
\i supabase/migrations/20270102T1830_3lkfl1_rec5_las_que_comparten_los_clientes.sql
set local session_replication_role = replica;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9b090000-0000-4000-8000-0000000000' || n)::uuid $$;
delete from public.conta_drive_compartida_busca;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba REC5', 'prueba-rec5', now());
insert into public.party (id, account_id, name) select pg_temp.i('f' || n), pg_temp.i('a0'), 'Cliente ' || n from generate_series(1, 2) n;
insert into public.conta_crm_cliente_estado (account_id, party_id, estado, porque) values (pg_temp.i('a0'), pg_temp.i('f1'), 'activo', 'Prueba'), (pg_temp.i('a0'), pg_temp.i('f2'), 'inactivo', 'Prueba');
insert into public.conta_drive_correo_remitente (account_id, correo, party_id) values (pg_temp.i('a0'), 'uno@inventado.example', pg_temp.i('f1')), (pg_temp.i('a0'), 'dos@inventado.example', pg_temp.i('f2'));
insert into public.conta_drive_conexion (account_id, activa, estado, carpeta_madre_id, correo) values (pg_temp.i('a0'), true, 'conectada', 'madreInventada01', 'despacho@inventado.test');
insert into public.conta_drive_compartida_busca (account_id) values (pg_temp.i('a0'));
set local session_replication_role = origin;
do $$
declare a uuid := pg_temp.i('a0'); j jsonb; t text;
begin
  j := public._conta_drive_compartidas_tomar();
  if j ->> 'paso' <> 'buscar' or public._conta_drive_compartidas_tomar() is not null then raise exception 'REC5 1 · %', j; end if;
  perform public._conta_drive_compartidas_fallo(a, 'Google caído');
  if public._conta_drive_compartidas_guardar(a, true, '[{"folder_id":"c1","nombre":"2026","dueno":"Uno@inventado.example","dentro":["d1"]},{"folder_id":"c2","nombre":"GESTOR","dueno":"dos@inventado.example","dentro":[]},
      {"folder_id":"c3","nombre":"Facturas","dueno":"nadie@inventado.example","dentro":[]},{"folder_id":"c4","nombre":"CLIENTES","dueno":"despacho@inventado.test","dentro":[]}]') <> 3 then raise exception 'REC5 2 · guardadas'; end if;
  if (select party_id from public.conta_drive_compartida where folder_id = 'c1') is distinct from pg_temp.i('f1') or (select motivo from public.conta_drive_compartida where folder_id = 'c3') is distinct from 'sin_cliente' then raise exception 'REC5 2 · de quién'; end if;
  j := public._conta_drive_compartidas_tomar(2);
  if j ->> 'paso' <> 'mirar' or jsonb_array_length(j -> 'filas') <> 2 or not j -> 'filas' @> '[{"folder_id":"c1","dentro":["d1"]}]' then raise exception 'REC5 3 · %', j; end if;
  if public._conta_drive_compartidas_vistas(a, jsonb_build_array(jsonb_build_object('folder_id', 'c1', 'ficheros', 5, 'ultimo_en', now(), 'se_puede_guardar', true), jsonb_build_object('folder_id', 'c2', 'ficheros', 1, 'ultimo_en', '2022-01-01'))) <> 1 then raise exception 'REC5 3 · quedan'; end if;
  perform public._conta_drive_compartidas_tomar();
  if public._conta_drive_compartidas_vistas(a, jsonb_build_array(jsonb_build_object('folder_id', 'c3', 'ficheros', 2, 'ultimo_en', now()))) <> 0 or public._conta_drive_compartidas_tomar() is not null then raise exception 'REC5 3 · no acaba'; end if;
  select string_agg(orden || ':' || valor, ' ' order by orden) into t from public._conta_drive_compartidas_numeros(a);
  if t is distinct from '1:3 2:1 3:1 4:1 5:1 6:1 7:0 8:1 9:1 10:5 11:1 12:1 13:1 14:0 15:0 16:1 17:1 18:0' then raise exception 'REC5 4 · %', t; end if;
  if has_function_privilege('authenticated', 'public._conta_drive_compartidas_numeros(uuid)', 'execute') or has_table_privilege('authenticated', 'public.conta_drive_compartida', 'select') then raise exception 'REC5 5 · abierto'; end if;
end $$;
\i supabase/vuelta-atras/20270102T1830_3lkfl1_rec5_las_que_comparten_los_clientes.down.sql
do $$ begin if to_regclass('public.conta_drive_compartida') is not null or to_regprocedure('public._conta_drive_compartidas_numeros(uuid)') is not null then raise exception 'REC5 · la vuelta atrás deja algo'; end if; end $$;
select 'PRUEBA REC5: bien' as resultado;
rollback;
