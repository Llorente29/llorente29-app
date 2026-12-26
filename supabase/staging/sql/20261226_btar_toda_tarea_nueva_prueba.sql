-- supabase/staging/sql/20261226_btar_toda_tarea_nueva_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1200 (BTAR, toda tarea nueva en los dos sitios). Todo en ROLLBACK, con la cuenta A de las semillas.
--    1. el interruptor: apagado no entra ninguna; solo lo toca un administrador, y con el webhook puesto;
--    2. entran las que pone una persona después de encenderlo; las del sistema, las de antes y las «solo en Sumied», no;
--    3. sin responsable, o con uno que no está en Bitrix24, espera y se dice por qué; una subtarea espera a su madre;
--    4. la gente: quien la lleva, el dueño de la clave, quien la creó y quien participa, y nadie más; si cambia quien la lleva, entra;
--    5. la siguiente de una que se repite es como la primera;
--    6. las copias que ya iban con su gente cerrada no se abren; y nadie con sesión llama a las del servidor.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  otro uuid; t uuid; m uuid; h uuid; vieja uuid; sola uuid; r uuid; j jsonb; n int; v text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BTAR NUEVAS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_tarea_espejo;
  delete from public.conta_crm where account_id = c and crm = 'bitrix24';
  update public.conta_crm_persona set bitrix_id = null where account_id = c;
  delete from public.conta_crm_bitrix_usuario where account_id = c;
  select user_id into otro from public.user_profiles where account_id = c and user_id <> yo order by user_id limit 1;
  if otro is null then raise exception 'PRUEBA · las semillas no tienen otra persona en la cuenta A.'; end if;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, user_id, activo, tipo) values (c, '99001', 'Uno inventado', yo, true, 'employee');
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);

  -- 1
  begin perform public.conta_crm_tareas_todas_poner(c, true); raise exception 'PRUEBA · 1: se enciende sin conexión.'; exception when others then if sqlerrm not like '%no tiene conectado%' then raise; end if; end;
  insert into public.conta_crm (account_id, crm, entorno, actualizar, portal) values (c, 'bitrix24', 'pruebas', true, 'portal.example');
  begin perform public.conta_crm_tareas_todas_poner(c, true); raise exception 'PRUEBA · 1: se enciende sin webhook.'; exception when others then if sqlerrm not like '%webhook%' then raise; end if; end;
  update public.conta_crm set tareas_ref = gen_random_uuid() where account_id = c and crm = 'bitrix24';
  vieja := public.conta_crm_tarea_crear(c, jsonb_build_object('titulo', 'De antes, inventada', 'responsable_id', yo));
  update public.conta_crm_tarea set creado_at = now() - interval '1 hour' where id = vieja;
  if public.conta_crm_tareas_todas(c) or public.conta_crm_tarea_espejo_falta(vieja) is not null then raise exception 'PRUEBA · 1: nace encendido.'; end if;
  j := public.conta_crm_tareas_todas_poner(c, true);
  if j ->> 'frase' not like 'Encendido%' or not public.conta_crm_tareas_todas(c) or (public.conta_crm_tareas_clave_estado(c) ->> 'todas_desde') is null then raise exception 'PRUEBA · 1: no se enciende: %', j; end if;

  -- 2 y 3
  t := public.conta_crm_tarea_crear(c, jsonb_build_object('titulo', 'Nueva inventada', 'responsable_id', yo));
  sola := public.conta_crm_tarea_crear(c, jsonb_build_object('titulo', 'Solo aquí, inventada', 'responsable_id', yo, 'solo_sumied', true));
  m := public.conta_crm_tarea_crear(c, jsonb_build_object('titulo', 'Sin nadie, inventada'));
  h := public.conta_crm_tarea_crear(c, jsonb_build_object('titulo', 'Subtarea inventada', 'padre_id', t, 'responsable_id', yo));
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, origen) values (c, 'Automática inventada', yo, 'automatica') returning id into r;
  if (select de_persona from public.conta_crm_tarea where id = r) then raise exception 'PRUEBA · 2: una automática pasa por puesta a mano.'; end if;
  -- Una función que no está en la lista, aunque la llame una persona.
  execute 'create function public._btar_prueba_sistema(p_c uuid, p_u uuid) returns uuid language plpgsql as $f$ begin return public.conta_crm_tarea_crear(p_c, jsonb_build_object(''titulo'', ''Del sistema inventada'', ''responsable_id'', p_u)); end $f$';
  execute 'select public._btar_prueba_sistema($1, $2)' into r using c, yo;
  if (select de_persona from public.conta_crm_tarea where id = r) then raise exception 'PRUEBA · 2: una del sistema pasa por puesta a mano.'; end if;
  select string_agg(coalesce(public.conta_crm_tarea_espejo_falta(x) ->> 'porque', '-'), ' ' order by o) into v from unnest(array[t, sola, m, h, r, vieja]) with ordinality z(x, o);
  if v <> 'va solo_sumied sin_responsable va - -' then raise exception 'PRUEBA · 2: %', v; end if;
  update public.conta_crm_tarea set responsable_id = otro where id = m;
  if public.conta_crm_tarea_espejo_falta(m) ->> 'porque' <> 'responsable_sin_bitrix' then raise exception 'PRUEBA · 3: quien la lleva no está en Bitrix24.'; end if;
  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel) values (t, otro, c, 'observador') on conflict do nothing;

  begin perform public.conta_crm_tarea_espejo_nuevas(c, '99003'); raise exception 'PRUEBA · 6: la llama una persona.'; exception when others then if sqlerrm not like '%lo hace el servidor%' then raise; end if; end;
  perform set_config('request.jwt.claims', '', true);
  n := public.conta_crm_tarea_espejo_nuevas(c, '99003');
  select string_agg(tarea_id::text || array_to_string(gente, ',') || abierta, ' ') into v from public.conta_crm_tarea_espejo;
  if n <> 1 or v <> t::text || '99001,99003true' then raise exception 'PRUEBA · 3 y 4: % · %', n, v; end if;
  if public.conta_crm_tarea_espejo_nuevas(c, '99003') <> 0 then raise exception 'PRUEBA · 3: la subtarea no espera a su madre, o se repite.'; end if;
  update public.conta_crm_tarea_espejo set bitrix_id = '4001' where tarea_id = t;
  n := public.conta_crm_tarea_espejo_nuevas(c, '99003');
  if n <> 1 or public.conta_crm_tarea_espejo_leer(h) #>> '{espejo,madre}' is distinct from '4001' then raise exception 'PRUEBA · 3: la subtarea.'; end if;

  -- 4 · Otra persona pasa a llevarla: entra. En una cerrada, no.
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, user_id, activo, tipo) values (c, '99002', 'Dos inventado', otro, true, 'employee');
  update public.conta_crm_tarea set responsable_id = otro where id in (t, h);
  update public.conta_crm_tarea_espejo set abierta = false where tarea_id = h;
  perform public.conta_crm_tarea_espejo_sumar(t, '99077'); perform public.conta_crm_tarea_espejo_sumar(h, '99077');
  select string_agg(array_to_string(gente, ','), ' ' order by (tarea_id = h)) into v from public.conta_crm_tarea_espejo;
  if v <> '99001,99003,99077,99002 99001,99003' then raise exception 'PRUEBA · 4 y 6: %', v; end if;

  -- Una traída de Bitrix24 está abierta sin marcarla (conta_crm_tarea_espejo_adoptar la pone como siempre).
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, externo_crm, externo_id) values (c, 'Traída inventada', otro, 'bitrix24', '990077') returning id into r;
  perform public.conta_crm_tarea_espejo_adoptar(r, array['99001', '99003']);
  perform public.conta_crm_tarea_espejo_sumar(r, '99077');
  if (select array_to_string(gente, ',') || abierta from public.conta_crm_tarea_espejo where tarea_id = r) <> '99001,99003,99077,99002false'
     or public.conta_crm_tarea_espejo_leer(r) #>> '{espejo,abierta}' <> 'true' or public.conta_crm_tarea_espejo_leer(h) #>> '{espejo,abierta}' <> 'false' then raise exception 'PRUEBA · 4: una traída.'; end if;
  delete from public.conta_crm_tarea_espejo where tarea_id = r;

  -- El reloj: con el interruptor puesto despierta a la función aunque no haya ninguna copia pendiente. En ROLLBACK, la llamada no sale.
  begin perform public.conta_crm_tarea_espejo_despertar(); exception when others then if sqlerrm not like 'Falta cron_secret%' then raise; end if; end;

  -- 5
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  perform public.conta_crm_tarea_solo_sumied(m, true);
  begin perform public.conta_crm_tarea_solo_sumied(t, true); raise exception 'PRUEBA · 5: se marca una que ya está allí.'; exception when others then if sqlerrm not like '%ya está en Bitrix24%' then raise; end if; end;
  if public.conta_crm_tarea_espejo_falta(m) ->> 'porque' <> 'solo_sumied' then raise exception 'PRUEBA · 5: la marca.'; end if;
  perform set_config('request.jwt.claims', '', true);
  insert into public.conta_crm_tarea (account_id, titulo, serie_id) values (c, 'La siguiente, inventada', m), (c, 'La siguiente de la nueva', t);
  select string_agg(de_persona || ' ' || solo_sumied, ', ' order by titulo desc) into v from public.conta_crm_tarea where serie_id in (m, t);
  if v <> 'true true, true false' and v <> 'true false, true true' then raise exception 'PRUEBA · 5: la serie: %', v; end if;

  -- Apagarlo no para nada.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  perform public.conta_crm_tareas_todas_poner(c, false);
  if public.conta_crm_tareas_todas(c) or (select count(*) from public.conta_crm_tarea_espejo where encendido) <> 2 then raise exception 'PRUEBA · 1: apagarlo.'; end if;

  if has_function_privilege('authenticated', 'public.conta_crm_tarea_espejo_nuevas(uuid,text)', 'execute') or has_function_privilege('authenticated', 'public.conta_crm_tarea_espejo_sumar(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_crm_tareas_todas_cuentas()', 'execute') or has_function_privilege('anon', 'public.conta_crm_tareas_todas_poner(uuid,boolean)', 'execute') then raise exception 'PRUEBA · 6: la puede llamar cualquiera.'; end if;
  raise notice 'PRUEBA BTAR NUEVAS: 6/6';
end $$;
rollback;
select 'BTAR toda tarea nueva: 6/6' as resultado;
