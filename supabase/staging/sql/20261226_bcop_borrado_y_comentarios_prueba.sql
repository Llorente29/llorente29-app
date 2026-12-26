-- supabase/staging/sql/20261226_bcop_borrado_y_comentarios_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1500 (BCOP, lo borrado en Bitrix24 y los comentarios). Todo en ROLLBACK, con la cuenta A.
--    1. en un tramo leído, falta lo que no está allí, y solo de ese tramo;
--    2. lo dado por borrado sale con su fecha en la ficha; si vuelve a estar, por el barrido o por un cambio, se recupera;
--    3. los comentarios entran una vez, con su fecha y su autor, sin mover la última actividad ni dejar eventos;
--    4. qué fichas toca mirar; y nadie con sesión llama a las del servidor.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  o uuid; r1 uuid; r2 uuid; j jsonb; n int; v text; antes timestamptz; ev int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BCOP: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  perform set_config('request.jwt.claims', '', true);
  perform public.conta_crm_bitrix_guardar(c, 'tipo', '[{"id":"t990","n":{"nombre":"Inventado","nombre_plural":"Inventados"}}]');
  perform public.conta_crm_bitrix_guardar(c, 't990', '[{"id":"5","n":{"titulo":"Inventada 5"}},{"id":"7","n":{"titulo":"Inventada 7"}},{"id":"60","n":{"titulo":"Inventada 60"}}]');
  perform public.conta_crm_bitrix_proyectar(c, 5000);
  select id into r1 from public.conta_crm_registro where account_id = c and externo_id = 't990:5';
  select id into r2 from public.conta_crm_registro where account_id = c and externo_id = 't990:7';
  if r1 is null or r2 is null or public.conta_crm_bitrix_vivas(c, 't990') <> 3 then raise exception 'PRUEBA · 0: no se han copiado.'; end if;

  -- 1
  j := public.conta_crm_bitrix_faltan(c, 't990', 0, 50, array['5']);
  if j -> 'faltan' <> '["7"]' then raise exception 'PRUEBA · 1: %', j; end if;
  if public.conta_crm_bitrix_faltan(c, 't990', 7, null, array['60']) -> 'faltan' <> '[]' then raise exception 'PRUEBA · 1: se sale del tramo.'; end if;
  begin perform public.conta_crm_bitrix_faltan(c, 'etapa', 0, null, '{}'); raise exception 'PRUEBA · 1: borra etapas.'; exception when others then if sqlerrm not like 'Solo se buscan%' then raise; end if; end;

  -- 2
  perform public.conta_crm_bitrix_guardar(c, 't990', '[{"id":"7","borrado":true}]');
  perform public.conta_crm_bitrix_proyectar(c, 5000);
  if (select externo_borrado_at is null or titulo <> 'Inventada 7' from public.conta_crm_registro where id = r2) then raise exception 'PRUEBA · 2: no sale borrada, o pierde el título.'; end if;
  if (public.conta_crm_bitrix_faltan(c, 't990', 0, 50, array['5', '7']) ->> 'vuelven')::int <> 1 then raise exception 'PRUEBA · 2: no vuelve.'; end if;
  perform public.conta_crm_bitrix_proyectar(c, 5000);
  if (select externo_borrado_at is not null from public.conta_crm_registro where id = r2) then raise exception 'PRUEBA · 2: sigue borrada.'; end if;
  perform public.conta_crm_bitrix_guardar(c, 't990', '[{"id":"7","borrado":true}]');
  perform public.conta_crm_bitrix_guardar(c, 't990', '[{"id":"7","n":{"titulo":"Inventada 7"}}]');
  if public.conta_crm_bitrix_vivas(c, 't990') <> 3 then raise exception 'PRUEBA · 2: llega viva y sigue borrada.'; end if;
  perform public.conta_crm_bitrix_proyectar(c, 5000);

  -- 3 y 4
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, activo) values (c, '99001', 'Uno inventado', true) on conflict do nothing;
  j := public.conta_crm_bitrix_comentarios_pendientes(c, 2000);
  if not j -> 'fichas' @> '[{"ficha":"t990:5","ultimo":0},{"ficha":"t990:7","ultimo":0}]' then raise exception 'PRUEBA · 4: no están pendientes: %', left(j::text, 300); end if;
  select ultima_actividad_at into antes from public.conta_crm_registro where id = r1;
  select count(*) into ev from public.conta_crm_evento where account_id = c;
  j := '[{"ficha":"t990:5","comentarios":[{"id":"31","at":"2026-01-02T10:00:00+01:00","autor":"99001","texto":"Hola inventado","ficheros":1},{"id":"32","at":"2026-01-03T10:00:00+01:00","autor":"404","texto":"Otro"}]},{"ficha":"t990:7","comentarios":[]}]';
  if public.conta_crm_bitrix_comentarios_guardar(c, j) <> 2 or public.conta_crm_bitrix_comentarios_guardar(c, j) <> 0 then raise exception 'PRUEBA · 3: se traen dos veces, o no se traen.'; end if;
  select string_agg(concat_ws('|', tipo, datos ->> 'autor', datos ->> 'texto', datos ->> 'ficheros', at at time zone 'UTC'), ' ; ' order by at) into v from public.conta_crm_actividad where registro_id = r1 and datos ? 'comentario_bitrix';
  if v <> 'sistema|Uno inventado|Hola inventado|1|2026-01-02 09:00:00 ; sistema|Otro|2026-01-03 09:00:00' then raise exception 'PRUEBA · 3: %', v; end if;
  if (select ultima_actividad_at from public.conta_crm_registro where id = r1) <> antes or (select count(*) from public.conta_crm_evento where account_id = c) <> ev then
    raise exception 'PRUEBA · 3: mueve la última actividad o despierta automatizaciones.'; end if;
  if public.conta_crm_bitrix_comentarios_pendientes(c, 2000) -> 'fichas' @> '[{"ficha":"t990:5"}]' then raise exception 'PRUEBA · 4: recién mirada y sigue pendiente.'; end if;
  update public.conta_crm_bitrix_ficha_mirada set mirada_at = now() - interval '7 hours' where account_id = c and ficha = 't990:5';
  if not public.conta_crm_bitrix_comentarios_pendientes(c, 2000) -> 'fichas' @> '[{"ficha":"t990:5","ultimo":32}]' then raise exception 'PRUEBA · 4: no se vuelve a mirar.'; end if;
  select count(*) into n from unnest(array['conta_crm_bitrix_guardar(uuid,text,jsonb)', 'conta_crm_bitrix_vivas(uuid,text)', 'conta_crm_bitrix_faltan(uuid,text,bigint,bigint,text[])',
    'conta_crm_bitrix_comentarios_pendientes(uuid,integer)', 'conta_crm_bitrix_comentarios_guardar(uuid,jsonb)']) f where has_function_privilege('authenticated', 'public.' || f, 'execute');
  if n <> 0 or has_table_privilege('authenticated', 'public.conta_crm_bitrix_comentario', 'select') then raise exception 'PRUEBA · 4: una persona puede llamarlas.'; end if;
  raise notice 'PRUEBA BCOP: bien.';
end $$;
rollback;
