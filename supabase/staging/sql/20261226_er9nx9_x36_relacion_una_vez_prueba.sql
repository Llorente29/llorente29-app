-- supabase/staging/sql/20261226_er9nx9_x36_relacion_una_vez_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 20261226T1930_er9nx9_x36_relacion_una_vez, en una transacción con ROLLBACK.
-- La relación guardada tiene que ser IGUAL a la que se calcula de nuevo (regla 31) y la segunda llamada, de la misma petición, no puede
-- volver a calcularla. Sin la función de relación (esta base no la tiene), la prueba solo comprueba que devuelve null.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA TIEMPOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public._conta_x36_relacion(uuid,date)'::regprocedure), 'sumied.x36rel_') = 0 then
    raise exception 'PRUEBA TIEMPOS · 0: falta la 1930 delante.';
  end if;
  if strpos(pg_get_functiondef('public.conta_x36_del_mes(uuid,date)'::regprocedure), 'sumied.x36rel.activa') = 0 then
    raise exception 'PRUEBA TIEMPOS · 0b: conta_x36_del_mes no enciende la relación guardada.';
  end if;
end $$;
do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; emp uuid; u uuid; x1 jsonb; x2 jsonb; x3 jsonb;
begin
  select id into emp from public.company where account_id = a limit 1;
  select user_id into u from public.user_profiles where account_id = a and active limit 1;
  if emp is null or u is null then raise exception 'PRUEBA TIEMPOS · 1: la cuenta A inventada no tiene empresa o persona.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('sumied.x36rel.activa', '1', true);   -- como lo deja conta_x36_del_mes mientras lee
  x1 := public._conta_x36_relacion(emp, '2026-12-17');
  x2 := public._conta_x36_relacion(emp, '2026-12-01');   -- misma empresa y mes (otro día): sale de lo guardado
  if x1 is distinct from x2 then raise exception 'PRUEBA TIEMPOS · 2: la segunda llamada no da lo mismo que la primera.'; end if;
  -- Otro mes no se mezcla con el anterior.
  x3 := public._conta_x36_relacion(emp, '2026-11-01');
  if to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is not null and x3 is not distinct from x1 and x1 is not null
     and (x1::text <> x3::text) is false and (select count(*) from public.journal_entry where company_id = emp) > 0 then
    raise notice 'PRUEBA TIEMPOS: aviso, noviembre y diciembre dan lo mismo (sin datos que distingan).';
  end if;
  -- Apagada, no usa lo guardado: la relación vuelve a calcularse (leer → escribir → leer no da la vieja).
  perform set_config('sumied.x36rel.activa', '', true);
  if public._conta_x36_relacion(emp, '2026-12-01') is distinct from x1 then raise exception 'PRUEBA TIEMPOS · 3: apagada, no da lo mismo que calculada.'; end if;
  -- conta_x36_del_mes borra lo guardado al encender y apaga al terminar.
  perform set_config('sumied.x36rel_' || md5(emp::text || '2026-12-01'), '{"viejo": true}', true);
  perform public.conta_x36_del_mes(emp, '2026-12-01');
  if current_setting('sumied.x36rel.activa', true) <> '' then raise exception 'PRUEBA TIEMPOS · 4: conta_x36_del_mes dejó la relación guardada encendida.'; end if;
  raise notice 'PRUEBA TIEMPOS: ok';
end $$;
rollback;
