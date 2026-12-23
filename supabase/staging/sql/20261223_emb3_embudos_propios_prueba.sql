-- supabase/staging/sql/20261223_emb3_embudos_propios_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T2100 (EMB3). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. permisos: ni anónimo ni un empleado crean o quitan embudos, y las funciones de dentro no son de nadie con sesión;
--    2. crear un embudo con pasos, datos que pide, automatizaciones y motivos; lo que está mal se rechaza;
--    3. mover: falta un dato obligatorio y no pasa (tampoco saltándose el paso); con él, sí; «avisar» no para; hacia atrás, tampoco;
--    4. perder pide el motivo y no los datos de los pasos de en medio;
--    5. el motor: tarea con «{nombre}», cambiar un dato (sin pararse en lo obligatorio) y «si sigue en el paso»;
--    6. cambiar el embudo: renombrar, ordenar y quitar un paso con fichas, sin poner a correr nada; si otro lo cambió, no se pisa;
--    7. quitar el embudo: no con fichas abiertas; Ventas, nunca; quien escribe por primera vez sigue entrando en Ventas;
--    8. la vuelta atrás.
begin;
create function pg_temp.falla(p_sql text, p_dice text) returns void language plpgsql as $$
declare m text;
begin
  begin execute p_sql; exception when others then
    get stacked diagnostics m = message_text;
    if m not like p_dice then raise exception 'PRUEBA EMB3: esperaba «%» y dijo «%».', p_dice, m; end if;
    return;
  end;
  raise exception 'PRUEBA EMB3: tenía que fallar con «%»: %', p_dice, p_sql;
end $$;
create function pg_temp.trabaja() returns void language plpgsql as $$
declare antes text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims', '', true); perform public.conta_crm_trabajar(); perform public.conta_crm_trabajar();
  perform set_config('request.jwt.claims', antes, true);
end $$;
create function pg_temp.paso(p_embudo uuid, p_nombre text) returns uuid language sql as $$ select id from public.conta_crm_paso where embudo_id = p_embudo and nombre = p_nombre and archivado_at is null $$;

do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  otro uuid; e uuid; r uuid; r2 uuid; v uuid; n int; j jsonb; t text; a uuid; b uuid; ok uuid; mal uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_ajuste where account_id = c;
  update public.conta_crm_evento set procesado_at = now() where procesado_at is null;
  -- Lo de la plantilla «asesoria» que hace falta (en local no está el catálogo); si ya está, no se pisa.
  perform public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos', null, '[{"clave": "actividad", "nombre": "Actividad", "tipo": "texto"}, {"clave": "canal", "nombre": "Canal", "tipo": "lista"}]');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'ventas', 'Ventas', '[{"clave": "nuevos", "nombre": "Nuevos"}, {"clave": "pagado", "nombre": "Pagado", "cierre": "ganado"}]');

  -- 1
  if has_function_privilege('anon', 'public.conta_crm_guardar_embudo(uuid,jsonb)', 'execute') or has_function_privilege('anon', 'public.conta_crm_quitar_embudo(uuid,uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_crm_falta(jsonb,uuid,uuid)', 'execute') then raise exception 'PRUEBA EMB3 · 1: hay permisos de más.'; end if;
  select u.user_id into otro from public.user_profiles u where u.account_id = c and u.user_id <> yo and u.user_id = 'c01a0000-0000-4000-8000-0000000000a6';
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado') on conflict (account_id, user_id) do update set rol = 'empleado';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', otro, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.falla(format('select public.conta_crm_guardar_embudo(%L, ''{}'')', c), 'Solo un administrador%');
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 2
  j := jsonb_build_object('nombre', 'PRUEBA Rentas', 'motivos', '[{"clave": "precio", "nombre": "Precio"}, {"clave": "otro", "nombre": "Otro"}]'::jsonb, 'pasos', jsonb_build_array(
    jsonb_build_object('nuevo', 'a', 'nombre', 'Citado', 'color', '#1E63C9', 'dias_max', 3, 'exige', '[{"campo": "contacto", "modo": "obligatorio"}, {"campo": "datos.actividad", "modo": "avisar"}]'::jsonb, 'reglas', jsonb_build_array(
      jsonb_build_object('nombre', 'Llamar', 'activa', true, 'disparador', '{"tipo": "entra_paso", "paso_id": "nuevo:a"}'::jsonb, 'condiciones', '[]'::jsonb, 'acciones', '[{"tipo": "crear_tarea", "titulo": "Llamar a {nombre}", "dias_vence": 1}]'::jsonb),
      jsonb_build_object('nombre', 'Si no se mueve', 'activa', true, 'disparador', '{"tipo": "entra_paso", "paso_id": "nuevo:a", "solo_si_sigue": true}'::jsonb, 'condiciones', '[]'::jsonb, 'acciones', '[{"tipo": "esperar", "dias": 2}, {"tipo": "mover", "paso_id": "nuevo:b"}]'::jsonb))),
    jsonb_build_object('nuevo', 'x', 'nombre', 'No presentada', 'cierre', 'perdido', 'exige', '[{"campo": "datos.motivo_perdida", "modo": "obligatorio"}]'::jsonb),
    jsonb_build_object('nuevo', 'b', 'nombre', 'Con papeles', 'exige', '[{"campo": "importe", "modo": "obligatorio"}]'::jsonb, 'reglas', jsonb_build_array(
      jsonb_build_object('nombre', 'Apuntar el origen', 'activa', true, 'disparador', '{"tipo": "entra_paso", "paso_id": "nuevo:b"}'::jsonb, 'condiciones', '[]'::jsonb, 'acciones', '[{"tipo": "cambiar_dato", "campo": "datos.canal", "valor": "web"}]'::jsonb))),
    jsonb_build_object('nuevo', 'g', 'nombre', 'Presentada', 'cierre', 'ganado')));
  perform pg_temp.falla(format('select public.conta_crm_guardar_embudo(%L, %L)', c, jsonb_set(j, '{pasos,3,cierre}', '"perdido"')), '%que cierre ganando%');
  perform pg_temp.falla(format('select public.conta_crm_guardar_embudo(%L, %L)', c, jsonb_set(j, '{pasos,2,nombre}', '"citado"')), '%mismo nombre%');
  perform pg_temp.falla(format('select public.conta_crm_guardar_embudo(%L, %L)', c, jsonb_set(j, '{pasos,2,exige,0,campo}', '"datos.nada"')), '%pide un dato que no existe%');
  perform pg_temp.falla(format('select public.conta_crm_guardar_embudo(%L, %L)', c, jsonb_set(j, '{nombre}', '"ventas"')), 'Ya hay un embudo%');
  e := public.conta_crm_guardar_embudo(c, j);
  a := pg_temp.paso(e, 'Citado'); b := pg_temp.paso(e, 'Con papeles'); ok := pg_temp.paso(e, 'Presentada'); mal := pg_temp.paso(e, 'No presentada');
  select string_agg(nombre, ',' order by orden) into t from public.conta_crm_paso where embudo_id = e;
  if t <> 'Citado,Con papeles,Presentada,No presentada' then raise exception 'PRUEBA EMB3 · 2: los pasos quedan %.', t; end if;
  select count(*) into n from public.conta_crm_regla where account_id = c and activa and archivado_at is null and (disparador ->> 'paso_id')::uuid in (a, b);
  if n <> 3 then raise exception 'PRUEBA EMB3 · 2: esperaba 3 automatizaciones y hay %.', n; end if;
  if not exists (select 1 from public.conta_crm_regla where nombre = 'Si no se mueve' and account_id = c and acciones -> 1 ->> 'paso_id' = b::text) then raise exception 'PRUEBA EMB3 · 2: el paso nuevo no está en la acción.'; end if;

  -- 3
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Persona Inventada', 'embudo', (select clave from public.conta_crm_embudo where id = e)));
  perform pg_temp.falla(format('select public.conta_crm_mover(%L, %L)', r, b), 'Para pasar a «Con papeles» falta: Teléfono o correo.');
  perform pg_temp.falla(format('select public.conta_crm_mover(%L, %L)', r, ok), 'Para pasar a «Presentada» falta: Teléfono o correo, Importe.');
  update public.conta_crm_registro set correo = 'persona@ejemplo.invalid' where id = r;
  perform public.conta_crm_mover(r, b); perform public.conta_crm_mover(r, a);

  -- 4
  perform public.conta_crm_mover(r, b);
  perform pg_temp.falla(format('select public.conta_crm_mover(%L, %L)', r, mal), 'Para pasar a «No presentada» falta: Motivo de pérdida.');
  update public.conta_crm_registro set datos = datos || '{"motivo_perdida": "precio"}' where id = r;
  perform public.conta_crm_mover(r, mal); perform public.conta_crm_mover(r, a);
  reset role;

  -- 5
  perform pg_temp.trabaja();
  select count(*) into n from public.conta_crm_tarea where registro_id = r and titulo = 'Llamar a Persona Inventada';
  if n <> 3 then raise exception 'PRUEBA EMB3 · 5: esperaba 3 tareas (entró tres veces) y hay %.', n; end if;
  if (select datos ->> 'canal' from public.conta_crm_registro where id = r) is distinct from 'web' then raise exception 'PRUEBA EMB3 · 5: no se ha cambiado el dato.'; end if;
  select id into v from public.conta_crm_regla where nombre = 'Si no se mueve' and account_id = c;
  select count(*) into n from public.conta_crm_ejecucion where regla_id = v and estado = 'esperando';
  if n <> 3 then raise exception 'PRUEBA EMB3 · 5: esperaba 3 esperando y hay %.', n; end if;
  update public.conta_crm_ejecucion set despertar_at = now() where regla_id = v;
  perform pg_temp.trabaja();
  -- La primera la pasa a «Con papeles»; las otras ya no la encuentran en su paso.
  if (select paso_id from public.conta_crm_registro where id = r) <> b then raise exception 'PRUEBA EMB3 · 5: no la ha movido.'; end if;
  select count(*) into n from public.conta_crm_ejecucion where regla_id = v and estado = 'cancelada' and error = 'Ya no estaba en ese paso.';
  if n <> 2 then raise exception 'PRUEBA EMB3 · 5: esperaba 2 canceladas y hay %.', n; end if;
  -- «Probar» lo cuenta sin hacerlo, y una automatización que cambia un dato que no existe no se guarda (_conta_crm_regla_antes).
  if public.conta_crm_probar_regla(r, '{"condiciones": [], "acciones": [{"tipo": "cambiar_dato", "campo": "importe", "valor": "10"}]}') #>> '{acciones,0,haria}' is distinct from 'Cambiaría un dato de la ficha' then
    raise exception 'PRUEBA EMB3 · 5: probar una regla no dice que cambiaría el dato.';
  end if;
  begin
    update public.conta_crm_regla set acciones = '[{"tipo": "cambiar_dato", "campo": "datos.no_existe", "valor": "x"}]' where id = v;
    raise exception 'PRUEBA EMB3 · 5: ha guardado una regla que cambia un dato que no existe.' using errcode = 'P0099';
  exception when sqlstate 'P0099' then raise; when others then null; end;

  -- 6
  update public.conta_crm_evento set procesado_at = now() where procesado_at is null;
  set local role authenticated;
  select jsonb_build_object('id', e, 'nombre', 'PRUEBA Rentas 2026', 'pasos', jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'cierre', s.cierre, 'exige', s.exige, 'reglas',
           coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nombre', g.nombre, 'activa', g.activa, 'disparador', g.disparador, 'condiciones', g.condiciones, 'acciones', g.acciones)) from public.conta_crm_regla g where g.disparador ->> 'paso_id' = s.id::text), '[]')) order by s.orden))
    into j from public.conta_crm_paso s where s.embudo_id = e and s.id <> b;
  perform pg_temp.falla(format('select public.conta_crm_guardar_embudo(%L, %L)', c, j), 'Otra persona ha cambiado los pasos%');
  perform pg_temp.falla(format('select public.conta_crm_guardar_embudo(%L, %L)', c, j || jsonb_build_object('quitar', jsonb_build_array(jsonb_build_object('paso_id', b, 'a', b)))), 'Elige a qué paso%');
  j := j || jsonb_build_object('quitar', jsonb_build_array(jsonb_build_object('paso_id', b, 'a', 'nuevo:z')));
  j := jsonb_set(j, '{pasos}', (j -> 'pasos') || '[{"nuevo": "z", "nombre": "Revisión"}]');
  if public.conta_crm_guardar_embudo(c, j) <> e then raise exception 'PRUEBA EMB3 · 6: ha creado otro embudo.'; end if;
  reset role;
  if (select s.nombre from public.conta_crm_registro x join public.conta_crm_paso s on s.id = x.paso_id where x.id = r) <> 'Revisión' then raise exception 'PRUEBA EMB3 · 6: la ficha del paso quitado no está en el otro.'; end if;
  if exists (select 1 from public.conta_crm_evento where registro_id = r and procesado_at is null and tipo = 'paso_cambiado') then raise exception 'PRUEBA EMB3 · 6: quitar un paso pone a correr automatizaciones.'; end if;
  if (select acciones -> 1 ->> 'paso_id' from public.conta_crm_regla where id = v) <> pg_temp.paso(e, 'Revisión')::text then raise exception 'PRUEBA EMB3 · 6: la regla sigue moviendo al paso quitado.'; end if;
  if exists (select 1 from public.conta_crm_regla where nombre = 'Apuntar el origen' and account_id = c and archivado_at is null) then raise exception 'PRUEBA EMB3 · 6: queda viva la regla del paso quitado.'; end if;

  -- 7
  set local role authenticated;
  perform pg_temp.falla(format('select public.conta_crm_quitar_embudo(%L, %L)', c, e), 'En «PRUEBA Rentas 2026» quedan sin cerrar 1 ficha.%');
  select x.id into v from public.conta_crm_embudo x join public.conta_crm_objeto o on o.id = x.objeto_id where x.account_id = c and o.clave = 'prospecto' and x.clave = 'ventas';
  perform pg_temp.falla(format('select public.conta_crm_quitar_embudo(%L, %L)', c, v), '%no se puede quitar%');
  perform public.conta_crm_mover(r, mal);
  perform public.conta_crm_quitar_embudo(c, e);
  r2 := public.conta_crm_crear_registro(c, 'prospecto', '{"titulo": "Otra Persona Inventada"}');
  if (select embudo_id from public.conta_crm_registro where id = r2) <> v then raise exception 'PRUEBA EMB3 · 7: no ha entrado en Ventas.'; end if;
  reset role;
  if exists (select 1 from public.conta_crm_regla where account_id = c and activa and archivado_at is null) then raise exception 'PRUEBA EMB3 · 7: quedan automatizaciones vivas.'; end if;
  raise notice 'PRUEBA EMB3 · BIEN';
end $$;
-- 8 · La vuelta atrás, con los mismos datos: el motor como estaba, y sin lo que se añadió.
\i supabase/vuelta-atras/20261223T2100_mppsha_emb3_embudos_propios.down.sql
do $$
begin
  if to_regprocedure('public.conta_crm_guardar_embudo(uuid, jsonb)') is not null or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_paso' and column_name = 'exige') then
    raise exception 'PRUEBA EMB3 · 8: la vuelta atrás deja algo de lo nuevo.';
  end if;
  if exists (select 1 from pg_proc p where p.prosrc ~ 'cambiar_dato|solo_si_sigue' and p.oid in ('public._conta_crm_regla_antes()'::regprocedure,
       'public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)'::regprocedure, 'public._conta_crm_ejecutar(uuid)'::regprocedure, 'public.conta_crm_probar_regla(uuid,jsonb)'::regprocedure)) then
    raise exception 'PRUEBA EMB3 · 8: la vuelta atrás no ha dejado el motor como estaba.';
  end if;
  raise notice 'PRUEBA EMB3 · la vuelta atrás, bien';
end $$;
rollback;
