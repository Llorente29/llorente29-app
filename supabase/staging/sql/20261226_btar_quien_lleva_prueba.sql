-- supabase/staging/sql/20261226_btar_quien_lleva_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1230 (BTAR, quién lleva en Sumied las tareas de alguien sin usuario). Todo en ROLLBACK, cuenta A.
--    1. al decirlo pasan a su nombre las abiertas que no llevaba nadie, sin un solo aviso; las puestas a mano, las hechas y las de otro, no;
--    2. la copia lo sabe y tiene el responsable apuntado en los dos lados, así que no hay nada que mandar a Bitrix24;
--    3. una que llegue después nace a su nombre; si esa persona llega a tener usuario, deja de valer;
--    4. solo un administrador, solo gente activa, y solo para quien no tiene usuario.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  otro uuid; a uuid; mano uuid; hecha uuid; ajena uuid; n uuid; j jsonb; v text; avisos int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BTAR QUIÉN LLEVA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  perform set_config('request.jwt.claims', '', true);
  select user_id into otro from public.user_profiles where account_id = c and user_id <> yo and active is true and suspended_at is null order by user_id limit 1;
  if otro is null then raise exception 'PRUEBA · las semillas no tienen otra persona en la cuenta A.'; end if;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, activo, tipo) values (c, '99101', 'General inventada', true, 'employee'), (c, '99102', 'De baja inventada', false, 'employee');
  a := (public.conta_crm_tarea_traer(c, '{"externo_id":"990001","titulo":"Abierta inventada","responsable":"99101","responsable_nombre":"General inventada"}') ->> 'tarea')::uuid;
  mano := (public.conta_crm_tarea_traer(c, '{"externo_id":"990002","titulo":"A mano inventada","responsable":"99101"}') ->> 'tarea')::uuid;
  hecha := (public.conta_crm_tarea_traer(c, '{"externo_id":"990003","titulo":"Hecha inventada","responsable":"99101","estado":"hecha","hecha_at":"2026-12-01T10:00:00Z"}') ->> 'tarea')::uuid;
  ajena := (public.conta_crm_tarea_traer(c, '{"externo_id":"990004","titulo":"De otra inventada","responsable":"99102"}') ->> 'tarea')::uuid;
  update public.conta_crm_tarea set responsable_id = yo where id = mano;
  insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente, bitrix_id, abierta, base)
  select t.id, c, array['99101', '99102'], t.externo_id, true, jsonb_build_object('titulo', '{"s":"x","b":"x"}'::jsonb, 'responsable_id', jsonb_build_object('s', t.responsable_id, 'b', case when t.id = ajena then '99102' else '99101' end))
    from public.conta_crm_tarea t where t.id in (a, mano, hecha, ajena);
  select count(*) into avisos from public.conta_crm_aviso where account_id = c;

  -- 4
  begin perform public.conta_crm_tareas_lleva_poner(c, '99101', otro); raise exception 'PRUEBA · 4: lo pone cualquiera.'; exception when others then if sqlerrm not like 'Solo un administrador%' then raise; end if; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  begin perform public.conta_crm_tareas_lleva_poner(c, '99101', gen_random_uuid()); raise exception 'PRUEBA · 4: vale quien no está.'; exception when others then if sqlerrm not like '%no está activa%' then raise; end if; end;
  j := public.conta_crm_tareas_de_otro(c);
  if not j -> 'sin_usuario' @> '[{"bitrix_id":"99101","abiertas":2,"sin_nadie":1,"lleva":null,"activo":true},{"bitrix_id":"99102","abiertas":1,"activo":false}]' then raise exception 'PRUEBA · 4: la lista: %', j -> 'sin_usuario'; end if;

  -- 1
  j := public.conta_crm_tareas_lleva_poner(c, '99101', otro);
  if (j ->> 'tareas')::int <> 1 or j ->> 'frase' not like '%una puesta a su nombre%no se ha avisado a nadie%' then raise exception 'PRUEBA · 1: %', j; end if;
  select string_agg(coalesce((case responsable_id when otro then 'otro' when yo then 'yo' end), '-'), ' ' order by externo_id) into v from public.conta_crm_tarea where id in (a, mano, hecha, ajena);
  if v <> 'otro yo - -' then raise exception 'PRUEBA · 1: quién lleva cada una: %', v; end if;
  if (select count(*) from public.conta_crm_aviso where account_id = c) <> avisos then raise exception 'PRUEBA · 1: ha avisado a alguien.'; end if;
  if auth.uid() is distinct from yo then raise exception 'PRUEBA · 1: se pierde la sesión.'; end if;
  perform set_config('request.jwt.claims', '', true);

  -- 2
  j := public.conta_crm_tarea_espejo_leer(a);
  if j -> 'espejo' -> 'base' -> 'responsable_id' <> jsonb_build_object('s', otro, 'b', '99101') or j -> 'espejo' -> 'base' -> 'titulo' is null
     or not j -> 'personas' @> jsonb_build_array(jsonb_build_object('bitrix_id', '99101', 'user_id', null, 'lleva', otro)) then raise exception 'PRUEBA · 2: %', j; end if;

  -- 3
  n := (public.conta_crm_tarea_traer(c, '{"externo_id":"990005","titulo":"Nueva inventada","responsable":"99101","responsable_nombre":"General inventada"}') ->> 'tarea')::uuid;
  if (select responsable_id from public.conta_crm_tarea where id = n) is distinct from otro then raise exception 'PRUEBA · 3: la nueva nace sin nadie.'; end if;
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = n and texto like '%la llevaba General inventada, sin usuario%') then raise exception 'PRUEBA · 3: no dice quién la llevaba.'; end if;
  update public.conta_crm_bitrix_usuario set user_id = yo where account_id = c and bitrix_id = '99101';
  if public._conta_crm_tareas_las_lleva(c, '99101') is not null then raise exception 'PRUEBA · 3: tiene usuario y sigue llevándolas otro.'; end if;
  begin perform public._conta_crm_tareas_lleva_poner(c, '99101', otro); raise exception 'PRUEBA · 4: vale para quien tiene usuario.'; exception when others then if sqlerrm not like '%ya tiene usuario%' then raise; end if; end;
  raise notice 'PRUEBA BTAR QUIÉN LLEVA: bien.';
end $$;
rollback;
