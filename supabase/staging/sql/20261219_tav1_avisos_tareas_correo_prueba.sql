-- supabase/staging/sql/20261219_tav1_avisos_tareas_correo_prueba.sql
--
-- SOLO STAGING. Prueba de la 2310 (TAV1). Todo en una transacción con ROLLBACK. Con la cuenta A de las semillas (c01a…):
--   1. las tablas y funciones existen; la cola y las funciones internas no las ejecuta anon ni authenticated;
--   2. el resumen de la mañana: una tarea vencida, una de hoy y un paso de la lista de la persona salen en SU correo, y no en el de otra;
--   3. sin nada pendiente, no sale correo; el mismo día no se repite (clave única);
--   4. el aviso al vencer un paso: correo + aviso dentro del CRM, una sola vez aunque el ciclo corra dos veces;
--   5. la preferencia personal y el interruptor del despacho apagan el correo; una cuenta sin perfil activo no recibe nada;
--   6. solo un administrador cambia el ajuste del despacho; el cuerpo del correo no lleva importes.
begin;
do $$
declare v_cuenta uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_admin uuid := 'c01a0000-0000-4000-8000-0000000000a1'; v_enc uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        v_t1 uuid; v_t2 uuid; v_t3 uuid; v_n int; v_txt text; r jsonb; v_ahora timestamptz := timestamptz '2027-01-13 08:10:00+01'; v_av int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TAV1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_crm_correo_cola') is null or to_regprocedure('public.conta_crm_correo_ciclo(timestamptz)') is null then raise exception 'PRUEBA TAV1 · 1: falta la 2310.'; end if;
  if has_table_privilege('authenticated', 'public.conta_crm_correo_cola', 'select') or has_function_privilege('anon', 'public.conta_crm_correo_ciclo(timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_crm_correo_reclamar(int)', 'execute') then raise exception 'PRUEBA TAV1 · 1: la cola y el ciclo son solo del servicio.'; end if;

  -- Sin ruido de otras tareas de la cuenta
  delete from public.conta_crm_correo_cola where account_id = v_cuenta;
  update public.conta_crm_tarea set archivado_at = now() where account_id = v_cuenta and hecha_at is null and archivado_at is null;

  -- Madrid, 13/01/2027 08:10: una vencida (12/01), una de hoy a las 17:00, y un paso con plazo hoy; otra de otra persona
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por, vence_at) values (v_cuenta, 'PRUEBA tarea vencida', v_admin, v_admin, timestamptz '2027-01-12 17:00:00+01') returning id into v_t1;
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por, vence_at) values (v_cuenta, 'PRUEBA tarea de hoy', v_admin, v_admin, timestamptz '2027-01-13 17:00:00+01') returning id into v_t2;
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por, vence_at) values (v_cuenta, 'PRUEBA tarea ajena', v_enc, v_enc, timestamptz '2027-01-13 12:00:00+01') returning id into v_t3;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, texto, responsable_id, vence_at) values (v_cuenta, v_t2, 'PRUEBA paso de hoy', v_admin, timestamptz '2027-01-13 09:00:00+01');

  r := public.conta_crm_correo_ciclo(v_ahora);
  select texto into v_txt from public.conta_crm_correo_cola where account_id = v_cuenta and user_id = v_admin and tipo = 'resumen';
  if v_txt is null then raise exception 'PRUEBA TAV1 · 2: no hay resumen para la persona con tareas (%).', r; end if;
  if v_txt not like '%EN ROJO%' or v_txt not like '%PRUEBA tarea vencida%' or v_txt not like '%PARA HOY%' or v_txt not like '%PRUEBA paso de hoy%' then raise exception 'PRUEBA TAV1 · 2: el resumen no lleva lo esperado: %', v_txt; end if;
  if v_txt like '%PRUEBA tarea ajena%' then raise exception 'PRUEBA TAV1 · 2: el resumen lleva la tarea de otra persona.'; end if;
  if v_txt ~ '[0-9]+[.,][0-9]{2}\s*€' then raise exception 'PRUEBA TAV1 · 6: el correo lleva importes.'; end if;
  select texto into v_txt from public.conta_crm_correo_cola where account_id = v_cuenta and user_id = v_enc and tipo = 'resumen';
  if v_txt is null or v_txt like '%PRUEBA tarea vencida%' then raise exception 'PRUEBA TAV1 · 2: el resumen de la otra persona está mal.'; end if;

  -- 3 · el mismo día no se repite
  select count(*) into v_n from public.conta_crm_correo_cola where account_id = v_cuenta and tipo = 'resumen';
  perform public.conta_crm_correo_ciclo(v_ahora);
  if (select count(*) from public.conta_crm_correo_cola where account_id = v_cuenta and tipo = 'resumen') <> v_n then raise exception 'PRUEBA TAV1 · 3: el resumen se repite el mismo día.'; end if;

  -- 4 · el paso vence a las 09:00: a las 09:10 sale el aviso, una vez
  select count(*) into v_av from public.conta_crm_aviso where account_id = v_cuenta and user_id = v_admin;
  perform public.conta_crm_correo_ciclo(timestamptz '2027-01-13 09:10:00+01');
  perform public.conta_crm_correo_ciclo(timestamptz '2027-01-13 09:15:00+01');
  select count(*) into v_n from public.conta_crm_correo_cola where account_id = v_cuenta and user_id = v_admin and tipo = 'vencida' and asunto like '%PRUEBA paso de hoy%';
  if v_n <> 1 then raise exception 'PRUEBA TAV1 · 4: el aviso del paso vencido debía ser 1 y es %.', v_n; end if;
  if (select count(*) from public.conta_crm_aviso where account_id = v_cuenta and user_id = v_admin) <> v_av + 1 then raise exception 'PRUEBA TAV1 · 4: falta el aviso dentro del CRM.'; end if;

  -- 5 · preferencia personal y despacho
  delete from public.conta_crm_correo_cola where account_id = v_cuenta;
  insert into public.conta_crm_correo_pref (user_id, account_id, resumen, vencida) values (v_admin, v_cuenta, false, false);
  perform public.conta_crm_correo_ciclo(timestamptz '2027-01-14 08:10:00+01');
  perform public.conta_crm_correo_ciclo(timestamptz '2027-01-13 09:20:00+01');
  if exists (select 1 from public.conta_crm_correo_cola where account_id = v_cuenta and user_id = v_admin) then raise exception 'PRUEBA TAV1 · 5: la preferencia personal no apaga el correo.'; end if;
  delete from public.conta_crm_correo_cola where account_id = v_cuenta;
  insert into public.conta_crm_correo_ajuste (account_id, resumen_activo) values (v_cuenta, false);
  delete from public.conta_crm_correo_pref where account_id = v_cuenta;
  perform public.conta_crm_correo_ciclo(timestamptz '2027-01-14 08:15:00+01');
  if exists (select 1 from public.conta_crm_correo_cola where account_id = v_cuenta and tipo = 'resumen' and clave like '%2027-01-14') then raise exception 'PRUEBA TAV1 · 5: el despacho no puede apagar el resumen.'; end if;
  -- fin de semana: con laborables no sale
  update public.conta_crm_correo_ajuste set resumen_activo = true, solo_laborables = true where account_id = v_cuenta;
  perform public.conta_crm_correo_ciclo(timestamptz '2027-01-16 08:10:00+01');
  if exists (select 1 from public.conta_crm_correo_cola where clave like '%2027-01-16') then raise exception 'PRUEBA TAV1 · 5: sale en sábado con «solo laborables».'; end if;
  -- 6 · solo un administrador cambia el ajuste del despacho
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_enc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.conta_crm_correo_ajuste_guardar(v_cuenta, '{"hora": 9}'::jsonb);
    raise exception 'PRUEBA TAV1 · 6: un encargado cambió el ajuste del despacho.';
  exception when insufficient_privilege then null;
  end;
  r := public.conta_crm_correo_pref_guardar(v_cuenta, true, false);
  if (r ->> 'mi_vencida')::boolean then raise exception 'PRUEBA TAV1 · 6: la preferencia no se guardó.'; end if;
  reset role;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.conta_crm_correo_ajuste_guardar(v_cuenta, '{"hora": 9, "dias_adelante": 3}'::jsonb);
  if (r ->> 'hora')::int <> 9 or (r ->> 'dias_adelante')::int <> 3 then raise exception 'PRUEBA TAV1 · 6: el administrador no pudo cambiar el ajuste.'; end if;
  reset role;
  -- una persona sin perfil activo no recibe
  update public.user_profiles set active = false where user_id = v_enc and account_id = v_cuenta;
  perform public.conta_crm_correo_ciclo(timestamptz '2027-01-15 08:10:00+01');
  if exists (select 1 from public.conta_crm_correo_cola where user_id = v_enc and clave like '%2027-01-15') then raise exception 'PRUEBA TAV1 · 5: un perfil inactivo recibe correo.'; end if;

  raise notice 'PRUEBA TAV1: bien.';
end $$;
rollback;
