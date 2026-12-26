-- supabase/staging/sql/20261226_crmp1_respuestas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1830 (CRMP1). Todo en una transacción con ROLLBACK, con las cuentas A y B de las semillas.
--    1. un administrador crea, cambia y quita; no puede haber dos con el mismo nombre, y quitada una, su nombre se puede usar otra vez;
--    2. quien no es administrador ni encargado la lee y no la cambia;
--    3. otra cuenta no la ve, y nadie escribe en una cuenta que no es la suya; sin sesión, nada.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; ajeno uuid; b uuid; otro uuid; r uuid; n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CRMP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  select u.user_id, u.account_id into ajeno, b from public.user_profiles u where u.account_id::text like 'c01b0000%' and u.user_id::text like 'c01b0000%' limit 1;
  if ajeno is null then raise exception 'PRUEBA CRMP1: falta la cuenta B de las semillas.'; end if;

  -- 1
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.conta_crm_respuesta (account_id, nombre, texto) values (c, 'CRMP1 prueba', 'Hola {nombre}') returning id into r;
  begin insert into public.conta_crm_respuesta (account_id, nombre, texto) values (c, ' crmp1 PRUEBA ', 'X'); raise exception 'PRUEBA CRMP1 · 1: deja repetir el nombre.';
  exception when unique_violation then null; end;
  begin insert into public.conta_crm_respuesta (account_id, nombre, texto) values (c, 'CRMP1 vacía', '  '); raise exception 'PRUEBA CRMP1 · 1: deja un texto vacío.';
  exception when check_violation then null; end;
  update public.conta_crm_respuesta set texto = 'Buenos días' where id = r; get diagnostics n = row_count;
  if n <> 1 then raise exception 'PRUEBA CRMP1 · 1: no se cambia.'; end if;
  begin insert into public.conta_crm_respuesta (account_id, nombre, texto) values (b, 'CRMP1 ajena', 'X'); raise exception 'PRUEBA CRMP1 · 3: escribe en otra cuenta.';
  exception when insufficient_privilege then null; end;
  begin delete from public.conta_crm_respuesta where id = r; raise exception 'PRUEBA CRMP1 · 1: se puede borrar.';
  exception when insufficient_privilege then null; end;

  -- 3
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ajeno, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.conta_crm_respuesta where id = r) then raise exception 'PRUEBA CRMP1 · 3: otra cuenta la ve.'; end if;
  update public.conta_crm_respuesta set texto = 'X' where id = r; get diagnostics n = row_count;
  if n <> 0 then raise exception 'PRUEBA CRMP1 · 3: otra cuenta la cambia.'; end if;
  reset role; set local role anon;
  begin perform 1 from public.conta_crm_respuesta; raise exception 'PRUEBA CRMP1 · 3: se lee sin sesión.';
  exception when insufficient_privilege then null; end;
  reset role;

  -- 2 · Alguien de la cuenta A sin ese papel (si las semillas lo tienen).
  for otro in select u.user_id from public.user_profiles u where u.account_id = c and u.user_id <> yo loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', otro, 'role', 'authenticated')::text, true);
    if coalesce(public._conta_crm_mi_rol(), '') not in ('administrador', 'encargado') then
      set local role authenticated;
      if not exists (select 1 from public.conta_crm_respuesta where id = r) then raise exception 'PRUEBA CRMP1 · 2: su despacho no la lee.'; end if;
      update public.conta_crm_respuesta set texto = 'X' where id = r; get diagnostics n = row_count;
      if n <> 0 then raise exception 'PRUEBA CRMP1 · 2: la cambia quien no puede.'; end if;
      reset role;
      raise notice 'PRUEBA CRMP1 · 2: comprobado con un papel sin permiso.';
      exit;
    end if;
  end loop;

  -- 1 · Quitada, su nombre se puede usar otra vez.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.conta_crm_respuesta set archivado_at = now() where id = r;
  insert into public.conta_crm_respuesta (account_id, nombre, texto) values (c, 'CRMP1 prueba', 'Otra vez');
  reset role;
  raise notice 'PRUEBA CRMP1: todo bien.';
end $$;
rollback;
