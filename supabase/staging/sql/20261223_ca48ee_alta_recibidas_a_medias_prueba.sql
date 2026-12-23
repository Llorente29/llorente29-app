-- supabase/staging/sql/20261223_ca48ee_alta_recibidas_a_medias_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con la asesoría de la semilla P01 y datos INVENTADOS. Prueba de
-- 20261223T0610_ca48ee_alta_recibidas_a_medias sobre public.conta_alta_bloque_item y public.conta_alta_bloque:
--   a. los que tienen empresa y les faltan las recibidas vuelven a la cola del lote parado, con lo hecho; el lote sigue parado;
--   b. no vuelven: el que no tiene empresa, el que falló por otra cosa, el que ya entró en otro lote ni el que ya tenía sus recibidas;
--   c. la segunda vez, nada; con todos los lotes acabados, se reabre el último;
--   d. el código de la recibida sale igual con el índice, y lo usa;
--   e. la vuelta atrás deja cada ítem y cada lote como estaban, y no toca al que ya se ha vuelto a pasar.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA a medias: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA a medias: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
\i supabase/migrations/20261219T1850_pehk3v_alt7a_alta_en_bloque.sql
\i supabase/migrations/20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche.sql
\i supabase/migrations/20261221T2340_9wg07y_alta_bloque_sin_tope.sql
delete from public.conta_alta_bloque;
create temp table _v (que text, lote uuid, item uuid);
do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1'; emp uuid; l1 uuid; l2 uuid;
  hecho constant jsonb := '{"alta":{"ok":true,"n":1},"ingresos":{"ok":true,"n":3},"bienes":{"ok":true,"n":0},"recibidas":{"ok":false,"n":0,"sqlstate":"57014"}}';
begin
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (d, 'EMPRESA DE PRUEBA A MEDIAS', 'X0000061M', 'nif_es', 'self_employed', true) returning id into emp;
  insert into public.conta_alta_bloque (account_id, estado, n_items, ok_por, ok_por_nombre, ok_texto, acabado_en, creado_en) values (d, 'acabado', 6, adm, 'Prueba', 'Prueba', now(), now() - interval '1 day') returning id into l1;
  insert into public.conta_alta_bloque (account_id, estado, n_items, ok_por, ok_por_nombre, ok_texto, frenado_causa, frenado_n, frenado_en) values (d, 'frenado', 2, adm, 'Prueba', 'Prueba', 'traer_recibidas_57014', 4, now()) returning id into l2;
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, estado, causa, causa_texto, intentos, company_id, pasos) values
    (l1, d, '900001', 1, 'normal', now(), 'fallo', 'traer_recibidas_57014', 'x', 3, emp, hecho),
    (l1, d, '900002', 2, 'normal', now(), 'fallo', 'erp10_5xx', 'x', 3, null, '{}'),
    (l1, d, '900003', 3, 'normal', now(), 'fallo', 'propuesta_iae', 'x', 1, emp, hecho),
    (l1, d, '900004', 4, 'normal', now(), 'fallo', 'erp10_tarde', 'x', 3, emp, hecho),
    (l1, d, '900005', 5, 'normal', now(), 'fallo', 'erp10_5xx', 'x', 3, emp, jsonb_set(hecho, '{recibidas,ok}', 'true')),
    (l1, d, '900006', 6, 'normal', now(), 'en_prueba', null, null, 0, emp, '{}'),
    (l2, d, '900004', 1, 'normal', now(), 'en_prueba', null, null, 0, emp, '{}'),
    (l2, d, '900007', 2, 'normal', now(), 'fallo', 'traer_recibidas_57014', 'x', 3, emp, hecho);
  insert into _v values ('l1', l1, null), ('l2', l2, null);
end $$;
create temp table _i0 as select id, lote_id, estado, causa, causa_texto, intentos, pasos from public.conta_alta_bloque_item;
create temp table _b0 as select id, estado, n_items from public.conta_alta_bloque;
\i supabase/migrations/20261223T0610_ca48ee_alta_recibidas_a_medias.sql
\i supabase/migrations/20261223T0610_ca48ee_alta_recibidas_a_medias.sql
do $$
declare v text;
begin
  select string_agg(i.codigo || ':' || case when i.lote_id = (select lote from _v where que = 'l2') then 'abierto' else 'viejo' end, ',' order by i.codigo) into v from public.conta_alta_bloque_item i where i.estado = 'pendiente';
  if v is distinct from '900001:abierto,900007:abierto' then raise exception 'a/b: vuelven a la cola %', v; end if;
  if exists (select 1 from public.conta_alta_bloque_item where estado = 'pendiente' and (intentos <> 0 or company_id is null or pasos #>> '{alta,ok}' <> 'true' or pasos #>> '{_antes,causa}' <> 'traer_recibidas_57014')) then raise exception 'a: no guarda lo hecho.'; end if;
  if (select string_agg(estado || n_items, ',' order by creado_en) from public.conta_alta_bloque) <> 'acabado5,frenado3' then raise exception 'a: los lotes: %', (select string_agg(estado || n_items, ',' order by creado_en) from public.conta_alta_bloque); end if;
end $$;
-- d · el índice
do $$
declare d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_debe text; v text;
begin
  select 'FAC-' || lpad((coalesce(max((regexp_replace(code, '\D', '', 'g'))::int) filter (where code ~ '^FAC-\d+$'), 0) + 1)::text, 5, '0') into v_debe from public.supplier_invoice where account_id = d;
  if public.next_supplier_invoice_code(d) <> v_debe then raise exception 'd: el código no sale igual.'; end if;
  set local enable_seqscan = off;
  for v in execute $q$explain select max((regexp_replace(code, '\D', '', 'g'))::integer) from public.supplier_invoice where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and code ~ '^FAC-\d+$'$q$ loop
    if strpos(v, 'supplier_invoice_codigo_numero') > 0 then v_debe := 'usado'; end if;
  end loop;
  set local enable_seqscan = on;
  if v_debe <> 'usado' then raise exception 'd: el número siguiente no usa el índice.'; end if;
end $$;
-- e · la vuelta atrás, entera
savepoint e;
\i supabase/vuelta-atras/20261223T0610_ca48ee_alta_recibidas_a_medias.down.sql
do $$ begin
  if exists ((select id, lote_id, estado, causa, causa_texto, intentos, pasos from public.conta_alta_bloque_item) except (select * from _i0)) then raise exception 'e: algún ítem no vuelve a como estaba.'; end if;
  if exists ((select id, estado, n_items from public.conta_alta_bloque) except (select * from _b0)) then raise exception 'e: algún lote no vuelve a como estaba.'; end if;
  if to_regclass('public.supplier_invoice_codigo_numero') is not null then raise exception 'e: el índice sigue.'; end if;
end $$;
-- c · sin ningún lote abierto, se reabre el último; y al volver atrás, acabado otra vez
update public.conta_alta_bloque set estado = 'acabado', acabado_en = now();
\i supabase/migrations/20261223T0610_ca48ee_alta_recibidas_a_medias.sql
do $$ begin
  if (select estado from public.conta_alta_bloque where id = (select lote from _v where que = 'l2')) <> 'esperando' then raise exception 'c: no reabre el último lote.'; end if;
end $$;
\i supabase/vuelta-atras/20261223T0610_ca48ee_alta_recibidas_a_medias.down.sql
do $$ begin if exists (select 1 from public.conta_alta_bloque where estado <> 'acabado') then raise exception 'c: el lote no vuelve a acabado.'; end if; end $$;
rollback to savepoint e;
update public.conta_alta_bloque_item set estado = 'en_prueba' where codigo = '900001';
\i supabase/vuelta-atras/20261223T0610_ca48ee_alta_recibidas_a_medias.down.sql
do $$ begin
  if (select estado from public.conta_alta_bloque_item where codigo = '900001') <> 'en_prueba' then raise exception 'e: toca al que ya se ha vuelto a pasar.'; end if;
end $$;
select 'PRUEBA recibidas a medias: bien' as resultado;
rollback;
