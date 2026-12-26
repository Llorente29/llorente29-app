-- supabase/staging/sql/20261226_hoy1_contestar_repaso_prueba.sql
--
-- SOLO STAGING. Prueba de 20261226T1015 (HOY1). Con datos inventados, en una transacción con ROLLBACK: la función distingue una tarea
-- contestada, una contestada en otra conversación del mismo hilo, una repetida, una que espera y una sin conversación, y no
-- devuelve las de otra cuenta, las hechas ni las que no son de contestar.
-- sin usuario: comprueba la clasificación como postgres; lo que ve cada usuario lo deciden las políticas de tareas y conversaciones, que no cambian.
begin;
do $$
declare
  a uuid; b uuid; bz uuid; cs uuid[] := '{}'; c uuid; ts uuid[] := '{}'; x uuid; v text; n int;
  h timestamptz := now() - interval '10 days';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA hoy1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  select id into a from public.accounts order by id limit 1;
  select id into b from public.accounts where id <> a order by id limit 1;
  bz := gen_random_uuid();
  -- La estructura del buzón no hace falta: la comparación del hilo solo mira que sea el mismo.
  set local session_replication_role = replica;
  for i in 1..5 loop
    insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, estado, ultima_entrada_at)
    values (a, 'correo', 'hoy1-' || i || '@ejemplo.test', case when i = 1 then 'contestada' else 'sin_contestar' end, h) returning id into c;
    cs := cs || c;
    insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado, texto, momento_at, hilo, buzon_id)
    values (a, c, 'entrada', 'recibido', 'Mensaje inventado ' || i, h, 'hoy1-hilo-' || i, bz);
  end loop;
  -- 2: contestada en la conversación 5 con su mismo hilo.
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado, texto, momento_at, hilo, buzon_id)
  values (a, cs[5], 'salida', 'enviado', 'Respuesta inventada', h + interval '1 hour', 'hoy1-hilo-2', bz);
  -- 4: hay una respuesta, pero ha fallado: no cuenta.
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, estado, texto, momento_at, hilo, buzon_id)
  values (a, cs[4], 'salida', 'fallido', 'No ha salido', h + interval '1 hour', 'hoy1-hilo-4', bz);
  for i in 1..4 loop
    insert into public.conta_crm_tarea (account_id, titulo, conversacion_id, creado_at) values (a, 'Contestar a Prueba ' || i || ' (correo)', cs[i], h + interval '2 hours') returning id into x;
    ts := ts || x;
  end loop;
  insert into public.conta_crm_tarea (account_id, titulo, conversacion_id, creado_at) values (a, 'Contestar a Prueba 3 (correo)', cs[3], h + interval '3 hours');
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Contestar a Nadie (correo)') returning id into x; ts := ts || x;
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Llamar a Prueba') returning id into x; ts := ts || x;
  insert into public.conta_crm_tarea (account_id, titulo, hecha_at) values (a, 'Contestar a Hecha (correo)', now()) returning id into x; ts := ts || x;
  if b is not null then insert into public.conta_crm_tarea (account_id, titulo) values (b, 'Contestar a Otra Cuenta (correo)') returning id into x; ts := ts || x; end if;

  select string_agg(coalesce(r.clase, '-'), ',' order by array_position(ts, q.id)) into v
    from unnest(ts) q(id) left join public.conta_crm_contestar_repaso(a) r on r.tarea_id = q.id;
  if v is distinct from ('contestada,otra,repetida,espera,sin_conversacion,-,-' || (case when b is not null then ',-' else '' end)) then
    raise exception 'PRUEBA hoy1: sale %', v;
  end if;
  select count(*) into n from public.conta_crm_contestar_repaso(a) r where r.tarea_id = ts[4] and r.ultimo_texto = 'Mensaje inventado 4';
  if n <> 1 then raise exception 'PRUEBA hoy1: no trae el último texto.'; end if;
  if has_function_privilege('anon', 'public.conta_crm_contestar_repaso(uuid)', 'execute') then raise exception 'PRUEBA hoy1: anon puede llamarla.'; end if;
  raise notice 'PRUEBA hoy1: bien.';
end $$;
rollback;
