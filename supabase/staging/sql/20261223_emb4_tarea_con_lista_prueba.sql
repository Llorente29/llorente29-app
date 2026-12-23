-- supabase/staging/sql/20261223_emb4_tarea_con_lista_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T2300 (EMB4). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. la automatización crea la tarea con las listas, la subtarea, el visto bueno, quien participa y quien la sigue;
--    2. el plazo de la automatización manda sobre el de la plantilla; sin él, vale el de la plantilla;
--    3. sin plantilla, la tarea sale como siempre;
--    4. con la plantilla archivada, la tarea se crea igual, sin lista, y el rastro lo dice;
--    5. no se guarda una plantilla ni una persona de otra cuenta;
--    6. «Probar» cuenta la lista;
--    7. la vuelta atrás.
begin;
create function pg_temp.trabaja() returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '', true); perform public.conta_crm_trabajar(); perform public.conta_crm_trabajar(); end $$;

do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ajena uuid; o uuid; p uuid; r uuid; pl uuid; pla uuid; g uuid; t record; n int; x text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_ajuste where account_id = c;
  update public.conta_crm_evento set procesado_at = now() where procesado_at is null;
  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'ventas', 'Ventas', '[{"clave": "nuevos", "nombre": "Nuevos"}, {"clave": "pagado", "nombre": "Pagado", "cierre": "ganado"}]');
  select s.id into p from public.conta_crm_paso s join public.conta_crm_embudo e on e.id = s.embudo_id where e.objeto_id = o and e.clave = 'ventas' and s.clave = 'pagado';
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, dias_vence, pide_aprobacion, listas, subtareas)
  values (c, 'PRUEBA EMB4', 'Título de la plantilla', 9, true, '[{"nombre": "Alta", "puntos": ["Uno", "Dos"]}, {"nombre": "Después", "puntos": ["Tres"]}]', '[{"titulo": "Subtarea inventada", "dias_vence": 1}]') returning id into pl;

  -- 1 y 2
  insert into public.conta_crm_regla (account_id, objeto_id, nombre, activa, disparador, acciones)
  values (c, o, 'PRUEBA EMB4', true, jsonb_build_object('tipo', 'entra_paso', 'paso_id', p), jsonb_build_array(
    jsonb_build_object('tipo', 'crear_tarea', 'titulo', 'Alta de {nombre}', 'dias_vence', 2, 'plantilla_id', pl, 'colaboradores', jsonb_build_array(otro), 'observadores', jsonb_build_array(yo, otro)),
    jsonb_build_object('tipo', 'crear_tarea', 'titulo', 'Con su plazo', 'plantilla_id', pl),
    jsonb_build_object('tipo', 'crear_tarea', 'titulo', 'Sin lista', 'dias_vence', 0))) returning id into g;
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Persona Inventada', 'embudo', 'ventas', 'responsable_id', yo));
  perform public.conta_crm_mover(r, p);
  perform pg_temp.trabaja();
  select rastro::text || coalesce(error, '') into x from public.conta_crm_ejecucion where regla_id = g and registro_id = r;
  select * into t from public.conta_crm_tarea where registro_id = r and titulo = 'Alta de Persona Inventada';
  if t.id is null then raise exception 'PRUEBA EMB4 · 1: no está la tarea. %', x; end if;
  if t.responsable_id is distinct from yo or not t.pide_aprobacion or t.plantilla_id is distinct from pl or t.regla_id is distinct from g then raise exception 'PRUEBA EMB4 · 1: la tarea no lleva lo suyo: %.', to_jsonb(t); end if;
  if t.vence_at::date - now()::date <> 2 then raise exception 'PRUEBA EMB4 · 2: vence el %.', t.vence_at; end if;
  select string_agg(lista || ':' || texto, ',' order by orden) into x from public.conta_crm_tarea_punto where tarea_id = t.id;
  if x is distinct from 'Alta:Uno,Alta:Dos,Después:Tres' then raise exception 'PRUEBA EMB4 · 1: los puntos quedan %.', x; end if;
  if (select count(*) from public.conta_crm_tarea where padre_id = t.id and regla_id = g and responsable_id = yo) <> 1 then raise exception 'PRUEBA EMB4 · 1: falta la subtarea.'; end if;
  -- Quien la lleva no se repite, y quien está en las dos listas participa.
  select string_agg(user_id || ':' || papel, ',') into x from public.conta_crm_tarea_persona where tarea_id = t.id;
  if x is distinct from otro || ':colaborador' then raise exception 'PRUEBA EMB4 · 1: están en la tarea %.', x; end if;
  select rastro::text into x from public.conta_crm_ejecucion where regla_id = g and registro_id = r and estado = 'hecha';
  if x is null or x not like '%con 3 puntos%' then raise exception 'PRUEBA EMB4 · 1: el rastro dice %.', x; end if;
  select (vence_at at time zone 'Europe/Madrid')::date - (now() at time zone 'Europe/Madrid')::date into n from public.conta_crm_tarea where registro_id = r and titulo = 'Con su plazo';
  if n is distinct from 9 then raise exception 'PRUEBA EMB4 · 2: sin plazo propio vence en % días.', n; end if;

  -- 3
  select * into t from public.conta_crm_tarea where registro_id = r and titulo = 'Sin lista';
  if t.id is null or t.plantilla_id is not null or t.pide_aprobacion or t.regla_id is distinct from g or exists (select 1 from public.conta_crm_tarea_punto where tarea_id = t.id) then raise exception 'PRUEBA EMB4 · 3: la tarea sin lista ha cambiado.'; end if;

  -- 4
  update public.conta_crm_tarea_plantilla set archivado_at = now() where id = pl;
  perform public.conta_crm_mover(r, (select id from public.conta_crm_paso where embudo_id = (select embudo_id from public.conta_crm_paso where id = p) and clave = 'nuevos'));
  perform public.conta_crm_mover(r, p);
  perform pg_temp.trabaja();
  if (select count(*) from public.conta_crm_tarea where registro_id = r and titulo = 'Alta de Persona Inventada' and responsable_id = yo) <> 2 then raise exception 'PRUEBA EMB4 · 4: con la plantilla archivada no se crea la tarea.'; end if;
  if not exists (select 1 from public.conta_crm_ejecucion where regla_id = g and estado = 'hecha' and rastro::text like '%sin su lista de puntos%') then raise exception 'PRUEBA EMB4 · 4: el rastro no dice que falta la lista.'; end if;

  -- 5
  select id into ajena from public.accounts where id = 'c01b0000-0000-4000-8000-00000000000b';
  if ajena is null then raise exception 'PRUEBA EMB4 · 5: falta la cuenta B de las semillas.'; end if;
  insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo) values (ajena, 'PRUEBA EMB4 ajena', 'Ajena') returning id into pla;
  begin
    update public.conta_crm_regla set acciones = jsonb_build_array(jsonb_build_object('tipo', 'crear_tarea', 'titulo', 'x', 'plantilla_id', pla)) where id = g;
    raise exception 'PRUEBA EMB4 · 5: ha guardado una plantilla de otra cuenta.' using errcode = 'P0099';
  exception when sqlstate 'P0099' then raise; when sqlstate '22023' then null; end;
  begin
    update public.conta_crm_regla set acciones = jsonb_build_array(jsonb_build_object('tipo', 'crear_tarea', 'titulo', 'x', 'observadores', jsonb_build_array(gen_random_uuid()))) where id = g;
    raise exception 'PRUEBA EMB4 · 5: ha guardado a alguien de fuera.' using errcode = 'P0099';
  exception when sqlstate 'P0099' then raise; when sqlstate '22023' then null; end;

  -- 6
  update public.conta_crm_tarea_plantilla set archivado_at = null where id = pl;
  x := public.conta_crm_probar_regla(r, jsonb_build_object('condiciones', '[]'::jsonb, 'acciones', jsonb_build_array(jsonb_build_object('tipo', 'crear_tarea', 'titulo', 'Alta', 'plantilla_id', pl)))) #>> '{acciones,0,haria}';
  if x is distinct from 'Crearía la tarea «Alta», con la lista «PRUEBA EMB4»' then raise exception 'PRUEBA EMB4 · 6: probar dice %.', x; end if;
  raise notice 'PRUEBA EMB4 · 1 a 6: bien.';
end $$;

-- 7 · La vuelta atrás.
\i supabase/vuelta-atras/20261223T2300_fpf90x_emb4_tarea_con_lista.down.sql
do $$
begin
  if exists (select 1 from pg_proc p where p.prosrc ~ 'plantilla_id' and p.oid in ('public._conta_crm_regla_antes()'::regprocedure,
       'public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)'::regprocedure, 'public.conta_crm_probar_regla(uuid,jsonb)'::regprocedure)) then
    raise exception 'PRUEBA EMB4 · 7: la vuelta atrás no ha dejado el motor como estaba.';
  end if;
  raise notice 'PRUEBA EMB4 · la vuelta atrás, bien';
end $$;
rollback;
