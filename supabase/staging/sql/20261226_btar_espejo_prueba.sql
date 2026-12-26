-- supabase/staging/sql/20261226_btar_espejo_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T0600 (BTAR, espejo). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas.
--    1. solo se adopta lo traído de Bitrix24, una vez, y nunca una archivada;
--    2. lo ya traído queda emparejado: chat con pareja, comentarios antiguos y borrados cerrados, lo escrito en Sumied antes, cerrado (no sale);
--    3. el turno: primero la nueva, luego la que ha cambiado (en Sumied o allí) y luego la que más espera;
--    4. nadie con sesión puede llamarlas.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  t uuid; q uuid; m uuid; a uuid; x uuid[]; j jsonb; v text; i int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BTAR ESPEJO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  perform set_config('conta_crm.trayendo', 'si', true);
  -- 1
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id) values (c, 'Nacida en Sumied, inventada', yo) returning id into q;
  begin perform public.conta_crm_tarea_espejo_adoptar(q, array['99003']); raise exception 'PRUEBA · 1: adopta una nacida en Sumied.'; exception when others then if sqlerrm not like '%no se trajo%' then raise; end if; end;
  insert into public.conta_crm_tarea (account_id, titulo, externo_crm, externo_id, archivado_at) values (c, 'Archivada inventada', 'bitrix24', '990001', now()) returning id into q;
  if (public.conta_crm_tarea_espejo_adoptar(q, array['99003']) ->> 'puesta')::boolean then raise exception 'PRUEBA · 1: adopta una archivada.'; end if;
  insert into public.conta_crm_tarea (account_id, titulo, externo_crm, externo_id) values (c, 'Traída inventada', 'bitrix24', '990002') returning id into t;
  begin perform public.conta_crm_tarea_espejo_adoptar(t, array['0', 'x']); raise exception 'PRUEBA · 1: sin gente.'; exception when others then if sqlerrm not like '%quién participa%' then raise; end if; end;

  -- 2
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, texto, datos) values
    (c, 'tarea', t, 'mensaje', 'Del chat', '{"bitrix_id": "501"}'), (c, 'tarea', t, 'mensaje', 'Antiguo', '{"bitrix_id": "c77"}'),
    (c, 'tarea', t, 'sistema', 'Aviso del chat', '{"bitrix_id": "500"}');
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto) values (c, 'tarea', t, 'mensaje', yo, 'Escrito en Sumied') returning id into m;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre) values (c, 'tarea', t, c || '/tarea/' || t || '/b24-812-uno.pdf', 'uno.pdf') returning id into a;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre) values (c, 'tarea', t, c || '/tarea/' || t || '/suyo.pdf', 'suyo.pdf');
  j := public.conta_crm_tarea_espejo_adoptar(t, array['99003', '99027', '99003', '0']);
  if j <> '{"puesta": true, "mensajes": 2, "archivos": 1, "antiguos": 2}'::jsonb then raise exception 'PRUEBA · 2: %', j; end if;
  select string_agg(tipo || ' ' || split_part(bitrix_id, ':', 1) || ' ' || estado, ', ' order by tipo, bitrix_id) into v from public.conta_crm_tarea_espejo_par where tarea_id = t;
  if v <> 'archivo 812 copiado, archivo antes borrado, comentario 501 copiado, comentario antes borrado, comentario c77 borrado' then raise exception 'PRUEBA · 2: las parejas: %', v; end if;
  if (select estado from public.conta_crm_tarea_espejo_par where tarea_id = t and sumied_id = m::text) is distinct from 'borrado' then raise exception 'PRUEBA · 2: lo escrito en Sumied antes de la copia saldría hacia Bitrix24.'; end if;
  if (select gente from public.conta_crm_tarea_espejo where tarea_id = t) <> array['99003', '99027'] or (select base from public.conta_crm_tarea_espejo where tarea_id = t) <> '{}' then raise exception 'PRUEBA · 2: la fila.'; end if;
  if (public.conta_crm_tarea_espejo_adoptar(t, array['99003']) ->> 'puesta')::boolean then raise exception 'PRUEBA · 2: se adopta dos veces.'; end if;

  -- 3 · Cinco en copia: 1 la que más espera, 2 cambiada en Sumied, 3 cambiada allí, 4 recién copiada, 5 nueva.
  delete from public.conta_crm_tarea_espejo;
  delete from public.conta_crm where account_id = c and crm = 'bitrix24';
  insert into public.conta_crm (account_id, crm, entorno, actualizar, tareas_ref, portal) values (c, 'bitrix24', 'pruebas', true, gen_random_uuid(), 'portal.example');
  for i in 1..5 loop
    insert into public.conta_crm_tarea (account_id, titulo, externo_crm, externo_id) values (c, 'Turno inventada ' || i, 'bitrix24', (990010 + i)::text) returning id into q;
    x[i] := q;
    perform public.conta_crm_tarea_espejo_adoptar(q, array['99003']);
  end loop;
  delete from public.conta_crm_comentario where objeto = 'tarea' and objeto_id = any (x);
  update public.conta_crm_tarea_espejo set ultimo_ok_at = now() + interval '1 hour' where tarea_id in (x[1], x[4]);
  update public.conta_crm_tarea_espejo set ultimo_ok_at = now() + interval '2 hours' where tarea_id = x[4];
  update public.conta_crm_tarea_espejo set ultimo_ok_at = now() + interval '3 hours', pedida_at = now() + interval '4 hours' where tarea_id = x[3];
  update public.conta_crm_tarea_espejo set ultimo_ok_at = now() - interval '1 hour' where tarea_id = x[2];
  select string_agg(array_position(x, u)::text, '' order by array_position(x, u)) into v from (select tarea_id u from public.conta_crm_tarea_espejo_tomar(3)) z;
  if v is distinct from '235' then raise exception 'PRUEBA · 3: el primer turno: %', v; end if;
  select string_agg(array_position(x, u)::text, '') into v from (select tarea_id u from public.conta_crm_tarea_espejo_tomar(1)) z;
  if v is distinct from '1' then raise exception 'PRUEBA · 3: el segundo turno: %', v; end if;

  -- 4
  if has_function_privilege('authenticated', 'public.conta_crm_tarea_espejo_adoptar(uuid,text[])', 'execute') or has_function_privilege('anon', 'public.conta_crm_tarea_espejo_adoptar(uuid,text[])', 'execute')
     or has_function_privilege('authenticated', 'public.conta_crm_tarea_espejo_tomar(integer)', 'execute') then raise exception 'PRUEBA · 4: la puede llamar cualquiera.'; end if;
  raise notice 'PRUEBA BTAR ESPEJO: 4/4';
end $$;
rollback;
select 'BTAR espejo: 4/4' as resultado;
