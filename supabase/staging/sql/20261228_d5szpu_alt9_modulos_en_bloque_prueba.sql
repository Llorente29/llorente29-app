-- supabase/staging/sql/20261228_d5szpu_alt9_modulos_en_bloque_prueba.sql
--
-- sin usuario: la identidad se pone con request.jwt.claims; los datos de partida necesitan al dueño de las tablas.
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con la asesoría de la semilla P01 y datos INVENTADOS (T11). Prueba de
-- 20261228T2345_d5szpu_alt9_modulos_en_bloque, sobre public.conta_alta_bloque_crear, public.conta_semaforo_guardar_lectura y public.conta_alta_bloque_item:
--   a. cada clase entra solo en su modalidad: módulos en «modulos», directa normal en «normal», la simplificada en las dos suyas, y el resto fuera;
--   b. la lectura con tipo 3 no quita a nadie del semáforo y devuelve al que se quitó por eso; la de tipo 0 lo quita, como antes;
--   c. dos pasadas y la vuelta atrás, con un ítem de módulos ya dentro.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA alt9: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA alt9: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
create function pg_temp.huella() returns text language sql as $f$
  select md5(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure) || pg_get_functiondef('public.conta_semaforo_guardar_lectura(uuid,text,jsonb,text)'::regprocedure)) $f$;
create temp table _antes on commit drop as select pg_temp.huella() h, strpos(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure), 'ALT9') > 0 ya;
\i supabase/migrations/20261228T2345_d5szpu_alt9_modulos_en_bloque.sql
create temp table _una on commit drop as select pg_temp.huella() h;
\i supabase/migrations/20261228T2345_d5szpu_alt9_modulos_en_bloque.sql
do $$ begin if (select h from _una) <> pg_temp.huella() then raise exception 'c: la segunda pasada ha cambiado algo.'; end if; end $$;

do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  r jsonb; c text[]; t text;
begin
  delete from public.conta_alta_bloque where account_id = d;
  insert into public.conta_semaforo_autonomo (account_id, codigo, origen, tipo_contabilidad, lectura, leido_en)
  select d, (900100 + k)::text, 'pegado', (array[1, 2, 3, 0, null])[k], '{"actividad":{"ejercicio":2026,"tramo":1,"movimientos":7}}', now() from generate_series(1, 5) k;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);

  -- a · lo que no pasa, uno a uno y con su porqué
  foreach c slice 1 in array array[
    ['900101', 'modulos', 'no está en módulos'], ['900102', 'simplificada', 'está en módulos'], ['900102', 'normal', 'está en módulos'], ['900103', 'simplificada', 'está en directa normal'],
    ['900103', 'modulos', 'está en directa normal'], ['900104', 'normal', 'sin tipo de contabilidad'], ['900105', 'modulos', 'sin tipo de contabilidad'], ['900101', 'otra', 'falta elegir la modalidad']] loop
    begin
      perform public.conta_alta_bloque_crear(d, jsonb_build_array(jsonb_build_object('codigo', c[1], 'regimen', c[2])), 'x');
      raise exception 'a: el % en % ha entrado.', c[1], c[2] using errcode = 'P0001';
    exception when sqlstate '22023' then
      if strpos(sqlerrm, c[3]) = 0 then raise exception 'a: el % en % se para por otra cosa: %', c[1], c[2], sqlerrm; end if;
    end;
  end loop;
  -- …y lo que sí
  r := public.conta_alta_bloque_crear(d, '[{"codigo":"900101","regimen":"simplificada"},{"codigo":"900102","regimen":"modulos"},{"codigo":"900103","regimen":"normal"}]', 'Los tres');
  select string_agg(codigo || ':' || regimen, ',' order by codigo) into t from public.conta_alta_bloque_item where lote_id = (r ->> 'lote_id')::uuid;
  if t is distinct from '900101:simplificada,900102:modulos,900103:normal' then raise exception 'a: el lote no es el pedido: %', t; end if;

  -- b · la lectura
  update public.conta_semaforo_autonomo set quitado_en = now(), quitado_motivo = 'no_es_autonomo' where account_id = d and codigo = '900103';
  r := public.conta_semaforo_guardar_lectura(d, '900103', '{"nombre":"Normal Inventado","tipoContabilidad":3}', null);
  if (r ->> 'es_autonomo')::boolean is not true or exists (select 1 from public.conta_semaforo_autonomo where account_id = d and codigo = '900103' and (quitado_en is not null or quitado_motivo is not null)) then
    raise exception 'b: el de directa normal sigue quitado: %', r; end if;
  r := public.conta_semaforo_guardar_lectura(d, '900104', '{"nombre":"General Inventada","tipoContabilidad":0}', null);
  if (r ->> 'es_autonomo')::boolean is not false or not exists (select 1 from public.conta_semaforo_autonomo where account_id = d and codigo = '900104' and quitado_motivo = 'no_es_autonomo') then
    raise exception 'b: el de contabilidad general no se ha quitado: %', r; end if;
end $$;

-- c · la vuelta atrás sin ningún ítem de módulos: la regla vuelve a ser la de antes
savepoint sin_modulos;
delete from public.conta_alta_bloque_item where regimen = 'modulos';
\i supabase/vuelta-atras/20261228T2345_d5szpu_alt9_modulos_en_bloque.down.sql
do $$ begin
  if (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.conta_alta_bloque_item'::regclass and conname = 'conta_alta_bloque_item_regimen_check') ~ 'modulos' then
    raise exception 'c: sin ítems de módulos, la regla no vuelve a la de antes.'; end if;
end $$;
rollback to savepoint sin_modulos;

-- …y con el ítem de módulos dentro, el lote sigue
\i supabase/vuelta-atras/20261228T2345_d5szpu_alt9_modulos_en_bloque.down.sql
do $$ begin
  if not (select ya from _antes) and (select h from _antes) <> pg_temp.huella() then raise exception 'c: la vuelta atrás no deja las funciones como estaban.'; end if;
  if strpos(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure), 'ALT9') > 0 then raise exception 'c: conta_alta_bloque_crear sigue cambiada.'; end if;
  update public.conta_alta_bloque_item set estado = 'en_curso', reservado_desde = now() where regimen = 'modulos' and codigo = '900102';   -- el lote sigue
  if not found then raise exception 'c: se ha perdido el ítem de módulos.'; end if;
end $$;
select 'PRUEBA alt9: bien' as resultado;
rollback;
