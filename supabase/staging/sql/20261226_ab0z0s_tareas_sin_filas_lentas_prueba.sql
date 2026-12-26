-- supabase/staging/sql/20261226_ab0z0s_tareas_sin_filas_lentas_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 20261226T2000_ab0z0s_tareas_sin_filas_lentas, entera en una transacción con ROLLBACK.
-- Con la función nueva puesta, conta_crm_tareas da LO MISMO que la de antes (regla 31): se lee, se pone la vieja desde su respaldo,
-- se lee otra vez y se comparan fila a fila. En la semilla P01 (despacho …a0).
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA TIEMPOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_crm_tareas(uuid,text,jsonb,integer)'::regprocedure), '_conta_crm_tarea_cifras') = 0 then
    raise exception 'PRUEBA TIEMPOS · 0: falta la 2000 delante.';
  end if;
end $$;

do $$
declare u uuid; a uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; x int; y int; n int;
begin
  select user_id into u from public.user_profiles where account_id = a and active limit 1;
  if u is null then raise exception 'PRUEBA TIEMPOS · 1: la asesoría de la semilla P01 no tiene a nadie.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  create temp table nuevo on commit drop as select * from public.conta_crm_tareas(a, 'todas', '{}'::jsonb, 2000);
  perform public._restaurar_funcion('public.conta_crm_tareas(uuid,text,jsonb,integer)', '20261226T2000_ab0z0s_tareas_sin_filas_lentas');
  create temp table viejo on commit drop as select * from public.conta_crm_tareas(a, 'todas', '{}'::jsonb, 2000);
  select count(*) into x from (select * from nuevo except select * from viejo) q;
  select count(*) into y from (select * from viejo except select * from nuevo) q;
  select count(*) into n from viejo;
  if x <> 0 or y <> 0 then raise exception 'PRUEBA TIEMPOS · 2: la lista nueva no da lo mismo que la vieja (% y %).', x, y; end if;
  raise notice 'PRUEBA TIEMPOS: ok (% tareas iguales)', n;
end $$;
rollback;
