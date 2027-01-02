-- supabase/staging/sql/20270102_3lkfl1_rec3_carpeta_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1500 (REC3 · la carpeta desde el primer día: _conta_activos_a_punto, _conta_drive_activos_sin_carpeta, _conta_drive_activo_mirado y
-- _conta_recorrido_aviso) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
--   1 · Apagado, no hace nada. 2 · Encendido, toca a los activos sin carpeta y a nadie más. 3 · La dudosa se apunta, sale en el aviso y no se repite el mismo día.
--   4 · La empresa de un activo entra a leerse sin Cegid, y al tenerlo se termina de preparar. 5 · Con la carpeta puesta, se busca para leerla enseguida. 6 · Nadie de fuera las llama.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REC3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.sql
\i supabase/migrations/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.sql
\i supabase/migrations/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.sql
set local session_replication_role = replica;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9b070000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba REC3', 'prueba-rec3', now());
insert into public.company (id, account_id, legal_name, tax_id, is_active) select pg_temp.i('c' || n), pg_temp.i('a0'), 'Empresa Inventada ' || n, 'B0000007' || n, true from generate_series(1, 4) n;
insert into public.party (id, account_id, name) select pg_temp.i('f' || n), pg_temp.i('a0'), 'Cliente ' || n from generate_series(1, 5) n;
insert into public.conta_despacho_empresa (account_id, codigo, company_id, party_id) select pg_temp.i('a0'), '92' || n, pg_temp.i('c' || n), pg_temp.i('f' || n) from generate_series(1, 4) n;
-- 1 y 5 (sin empresa), activos sin carpeta; 2, activo con una en lectura; 3, activo con la suya apuntada; 4, inactivo.
insert into public.conta_crm_cliente_estado (account_id, party_id, estado, porque) select pg_temp.i('a0'), pg_temp.i('f' || n), case n when 4 then 'inactivo' else 'activo' end, 'Prueba' from generate_series(1, 5) n;
insert into public.conta_drive_conexion (account_id, activa, estado, carpeta_madre_id) values (pg_temp.i('a0'), true, 'conectada', 'madreInventada01');
insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde, activa) values (pg_temp.i('a0'), pg_temp.i('c2'), 'carpetaInventada02', '2026-10-01', true);
insert into public.conta_drive_cliente (account_id, party_id, folder_id, nombre, origen) values (pg_temp.i('a0'), pg_temp.i('f3'), 'carpetaInventada03', 'Cliente 3', 'apuntada');
set local session_replication_role = origin;
do $$
declare a uuid := pg_temp.i('a0'); v uuid[]; t text;
begin
  -- 1
  perform public._conta_activos_a_punto(500);
  if exists (select 1 from public._conta_drive_activos_sin_carpeta(a)) or exists (select 1 from public.conta_cliente_a_punto where account_id = a) then raise exception 'REC3 1 · apagado y hace algo'; end if;
  -- 2
  update public.conta_drive_conexion set carpetas_de_activos = true where account_id = a;
  select array_agg(x order by x) into v from public._conta_drive_activos_sin_carpeta(a) x;
  if v is distinct from array[pg_temp.i('f1'), pg_temp.i('f5')] then raise exception 'REC3 2 · %', v; end if;
  if (select count(*) from public._conta_drive_activos_sin_carpeta(a, 1)) <> 1 then raise exception 'REC3 2 · el límite'; end if;
  -- 3
  perform public._conta_drive_activo_mirado(a, pg_temp.i('f5'), 'Puede que ya tenga carpeta: Cinco antigua.');
  if exists (select 1 from public._conta_drive_activos_sin_carpeta(a) x where x = pg_temp.i('f5')) then raise exception 'REC3 3 · se repite el mismo día'; end if;
  t := public._conta_recorrido_aviso(a) ->> 'texto';
  if t not like '%· Cliente 5: empresa en Sumied, carpeta en lectura, Cegid. Puede que ya tenga carpeta: Cinco antigua.%' then raise exception 'REC3 3 · %', t; end if;
  update public.conta_drive_sin_carpeta set mirado_en = now() - interval '21 hours' where account_id = a;
  if not exists (select 1 from public._conta_drive_activos_sin_carpeta(a) x where x = pg_temp.i('f5')) then raise exception 'REC3 3 · no se vuelve a mirar'; end if;
  -- 4
  perform public._conta_activos_a_punto(500); perform public._conta_activos_a_punto(500); perform public.conta_clientes_a_punto(500);
  select string_agg(right(company_id::text, 2) || ':' || drive || ':' || solas || ':' || antes_de_cegid, ' ' order by company_id) into t from public.conta_cliente_a_punto where account_id = a;
  if t is distinct from 'c1:por_buscar:no_toca:true c2:a_mano:no_toca:true c3:por_buscar:no_toca:true' then raise exception 'REC3 4 · %', t; end if;
  set local session_replication_role = replica;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, codigo_erp10, largo_subcuenta, desde) values (pg_temp.i('c1'), a, '99071', 8, '2026-10-01');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (pg_temp.i('c1'), a, 'directa_simplificada');
  insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde, activa, automatica) values (a, pg_temp.i('c1'), 'carpetaInventada01', '2026-10-01', true, true);
  set local session_replication_role = origin;
  perform public._conta_activos_a_punto(500); perform public.conta_clientes_a_punto(500); perform public._conta_activos_a_punto(500);
  select drive || ':' || solas || ':' || antes_de_cegid into t from public.conta_cliente_a_punto where company_id = pg_temp.i('c1');
  if t is distinct from 'a_mano:encendida:false' or not exists (select 1 from public.company_purchase_setting where company_id = pg_temp.i('c1') and post_safe_invoices) then raise exception 'REC3 4 · con Cegid: %', t; end if;
  -- 5
  delete from public.conta_drive_carpeta where company_id = pg_temp.i('c1');
  update public.conta_cliente_a_punto set drive = 'sin_carpeta', drive_mirado_en = now() where company_id = pg_temp.i('c1');
  perform public._conta_drive_activo_mirado(a, pg_temp.i('f5'), null);
  if exists (select 1 from public.conta_drive_sin_carpeta where account_id = a) then raise exception 'REC3 5 · sigue apuntado'; end if;
  perform public._conta_drive_activo_mirado(a, pg_temp.i('f1'), null);
  if (select drive_mirado_en from public.conta_cliente_a_punto where company_id = pg_temp.i('c1')) is not null then raise exception 'REC3 5 · espera al día siguiente'; end if;
  if not exists (select 1 from public.conta_drive_por_buscar(500) b where b.company_id = pg_temp.i('c1')) then raise exception 'REC3 5 · no se busca'; end if;
  -- 6
  if has_function_privilege('authenticated', 'public._conta_drive_activos_sin_carpeta(uuid,integer)', 'execute') or has_function_privilege('authenticated', 'public._conta_drive_activo_mirado(uuid,uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_activos_a_punto(integer)', 'execute') then raise exception 'REC3 6 · abiertas'; end if;
end $$;
-- REC3b · el encendido y su vuelta atrás, sobre este despacho (los demás de la base, desconectados mientras dura la prueba).
update public.conta_drive_conexion set activa = false where account_id <> pg_temp.i('a0');
update public.conta_drive_conexion set carpetas_de_activos = false;
\i supabase/migrations/20270102T1510_3lkfl1_rec3b_encender_las_carpetas.sql
do $$ begin if not (select carpetas_de_activos from public.conta_drive_conexion where account_id = pg_temp.i('a0')) then raise exception 'REC3b · no enciende'; end if; end $$;
\i supabase/vuelta-atras/20270102T1510_3lkfl1_rec3b_encender_las_carpetas.down.sql
do $$ begin if exists (select 1 from public.conta_drive_conexion where carpetas_de_activos) then raise exception 'REC3b · no apaga'; end if; end $$;
\i supabase/vuelta-atras/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.down.sql
do $$ begin
  if to_regclass('public.conta_drive_sin_carpeta') is not null then raise exception 'REC3 · la vuelta atrás deja la tabla'; end if;
  if to_regprocedure('public._conta_activos_a_punto(integer)') is not null then raise exception 'REC3 · la vuelta atrás deja la función'; end if;
  perform public.conta_clientes_a_punto(500); perform public._conta_recorrido_aviso(pg_temp.i('a0'));
end $$;
select 'PRUEBA REC3: bien' as resultado;
rollback;
