-- cambia: public.conta_crm_reparto_casar · prueba: supabase/staging/sql/20261219_crmorg5b_repetidos_prueba.sql
-- cambia: public.conta_crm_reparto_unir_usuarios · prueba: supabase/staging/sql/20261219_crmorg5b_repetidos_prueba.sql
--
-- supabase/migrations/20261219T2231_crmorg5b_casar_unir_en_caliente.sql
--
-- CRMORG5 · PR B · Lo que CAMBIA EN CALIENTE para que «Es este usuario» y «Unir usuarios» dejen de dejar una ficha vacía.
-- Va justo después de la 2230 (_conta_crm_persona_fundir). Separada para que staging reciba de verdad la 2230 desde la
-- rama y esta solo en ROLLBACK.
-- CAMBIA EN CALIENTE (MISMA FIRMA, regla 2; respaldadas antes con _respaldar_funcion; la vuelta atrás las restaura):
--   · conta_crm_reparto_casar (CRMREP B, 2330): con dos personas (la de Bitrix24 y la del usuario de Sumied), la de
--     Bitrix24 se funde en la del usuario y queda de baja. Antes se quedaba con su nombre, sin nada, en su departamento.
--   · conta_crm_reparto_unir_usuarios (CRMREP B, 2330): la ficha del equipo del usuario que se une se funde en la del
--     bueno y queda de baja. El recuento lleva «ficha» y la frase lo dice.
-- Lo demás de las dos, igual, letra por letra. Nunca tocan usuarios de auth, user_profiles, roles ni conta_acceso*.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2231_crmorg5b_casar_unir_en_caliente.down.sql

set local lock_timeout = '20s';

-- ── 1 · «Es este usuario» funde las dos fichas (misma firma) ───────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_crm_reparto_casar(uuid,text,uuid)', '20261219T2231_crmorg5b_casar_unir_en_caliente');
create or replace function public.conta_crm_reparto_casar(p_cuenta uuid, p_bitrix text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := public._conta_crm_unido_final(p_cuenta, p_user);
  v_pb public.conta_crm_persona; v_pu public.conta_crm_persona;
  v_bnombre text; v_fichas int; v_antes int; v_desp int; v_prop int; v_r jsonb;
begin
  if not public._conta_crm_reparto_puede(p_cuenta) then
    raise exception 'Unir usuarios es para quien cambia los ajustes del CRM y es administrador.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_profiles p where p.account_id = p_cuenta and p.user_id = v_user and p.active is true) then
    raise exception 'Ese usuario no es de este despacho.' using errcode = '22023';
  end if;
  select b.nombre into v_bnombre from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.bitrix_id = p_bitrix;
  if not found then raise exception 'Ese usuario de Bitrix24 no está en la copia de este despacho.' using errcode = '22023'; end if;
  select * into v_pb from public.conta_crm_persona where account_id = p_cuenta and bitrix_id = p_bitrix for update;
  select * into v_pu from public.conta_crm_persona where account_id = p_cuenta and user_id = v_user for update;
  if v_pu.id is not null and v_pu.bitrix_id is not null and v_pu.bitrix_id <> p_bitrix then
    raise exception 'Ese usuario de Sumied ya está unido a otro usuario de Bitrix24.' using errcode = '23505';
  end if;
  if v_pb.id is not null and v_pb.user_id is not null and v_pb.user_id <> v_user then
    raise exception 'Ese usuario de Bitrix24 ya está unido a otro usuario de Sumied.' using errcode = '23505';
  end if;
  select count(*) into v_antes from public.conta_crm_cliente_responsable c
   where c.account_id = p_cuenta and c.estado = 'propuesta' and c.user_id is not null;

  if v_pb.id is not null and v_pu.id is not null and v_pb.id <> v_pu.id then
    -- Dos personas: la del usuario de Sumied se queda con el de Bitrix24; la otra se queda con su nombre.
    -- CRMORG5 · La de Bitrix24 se FUNDE en la del usuario (su Bitrix24, sus áreas, su equipo, sus clientes…) y queda de
    -- baja: antes se quedaba con su nombre y salía en el organigrama como una ficha vacía.
    perform public._conta_crm_persona_fundir(p_cuenta, v_pb.id, v_pu.id);
    v_r := public.conta_crm_persona_guardar(p_cuenta, v_pu.id, jsonb_build_object('bitrix_id', p_bitrix));
  elsif v_pb.id is not null then
    v_r := public.conta_crm_persona_guardar(p_cuenta, v_pb.id, jsonb_build_object('user_id', v_user));
  else
    v_r := public.conta_crm_persona_guardar(p_cuenta, v_pu.id, jsonb_build_object('user_id', v_user, 'bitrix_id', p_bitrix));
  end if;

  v_r := public.conta_crm_reparto_recalcular(p_cuenta);
  select count(*) into v_fichas from public.conta_crm_registro r
    join public.conta_crm_bitrix_crudo c on r.externo_id = c.tipo || ':' || c.bitrix_id and c.account_id = r.account_id
   where r.account_id = p_cuenta and r.externo_crm = 'bitrix24' and c.borrado_bitrix_at is null
     and c.n ->> 'responsable' = p_bitrix and r.responsable_id = v_user;
  select count(*) into v_desp from public.conta_crm_cliente_responsable c
   where c.account_id = p_cuenta and c.estado = 'propuesta' and c.user_id is not null;
  v_prop := greatest(v_desp - v_antes, 0);
  return jsonb_build_object('fichas', v_fichas, 'propuestas', v_prop, 'recalculo', v_r,
    'frase', 'Unido. ' || v_fichas || case when v_fichas = 1 then ' ficha' else ' fichas' end || ' y ' || v_prop
      || case when v_prop = 1 then ' propuesta' else ' propuestas' end || ' ahora con responsable.');
end $$;

-- ── 2 · «Unir usuarios» funde también las fichas (misma firma) ──────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_crm_reparto_unir_usuarios(uuid,uuid,uuid)', '20261219T2231_crmorg5b_casar_unir_en_caliente');
create or replace function public.conta_crm_reparto_unir_usuarios(p_cuenta uuid, p_malo uuid, p_bueno uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tareas int; v_fichas int; v_clientes int; v_prop int; v_conv int; v_bitrix int := 0; v_bx int;
  v_pm public.conta_crm_persona; v_pb public.conta_crm_persona; v_nombre text; v_origen text; v_rec jsonb;
  v_pbid uuid; v_fund jsonb; v_sinfundir boolean := false;
begin
  if not public._conta_crm_reparto_puede(p_cuenta) then
    raise exception 'Unir usuarios es para quien cambia los ajustes del CRM y es administrador.' using errcode = '42501';
  end if;
  if p_malo is null or p_bueno is null or p_malo = p_bueno then
    raise exception 'Elige dos usuarios distintos.' using errcode = '22023';
  end if;
  if (select count(*) from public.user_profiles p where p.account_id = p_cuenta and p.user_id in (p_malo, p_bueno)) <> 2 then
    raise exception 'Los dos usuarios tienen que ser de este despacho.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_crm_usuario_unido x where x.account_id = p_cuenta and x.user_id in (p_malo, p_bueno)) then
    raise exception 'Uno de los dos ya está unido a otro usuario.' using errcode = '23505';
  end if;
  if p_malo = auth.uid() then
    raise exception 'No puedes unirte a ti mismo en otro: hazlo desde el usuario bueno.' using errcode = '42501';
  end if;

  update public.conta_crm_tarea set responsable_id = p_bueno
   where account_id = p_cuenta and responsable_id = p_malo and hecha_at is null and archivado_at is null;
  get diagnostics v_tareas = row_count;
  -- Las fichas copiadas de Bitrix24 se escriben con el origen de la copia (su candado la deja pasar), como recalcular.
  v_origen := current_setting('conta_crm.origen', true);
  perform set_config('conta_crm.origen', 'copia_bitrix', true);
  update public.conta_crm_registro set responsable_id = p_bueno where account_id = p_cuenta and responsable_id = p_malo;
  get diagnostics v_fichas = row_count;
  perform set_config('conta_crm.origen', coalesce(v_origen, ''), true);
  update public.conta_crm_cliente_responsable set user_id = p_bueno where account_id = p_cuenta and user_id = p_malo and estado = 'vigente';
  get diagnostics v_clientes = row_count;
  update public.conta_crm_cliente_responsable set user_id = p_bueno where account_id = p_cuenta and user_id = p_malo and estado = 'propuesta';
  get diagnostics v_prop = row_count;
  update public.conta_crm_canal_conversacion set responsable = p_bueno where account_id = p_cuenta and responsable = p_malo;
  get diagnostics v_conv = row_count;

  -- El usuario de Bitrix24: si el bueno no tiene, se lleva el del malo.
  select * into v_pm from public.conta_crm_persona where account_id = p_cuenta and user_id = p_malo for update;
  select * into v_pb from public.conta_crm_persona where account_id = p_cuenta and user_id = p_bueno for update;
  if v_pm.bitrix_id is not null and v_pb.bitrix_id is null then
    update public.conta_crm_persona set bitrix_id = null, cambiado_at = now(), cambiado_por = auth.uid() where id = v_pm.id;
    if v_pb.id is null then
      insert into public.conta_crm_persona (account_id, user_id, bitrix_id, creado_por, cambiado_por)
      values (p_cuenta, p_bueno, v_pm.bitrix_id, auth.uid(), auth.uid());
    else
      update public.conta_crm_persona set bitrix_id = v_pm.bitrix_id, cambiado_at = now(), cambiado_por = auth.uid() where id = v_pb.id;
    end if;
    v_bitrix := 1;
  end if;
  -- La copia: los usuarios de Bitrix24 que casaban con el malo casan con el bueno.
  update public.conta_crm_bitrix_usuario set user_id = p_bueno where account_id = p_cuenta and user_id = p_malo;
  get diagnostics v_bx = row_count;
  v_bitrix := greatest(v_bitrix, v_bx);

  v_rec := jsonb_build_object('tareas', v_tareas, 'fichas', v_fichas, 'clientes', v_clientes, 'propuestas', v_prop,
                              'conversaciones', v_conv, 'bitrix', v_bitrix);
  -- CRMORG5 · La ficha del equipo del malo se FUNDE en la del bueno (áreas, equipo, clientes, tareas apartadas) y queda de
  -- baja: antes se quedaba vacía. Nunca se toca su usuario (auth, user_profiles, roles ni accesos).
  -- Si las dos fichas tienen un usuario de Bitrix24 DISTINTO no se funden (son dos personas del equipo de Bitrix24): la unión de
  -- usuarios sigue como antes, sin fundir las fichas, y la frase lo dice.
  if v_pm.id is not null and v_pm.bitrix_id is not null and v_pb.bitrix_id is not null and v_pm.bitrix_id <> v_pb.bitrix_id then
    v_sinfundir := true;
  elsif v_pm.id is not null then
    select pe.id into v_pbid from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.user_id = p_bueno;
    if v_pbid is null then
      insert into public.conta_crm_persona (account_id, user_id, creado_por, cambiado_por)
      values (p_cuenta, p_bueno, auth.uid(), auth.uid()) returning id into v_pbid;
    end if;
    -- «Unir usuarios» es lo único que puede fundir dos fichas con usuario de Sumied distinto (la guarda de fundir lo pide).
    perform set_config('conta_crm.unir_usuarios', 'on', true);
    v_fund := public._conta_crm_persona_fundir(p_cuenta, v_pm.id, v_pbid);
    perform set_config('conta_crm.unir_usuarios', '', true);
    v_rec := v_rec || jsonb_build_object('ficha', v_fund - 'fundida_en');
  end if;
  insert into public.conta_crm_usuario_unido (account_id, user_id, unido_a, unido_por, recuento)
  values (p_cuenta, p_malo, p_bueno, auth.uid(), v_rec);

  select coalesce(nullif(btrim(p.display_name), ''), u.email::text) into v_nombre
    from public.user_profiles p join auth.users u on u.id = p.user_id where p.account_id = p_cuenta and p.user_id = p_bueno;
  return v_rec || jsonb_build_object('frase', 'Unido en ' || coalesce(v_nombre, 'el usuario elegido') || '. Pasan '
    || v_tareas || case when v_tareas = 1 then ' tarea abierta, ' else ' tareas abiertas, ' end
    || v_fichas || case when v_fichas = 1 then ' ficha, ' else ' fichas, ' end
    || v_clientes || case when v_clientes = 1 then ' cliente, ' else ' clientes, ' end
    || v_prop || case when v_prop = 1 then ' propuesta y ' else ' propuestas y ' end
    || v_conv || case when v_conv = 1 then ' conversación' else ' conversaciones' end
    || case when v_bitrix > 0 then '; y su usuario de Bitrix24.' else '.' end
    || case when v_fund is not null then ' Su ficha del equipo (áreas y equipo) pasa también; se puede separar.' else '' end
    || case when v_sinfundir then ' Sus fichas del equipo no se funden: tienen un usuario de Bitrix24 distinto.' else '' end);
end $$;

-- Los permisos, como estaban (create or replace los conserva; se repiten por si acaso).
revoke all on function public.conta_crm_reparto_casar(uuid, text, uuid) from public, anon;
revoke all on function public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_crm_reparto_casar(uuid, text, uuid) to authenticated, service_role;
grant execute on function public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid) to authenticated, service_role;
