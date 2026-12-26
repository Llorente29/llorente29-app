-- supabase/staging/sql/20261226_crmi1_ia_tareas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T2030 (CRMI1). Todo en una transacción con ROLLBACK, con las cuentas A y B de las semillas. No llama a la IA.
--    1. el material trae la tarea, sus pasos y sus mensajes (no los de sistema ni los borrados), y el de un dictado, solo las personas;
--    2. se apunta con la sesión, y cada persona ve lo suyo; 3. otra cuenta no lee ni apunta nada, y sin sesión, tampoco;
--    4. el tope del día para antes de llamar a la IA.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; ajeno uuid; b uuid; otro uuid; t uuid; m jsonb; r uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CRMI1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  select u.user_id, u.account_id into ajeno, b from public.user_profiles u where u.account_id::text like 'c01b0000%' and u.user_id::text like 'c01b0000%' limit 1;
  select u.user_id into otro from public.user_profiles u where u.account_id = c and u.user_id <> yo limit 1;
  if ajeno is null or otro is null then raise exception 'PRUEBA CRMI1: faltan las semillas.'; end if;

  -- 1
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  t := public.conta_crm_tarea_crear(c, jsonb_build_object('titulo', 'CRMI1 prueba', 'detalle', 'Detalle inventado', 'responsable_id', yo));
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, texto) values (c, t, 'Paso uno');
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values (c, 'tarea', t, 'Mensaje inventado');
  m := public.conta_crm_tarea_ia_material(c, 'resumen', t);
  if m #>> '{tarea,titulo}' <> 'CRMI1 prueba' or m #>> '{pasos,0,texto}' <> 'Paso uno' or jsonb_array_length(m -> 'mensajes') <> 1 or m #>> '{mensajes,0,texto}' <> 'Mensaje inventado' then
    raise exception 'PRUEBA CRMI1 · 1: el material no es el de la tarea: %', m;
  end if;
  m := public.conta_crm_tarea_ia_material(c, 'dictado');
  if jsonb_array_length(m -> 'personas') = 0 or m -> 'tarea' <> 'null'::jsonb then raise exception 'PRUEBA CRMI1 · 1: el material del dictado no vale.'; end if;

  -- 2
  r := public.conta_crm_tarea_ia_guardar(c, t, 'resumen', '{"hecho":[]}', 1, 'prueba', 10, 5);
  if not exists (select 1 from public.conta_crm_tarea_ia x where x.id = r and x.pedido_por = yo) then raise exception 'PRUEBA CRMI1 · 2: no veo lo mío.'; end if;
  begin perform public.conta_crm_tarea_ia_guardar(c, null, 'resumen', '{}', 1, 'prueba', 1, 1); raise exception 'PRUEBA CRMI1 · 2: un resumen sin tarea.';
  exception when check_violation then null; end;
  begin insert into public.conta_crm_tarea_ia (account_id, que, resultado) values (c, 'dictado', '{}'); raise exception 'PRUEBA CRMI1 · 2: se escribe sin la función.';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', otro, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.conta_crm_tarea_ia x where x.id = r) then raise exception 'PRUEBA CRMI1 · 2: otra persona ve mi resumen.'; end if;

  -- 3
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ajeno, 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_tarea_ia_material(c, 'resumen', t); raise exception 'PRUEBA CRMI1 · 3: otra cuenta lee el material.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_tarea_ia_material(b, 'resumen', t); raise exception 'PRUEBA CRMI1 · 3: con su cuenta lee una tarea ajena.';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_tarea_ia_guardar(b, t, 'resumen', '{}', 1, 'prueba', 1, 1); raise exception 'PRUEBA CRMI1 · 3: apunta en una tarea ajena.';
  exception when insufficient_privilege then null; end;
  reset role; set local role anon;
  begin perform public.conta_crm_tarea_ia_material(c, 'dictado'); raise exception 'PRUEBA CRMI1 · 3: contesta sin sesión.';
  exception when insufficient_privilege then null; end;
  reset role;

  -- 4
  insert into public.conta_crm_tarea_ia (account_id, que, resultado, pedido_por) select c, 'dictado', '{}', otro from generate_series(1, 300);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.conta_crm_tarea_ia_material(c, 'dictado'); raise exception 'PRUEBA CRMI1 · 4: pasa del tope del día.';
  exception when program_limit_exceeded then null; end;
  reset role;
  raise notice 'PRUEBA CRMI1: todo bien.';
end $$;
rollback;
