-- supabase/staging/sql/20261130_bq1_pestana_bloqueo_prueba.sql
--
-- SOLO STAGING. Prueba del BQ1 (20261130T1706_bq1_pestana_bloqueo y 20261130T1707_bq1_pestana_bloqueo_datos), que
-- el ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
--   1. Lo que crea y los permisos: tres tablas con RLS y dos funciones; ni anon ni authenticated; la lista y los
--      intentos sin nombres ni correos.
--   2. Los datos: exactamente los usuarios 1 y 547 del portal de QBO, con su motivo, y a quién se avisa.
--   3. La regla: bloqueado → bloqueado y el intento apuntado (paso limpio, ficha); no bloqueado → sigue y nada
--      apuntado; el mismo número en OTRO portal no está bloqueado; mayúsculas y espacios no lo esquivan.
--   3b. El aviso: el primer intento de cada usuario lo reserva y dice a quién; los siguientes en 15 minutos, no; otro
--      usuario, sí; pasados 15 minutos, otra vez; sin dirección, no se avisa y se apunta «sin_destino»; el resultado
--      del correo queda en el intento.
--   4. Como usuario (authenticated) y como anon: no puede preguntar ni leer las tablas.
--   5. Las vueltas atrás (los ficheros de verdad): primero las filas, después función y tablas.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BQ1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 1 · Lo que crea y los permisos
do $$ begin
  if to_regclass('public.conta_bitrix_pestana_bloqueado') is null or to_regclass('public.conta_bitrix_pestana_bloqueo_intento') is null
     or to_regclass('public.conta_bitrix_pestana_bloqueo_ajuste') is null then
    raise exception 'PRUEBA BQ1 · 1: falta una tabla';
  end if;
  if to_regprocedure('public.conta_bitrix_pestana_bloqueo(text,text,text,text)') is null
     or to_regprocedure('public.conta_bitrix_pestana_bloqueo_avisado(bigint,text,text)') is null then raise exception 'PRUEBA BQ1 · 1: falta una función'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.conta_bitrix_pestana_bloqueado'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.conta_bitrix_pestana_bloqueo_intento'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.conta_bitrix_pestana_bloqueo_ajuste'::regclass) then
    raise exception 'PRUEBA BQ1 · 1: las tablas van con RLS';
  end if;
  if has_table_privilege('anon', 'public.conta_bitrix_pestana_bloqueado', 'select') or has_table_privilege('authenticated', 'public.conta_bitrix_pestana_bloqueado', 'select')
     or has_table_privilege('anon', 'public.conta_bitrix_pestana_bloqueo_intento', 'select') or has_table_privilege('authenticated', 'public.conta_bitrix_pestana_bloqueo_intento', 'select')
     or has_table_privilege('authenticated', 'public.conta_bitrix_pestana_bloqueado', 'insert') or has_table_privilege('authenticated', 'public.conta_bitrix_pestana_bloqueado', 'delete')
     or has_table_privilege('anon', 'public.conta_bitrix_pestana_bloqueo_ajuste', 'select') or has_table_privilege('authenticated', 'public.conta_bitrix_pestana_bloqueo_ajuste', 'select')
     or has_function_privilege('anon', 'public.conta_bitrix_pestana_bloqueo(text,text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_bitrix_pestana_bloqueo(text,text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_bitrix_pestana_bloqueo_avisado(bigint,text,text)', 'execute') then
    raise exception 'PRUEBA BQ1 · 1: ni anon ni authenticated tocan las tablas ni la función';
  end if;
  if not has_function_privilege('service_role', 'public.conta_bitrix_pestana_bloqueo(text,text,text,text)', 'execute') then
    raise exception 'PRUEBA BQ1 · 1: el servidor (service_role) tiene que poder preguntar';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public'
              and table_name in ('conta_bitrix_pestana_bloqueado', 'conta_bitrix_pestana_bloqueo_intento') and column_name ~ 'nombre|correo|email|token') then
    raise exception 'PRUEBA BQ1 · 1: las tablas no guardan nombres, correos ni tokens';
  end if;
  raise notice 'PRUEBA BQ1 · 1 OK: tres tablas con RLS y dos funciones, solo el servidor; sin nombres ni correos';
end $$;

-- 2 · Los datos
do $$ declare n int; begin
  select count(*) into n from public.conta_bitrix_pestana_bloqueado
   where portal = 'crm.asesoriaqbo.es' and usuario_id in ('1', '547') and motivo = 'bloqueado por decisión de Julio';
  if n <> 2 then raise exception 'PRUEBA BQ1 · 2: esperaba los usuarios 1 y 547 de crm.asesoriaqbo.es, hay %', n; end if;
  if exists (select 1 from public.conta_bitrix_pestana_bloqueado where portal = 'crm.asesoriaqbo.es' and usuario_id not in ('1', '547')) then
    raise exception 'PRUEBA BQ1 · 2: hay otros usuarios bloqueados en el portal de QBO';
  end if;
  if (select count(*) from public.conta_bitrix_pestana_bloqueo_ajuste where clave = 'aviso_para' and valor ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') <> 1 then
    raise exception 'PRUEBA BQ1 · 2: falta a quién avisar';
  end if;
  raise notice 'PRUEBA BQ1 · 2 OK: bloqueados el 1 y el 547 del portal de QBO, y a quién avisar';
end $$;

-- 3 · La regla
do $$ declare n0 int; n1 int; r jsonb; begin
  select count(*) into n0 from public.conta_bitrix_pestana_bloqueo_intento;
  r := public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '1', 'leer', 'empresa 1495');
  if (r->>'bloqueado')::boolean is not true then raise exception 'PRUEBA BQ1 · 3: el 1 tenía que estar bloqueado: %', r; end if;
  if (public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '547', 'hacer_suelto', 'contacto 7')->>'bloqueado')::boolean is not true then raise exception 'PRUEBA BQ1 · 3: el 547 tenía que estar bloqueado'; end if;
  if (public.conta_bitrix_pestana_bloqueo('  CRM.AsesoriaQBO.es ', '547', 'Leer; drop table x', 'empresa 1; drop')->>'bloqueado')::boolean is not true then raise exception 'PRUEBA BQ1 · 3: mayúsculas y espacios no lo esquivan'; end if;
  select count(*) into n1 from public.conta_bitrix_pestana_bloqueo_intento;
  if n1 - n0 <> 3 then raise exception 'PRUEBA BQ1 · 3: esperaba 3 intentos apuntados, hay %', n1 - n0; end if;
  if not exists (select 1 from public.conta_bitrix_pestana_bloqueo_intento where usuario_id = '547' and paso = 'leerdroptablex' and portal = 'crm.asesoriaqbo.es' and ficha is null) then
    raise exception 'PRUEBA BQ1 · 3: el paso se apunta limpio, el portal en minúscula y una ficha rara no se apunta';
  end if;
  if not exists (select 1 from public.conta_bitrix_pestana_bloqueo_intento where usuario_id = '1' and ficha = 'empresa 1495' and paso = 'leer') then
    raise exception 'PRUEBA BQ1 · 3: la ficha se apunta';
  end if;
  if public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '2', 'leer', 'empresa 1495') <> '{"bloqueado": false}'::jsonb then raise exception 'PRUEBA BQ1 · 3: el 2 no está bloqueado'; end if;
  if (public.conta_bitrix_pestana_bloqueo('otro.bitrix24.es', '1', 'leer')->>'bloqueado')::boolean then raise exception 'PRUEBA BQ1 · 3: el 1 de otro portal no está bloqueado'; end if;
  if (public.conta_bitrix_pestana_bloqueo(null, null, null)->>'bloqueado')::boolean then raise exception 'PRUEBA BQ1 · 3: sin portal ni usuario no está bloqueado'; end if;
  select count(*) into n0 from public.conta_bitrix_pestana_bloqueo_intento;
  if n0 <> n1 then raise exception 'PRUEBA BQ1 · 3: quien no está bloqueado no se apunta'; end if;
  raise notice 'PRUEBA BQ1 · 3 OK: bloqueado → bloqueado y apuntado con su ficha; no bloqueado → sigue y nada apuntado';
end $$;

-- 3b · El aviso: como mucho uno por usuario cada 15 minutos
do $$ declare r jsonb; para text; begin
  delete from public.conta_bitrix_pestana_bloqueo_intento;
  select valor into para from public.conta_bitrix_pestana_bloqueo_ajuste where clave = 'aviso_para';
  r := public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '1', 'leer', 'empresa 1495');
  if (r->>'avisar')::boolean is not true or r->>'para' is distinct from para or r->>'intento' is null then raise exception 'PRUEBA BQ1 · 3b: el primero avisa: %', r; end if;
  perform public.conta_bitrix_pestana_bloqueo_avisado((r->>'intento')::bigint, 'enviado', null);
  if (select aviso from public.conta_bitrix_pestana_bloqueo_intento where id = (r->>'intento')::bigint) <> 'enviado' then raise exception 'PRUEBA BQ1 · 3b: el resultado se apunta'; end if;
  r := public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '1', 'hacer', 'empresa 1495');
  if (r->>'avisar')::boolean or r ? 'para' and r->>'para' is not null then raise exception 'PRUEBA BQ1 · 3b: el segundo en 15 minutos no avisa: %', r; end if;
  r := public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '547', 'leer', 'empresa 1495');
  if (r->>'avisar')::boolean is not true then raise exception 'PRUEBA BQ1 · 3b: otro usuario sí avisa'; end if;
  perform public.conta_bitrix_pestana_bloqueo_avisado((r->>'intento')::bigint, 'no_enviado', 'Resend no contesta');
  r := public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '547', 'leer', 'empresa 1495');
  if (r->>'avisar')::boolean then raise exception 'PRUEBA BQ1 · 3b: un correo que no salió también cuenta para los 15 minutos'; end if;
  update public.conta_bitrix_pestana_bloqueo_intento set at = now() - interval '16 minutes' where usuario_id = '1';
  r := public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '1', 'leer', 'empresa 1495');
  if (r->>'avisar')::boolean is not true then raise exception 'PRUEBA BQ1 · 3b: pasados 15 minutos, otra vez'; end if;
  if (select count(*) from public.conta_bitrix_pestana_bloqueo_intento where aviso = 'no_toca') <> 2 then raise exception 'PRUEBA BQ1 · 3b: los que no avisan quedan como «no_toca»'; end if;
  delete from public.conta_bitrix_pestana_bloqueo_ajuste where clave = 'aviso_para';
  update public.conta_bitrix_pestana_bloqueo_intento set at = now() - interval '1 hour';
  r := public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '1', 'leer', 'empresa 1495');
  if (r->>'avisar')::boolean or (r->>'bloqueado')::boolean is not true
     or (select aviso from public.conta_bitrix_pestana_bloqueo_intento where id = (r->>'intento')::bigint) <> 'sin_destino' then
    raise exception 'PRUEBA BQ1 · 3b: sin dirección no se avisa, sigue bloqueado y queda «sin_destino»: %', r;
  end if;
  insert into public.conta_bitrix_pestana_bloqueo_ajuste (clave, valor) values ('aviso_para', para);
  raise notice 'PRUEBA BQ1 · 3b OK: un correo por usuario cada 15 minutos, con su resultado; sin dirección, ninguno';
end $$;

-- 4 · Como usuario y como anon
set local role authenticated;
do $$ begin
  begin
    perform public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '1', 'leer', null);
    raise exception 'PRUEBA BQ1 · 4: una sesión ha preguntado';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.conta_bitrix_pestana_bloqueado;
    raise exception 'PRUEBA BQ1 · 4: una sesión ha leído la lista';
  exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA BQ1 · 4 OK (authenticated): ni pregunta ni lee la lista';
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from public.conta_bitrix_pestana_bloqueo_intento;
    raise exception 'PRUEBA BQ1 · 4: anon ha leído los intentos';
  exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA BQ1 · 4 OK (anon): no lee nada';
end $$;
reset role;

-- 5 · Las vueltas atrás, los ficheros de verdad
\i supabase/vuelta-atras/20261130T1708_bq1_pestana_bloqueo_aviso.down.sql
do $$ begin
  if exists (select 1 from public.conta_bitrix_pestana_bloqueo_ajuste) then raise exception 'PRUEBA BQ1 · 5: queda la dirección del aviso'; end if;
end $$;
\i supabase/vuelta-atras/20261130T1707_bq1_pestana_bloqueo_datos.down.sql
do $$ begin
  if exists (select 1 from public.conta_bitrix_pestana_bloqueado where portal = 'crm.asesoriaqbo.es') then raise exception 'PRUEBA BQ1 · 5: quedan filas'; end if;
  if (public.conta_bitrix_pestana_bloqueo('crm.asesoriaqbo.es', '1', 'leer')->>'bloqueado')::boolean then raise exception 'PRUEBA BQ1 · 5: sin las filas, el 1 ya no está bloqueado'; end if;
end $$;
\i supabase/vuelta-atras/20261130T1706_bq1_pestana_bloqueo.down.sql
do $$ begin
  if to_regprocedure('public.conta_bitrix_pestana_bloqueo(text,text,text,text)') is not null or to_regprocedure('public.conta_bitrix_pestana_bloqueo_avisado(bigint,text,text)') is not null
     or to_regclass('public.conta_bitrix_pestana_bloqueado') is not null or to_regclass('public.conta_bitrix_pestana_bloqueo_intento') is not null
     or to_regclass('public.conta_bitrix_pestana_bloqueo_ajuste') is not null then
    raise exception 'PRUEBA BQ1 · 5: la vuelta atrás dejó algo';
  end if;
  raise notice 'PRUEBA BQ1 · 5 OK: las vueltas atrás lo quitan todo';
end $$;

rollback;
