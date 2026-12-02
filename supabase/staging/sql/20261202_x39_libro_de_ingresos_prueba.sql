-- supabase/staging/sql/20261202_x39_libro_de_ingresos_prueba.sql
--
-- SOLO STAGING. Prueba del X39 (20261202T1840_x39_libro_de_ingresos). Todo en una transacción con ROLLBACK: staging no
-- cambia. Solo añade (public.conta_erp10_libro_ingresos y public.conta_erp10_salida_modo_poner): no cambia nada que exista.
--
-- En la gestoría del núcleo (semilla K02), con su usuario administrador, todo inventado (T11):
--   0. La forma: una sola firma, sus permisos; la tabla con su RLS.
--   1. Por sus caminos (regla 10): sin fila, la empresa no tiene modo (plan general); «libro de ingresos» sin actividad
--      o sin grupo, para con su porqué; con actividad 2 y grupo 01 (y la serie 3 en el 02), queda y lo dice la frase
--      (regla 8); otra vez lo mismo no escribe nada (misma fecha); un grupo que no es un código, para; «plan general»
--      guarda la actividad y los grupos para la próxima vez; un usuario de otra cuenta no la ve.
--   2. La vuelta atrás: la función y la tabla ya no están.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X39: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · La forma ---------------------------------------------------------------------------------
do $$
declare f constant text := 'public.conta_erp10_salida_modo_poner(uuid, text, text, jsonb, text)';
begin
  if to_regprocedure(f) is null then raise exception 'PRUEBA X39 · 0: falta %.', f; end if;
  if (select count(*) from pg_proc where proname = 'conta_erp10_salida_modo_poner') <> 1 then raise exception 'PRUEBA X39 · 0: más de una firma (regla 2).'; end if;
  if has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA X39 · 0: anon puede ejecutar %.', f; end if;
  if not has_function_privilege('authenticated', f, 'execute') then raise exception 'PRUEBA X39 · 0: authenticated no puede ejecutar %.', f; end if;
  if to_regclass('public.conta_erp10_libro_ingresos') is null then raise exception 'PRUEBA X39 · 0: falta la tabla.'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.conta_erp10_libro_ingresos'::regclass) then raise exception 'PRUEBA X39 · 0: la tabla sin RLS.'; end if;
  if has_table_privilege('authenticated', 'public.conta_erp10_libro_ingresos', 'insert') then raise exception 'PRUEBA X39 · 0: authenticated puede escribir en la tabla.'; end if;
  raise notice 'PRUEBA X39 · 0 bien: una sola firma, sus permisos, la tabla con RLS y sin escritura directa.';
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Por sus caminos ----------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; t1 timestamptz; t2 timestamptz; ok boolean;
begin
  if exists (select 1 from public.conta_erp10_libro_ingresos where company_id = emp) then raise exception 'PRUEBA X39 · 1: la empresa del núcleo ya tiene fila.'; end if;

  ok := false;
  begin perform public.conta_erp10_salida_modo_poner(emp, 'libro_ingresos', null, '{"*":"01"}', 'Prueba X39');
  exception when sqlstate '22023' then ok := sqlerrm like 'Falta la actividad%'; end;
  if not ok then raise exception 'PRUEBA X39 · 1: sin actividad tiene que parar con su porqué.'; end if;

  ok := false;
  begin perform public.conta_erp10_salida_modo_poner(emp, 'libro_ingresos', '2', '{}', 'Prueba X39');
  exception when sqlstate '22023' then ok := sqlerrm like 'Falta el grupo%'; end;
  if not ok then raise exception 'PRUEBA X39 · 1: sin grupo tiene que parar con su porqué.'; end if;

  ok := false;
  begin perform public.conta_erp10_salida_modo_poner(emp, 'libro_ingresos', '2', '{"*":"INGRESOS DE EXPLOTACIÓN"}', 'Prueba X39');
  exception when sqlstate '22023' then ok := sqlerrm like 'El grupo de ingresos es su código%'; end;
  if not ok then raise exception 'PRUEBA X39 · 1: un grupo que no es un código tiene que parar.'; end if;

  ok := false;
  begin perform public.conta_erp10_salida_modo_poner(emp, 'otro', null, null, 'Prueba X39');
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA X39 · 1: un modo que no existe tiene que parar.'; end if;

  v := public.conta_erp10_salida_modo_poner(emp, 'libro_ingresos', ' 2 ', '{"*":" 01 ","3":"02"}', 'Prueba X39');
  if v ->> 'modo' <> 'libro_ingresos' or v ->> 'actividad' <> '2' or v -> 'grupos' <> '{"*":"01","3":"02"}'::jsonb then
    raise exception 'PRUEBA X39 · 1: no ha quedado lo pedido: %', v;
  end if;
  if v ->> 'texto' <> 'Libro de ingresos (autónomo): sale un solo Excel de facturas emitidas, con la actividad 2 y el grupo de ingresos 01 (la serie 3, el 02). Sin subcuentas ni asientos.' then
    raise exception 'PRUEBA X39 · 1: la frase no dice lo que ha quedado: %', v ->> 'texto';
  end if;
  select cambiado_en into t1 from public.conta_erp10_libro_ingresos where company_id = emp;
  if (select cambiado_por_nombre from public.conta_erp10_libro_ingresos where company_id = emp) <> 'Prueba X39' then raise exception 'PRUEBA X39 · 1: no apunta quién.'; end if;

  perform public.conta_erp10_salida_modo_poner(emp, 'libro_ingresos', '2', '{"*":"01","3":"02"}', 'Otro');
  select cambiado_en into t2 from public.conta_erp10_libro_ingresos where company_id = emp;
  if (select cambiado_por_nombre from public.conta_erp10_libro_ingresos where company_id = emp) <> 'Prueba X39' then raise exception 'PRUEBA X39 · 1: lo mismo otra vez no tiene que escribir.'; end if;

  v := public.conta_erp10_salida_modo_poner(emp, 'plan_general', null, null, 'Prueba X39');
  if v ->> 'modo' <> 'plan_general' or v ->> 'actividad' <> '2' or v -> 'grupos' <> '{"*":"01","3":"02"}'::jsonb then
    raise exception 'PRUEBA X39 · 1: el plan general tiene que guardar la actividad y los grupos: %', v;
  end if;
  if v ->> 'texto' not like 'Plan general (con cuentas)%' then raise exception 'PRUEBA X39 · 1: la frase del plan general: %', v ->> 'texto'; end if;
  raise notice 'PRUEBA X39 · 1 bien: para sin actividad, sin grupo, con un grupo que no es código y con un modo raro; queda y lo dice; lo mismo no escribe; el plan general guarda lo de antes.';
end $$;

-- Un usuario de otra cuenta no la ve.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.conta_erp10_libro_ingresos where company_id = 'c0e20000-0000-4000-8000-0000000000e2') then
    raise exception 'PRUEBA X39 · 1: otro usuario ve la fila de la empresa.';
  end if;
  raise notice 'PRUEBA X39 · 1 bien: otro usuario no ve la fila.';
end $$;
reset role;

-- 2 · La vuelta atrás ----------------------------------------------------------------------------
\i supabase/vuelta-atras/20261202T1840_x39_libro_de_ingresos.down.sql
do $$ begin
  if to_regclass('public.conta_erp10_libro_ingresos') is not null or to_regprocedure('public.conta_erp10_salida_modo_poner(uuid, text, text, jsonb, text)') is not null then
    raise exception 'PRUEBA X39 · 2: la vuelta atrás tiene que quitar la tabla y la función.';
  end if;
  raise notice 'PRUEBA X39 · 2 bien: vuelta atrás, ni la tabla ni la función.';
end $$;

rollback;
