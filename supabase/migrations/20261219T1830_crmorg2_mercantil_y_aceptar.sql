-- supabase/migrations/20261219T1830_crmorg2_mercantil_y_aceptar.sql
--
-- CRMORG2 · Organigrama, PR 2: Mercantil como área y aceptar por fila (docs/conta/crm/organigrama_diseno.md §6.2, §11.2, §16 D2, §17).
--   1 · Los dos check de FD10 admiten 'mercantil' (D2): conta_crm_cliente_responsable.area y conta_crm_bitrix_campo_area.area.
--   2 · _conta_crm_responsable_aceptar_fila (NUEVA): convierte la propia fila de la propuesta en la vigente, sin perder
--       persona_id, motivo, origen ni la pista de Bitrix24. Sin usuario, la deja «aceptada a la espera».
--   3 · _conta_crm_responsable_poner (misma firma): rellena persona_id y descarta la propuesta como 'sustituida'; admite 'mercantil'.
--   4 · conta_crm_cliente_responsable_aceptar (misma firma): envoltorio de la nueva; ya no fuerza 'bitrix' ni falla sin usuario.
--   5 · conta_crm_cliente_responsable_descartar (misma firma): marca descartada_por = 'usuario'.
-- Ninguna función gana parámetros (regla 2). El arreglo de datos de descartada_por va en su propio fichero
-- (20261219T1831_crmorg2_descartadas_datos.sql). Nada en el camino del pedido; nada de cobros, recibos, party ni conta_acceso*.
-- Los consumidores actuales no cambian: conta_crm_responsable_de y conta_crm_cliente_responsables siguen con sus cinco áreas.
--
-- cambia: public.conta_crm_cliente_responsable · prueba: supabase/staging/sql/20261219_crmorg2_aceptar_prueba.sql
-- cambia: public.conta_crm_bitrix_campo_area · prueba: supabase/staging/sql/20261219_crmorg2_aceptar_prueba.sql
-- cambia: public._conta_crm_responsable_poner · prueba: supabase/staging/sql/20261219_crmorg2_aceptar_prueba.sql
-- cambia: public.conta_crm_cliente_responsable_aceptar · prueba: supabase/staging/sql/20261219_crmorg2_aceptar_prueba.sql
-- cambia: public.conta_crm_cliente_responsable_descartar · prueba: supabase/staging/sql/20261219_crmorg2_aceptar_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T1830_crmorg2_mercantil_y_aceptar.down.sql

set local lock_timeout = '20s';

-- ── 0 · Respaldo de lo que se reemplaza (la definición de antes, por si hay que volver) ─────────────────────────
select public._respaldar_funcion('public._conta_crm_responsable_poner(uuid,uuid,text,uuid,text,text)', '20261219T1830_crmorg2_mercantil_y_aceptar');
select public._respaldar_funcion('public.conta_crm_cliente_responsable_aceptar(uuid,uuid,text)', '20261219T1830_crmorg2_mercantil_y_aceptar');
select public._respaldar_funcion('public.conta_crm_cliente_responsable_descartar(uuid,uuid,text)', '20261219T1830_crmorg2_mercantil_y_aceptar');

-- ── 1 · Mercantil, área (D2): quitar y volver a poner los dos check (se puede pasar dos veces) ─────────────────
alter table public.conta_crm_cliente_responsable drop constraint if exists conta_crm_cliente_responsable_area_check;
alter table public.conta_crm_cliente_responsable
  add constraint conta_crm_cliente_responsable_area_check check (area in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'));
alter table public.conta_crm_bitrix_campo_area drop constraint if exists conta_crm_bitrix_campo_area_area_check;
alter table public.conta_crm_bitrix_campo_area
  add constraint conta_crm_bitrix_campo_area_area_check check (area is null or area in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'));

-- ── 2 · Aceptar la propia fila (NUEVA, interna) ──────────────────────────────────────────────────────────────────
-- Con usuario: la vigente de antes pasa a «anterior» y la propuesta pasa a «vigente» con todo lo suyo (persona_id, motivo,
-- origen, bitrix_campo, bitrix_usuario). Sin usuario: solo apunta aceptada_at y aceptada_por («aceptada a la espera»).
-- Si la vigente ya es esa misma persona, no hay nada que cambiar: la propuesta queda como 'sustituida' (no se volverá a pedir).
-- Devuelve {area, antes, despues, igual}, como _conta_crm_responsable_poner, más a_la_espera.
create or replace function public._conta_crm_responsable_aceptar_fila(p_fila uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f record; v_general uuid; v_vid uuid; v_antes uuid; v_user uuid; v_estado text;
begin
  select r.account_id, r.party_id, r.area into f from public.conta_crm_cliente_responsable r where r.id = p_fila;
  -- Una fila que no existe y una de otra cuenta dan lo mismo: no se dice cuál.
  if not found or (auth.uid() is not null and not coalesce(f.account_id = any (public.current_user_account_ids()::uuid[]), false)) then
    raise exception 'Esta propuesta no es de tu cuenta.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party pa where pa.id = f.party_id and pa.account_id = f.account_id) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  select d.user_id into v_general from public.conta_crm_responsable_de(f.account_id, f.party_id, 'general') d;
  if not public._conta_crm_puede(f.account_id, v_general, null, true) then
    raise exception 'No puedes cambiar quién lleva a este cliente.' using errcode = '42501';
  end if;
  -- El mismo cerrojo de par que _conta_crm_responsable_poner: dos cambios a la vez no dejan dos vigentes.
  perform pg_advisory_xact_lock(hashtextextended(f.account_id::text || f.party_id::text || f.area, 0));
  select r.user_id, r.estado into v_user, v_estado from public.conta_crm_cliente_responsable r where r.id = p_fila for update;
  if v_estado is distinct from 'propuesta' then
    raise exception 'Esa propuesta ya no está pendiente.' using errcode = 'P0002';
  end if;
  select r.id, r.user_id into v_vid, v_antes from public.conta_crm_cliente_responsable r
   where r.account_id = f.account_id and r.party_id = f.party_id and r.area = f.area and r.estado = 'vigente' for update;
  if v_user is null then
    update public.conta_crm_cliente_responsable set aceptada_at = coalesce(aceptada_at, now()), aceptada_por = auth.uid(), cambiado_por = auth.uid()
     where id = p_fila;
    return jsonb_build_object('area', f.area, 'antes', v_antes, 'despues', null, 'igual', false, 'a_la_espera', true);
  end if;
  if not public._conta_crm_usuario_activo(f.account_id, v_user) then
    raise exception 'Esa persona no tiene usuario activo en la cuenta: no puede llevar clientes.' using errcode = '22023';
  end if;
  if v_antes is not distinct from v_user then
    update public.conta_crm_cliente_responsable
       set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
     where id = p_fila;
    return jsonb_build_object('area', f.area, 'antes', v_antes, 'despues', v_user, 'igual', true, 'a_la_espera', false);
  end if;
  if v_vid is not null then
    update public.conta_crm_cliente_responsable set estado = 'anterior', hasta_at = now(), cambiado_por = auth.uid() where id = v_vid;
  end if;
  update public.conta_crm_cliente_responsable
     set estado = 'vigente', desde_at = now(), hasta_at = null, aceptada_at = coalesce(aceptada_at, now()), aceptada_por = auth.uid(), cambiado_por = auth.uid()
   where id = p_fila;
  return jsonb_build_object('area', f.area, 'antes', v_antes, 'despues', v_user, 'igual', false, 'a_la_espera', false);
end $$;
comment on function public._conta_crm_responsable_aceptar_fila(uuid) is
  'CRMORG2 · Convierte la propia fila de una propuesta en la vigente (conserva persona_id, motivo, origen y pista de Bitrix24); la vigente de antes pasa a anterior. Sin usuario, solo apunta aceptada_at y aceptada_por. Mismo cerrojo de par y misma comprobación (_conta_crm_puede) que _conta_crm_responsable_poner. Devuelve {area, antes, despues, igual, a_la_espera}.';

-- ── 3 · Poner a mano (misma firma): persona_id en la vigente, propuesta 'sustituida', y 'mercantil' ───────────────
create or replace function public._conta_crm_responsable_poner(p_cuenta uuid, p_party uuid, p_area text, p_user uuid, p_origen text, p_campo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_antes uuid; v_general uuid; v_id uuid; v_persona uuid;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  -- El cliente tiene que ser de esa cuenta (si no, alguien de A podría colgar un responsable de un cliente de B).
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  if p_area is null or p_area not in ('general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil') then
    raise exception 'Área desconocida: %.', p_area using errcode = '22023';
  end if;
  select d.user_id into v_general from public.conta_crm_responsable_de(p_cuenta, p_party, 'general') d;
  if not public._conta_crm_puede(p_cuenta, v_general, null, true) then
    raise exception 'No puedes cambiar quién lleva a este cliente.' using errcode = '42501';
  end if;
  if p_user is not null and not public._conta_crm_usuario_activo(p_cuenta, p_user) then
    raise exception 'Esa persona no tiene usuario activo en la cuenta: no puede llevar clientes.' using errcode = '22023';
  end if;
  -- Bloquea el par (cliente, área) para que dos cambios a la vez no dejen dos vigentes.
  perform pg_advisory_xact_lock(hashtextextended(p_cuenta::text || p_party::text || p_area, 0));
  select r.id, r.user_id into v_id, v_antes from public.conta_crm_cliente_responsable r
   where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'vigente' for update;
  if v_antes is not distinct from p_user then
    return jsonb_build_object('area', p_area, 'antes', v_antes, 'despues', p_user, 'igual', true);
  end if;
  if v_id is not null then
    update public.conta_crm_cliente_responsable set estado = 'anterior', hasta_at = now() where id = v_id;
  end if;
  if p_user is not null then
    -- La persona del equipo de ese usuario, en esa cuenta (regla 9): una por usuario y cuenta (conta_crm_persona_usuario_key).
    select pe.id into v_persona from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.user_id = p_user;
    insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, bitrix_campo, cambiado_por)
    values (p_cuenta, p_party, p_area, p_user, v_persona, 'vigente', p_origen, p_campo, auth.uid());
  end if;
  -- Lo decidido en Sumied manda: la propuesta del área deja de estar pendiente. Queda «sustituida», no «rechazada»:
  -- el reparto puede volver a proponer ese par si queda libre (solo respeta las que descartó el usuario).
  update public.conta_crm_cliente_responsable
     set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and party_id = p_party and area = p_area and estado = 'propuesta';
  return jsonb_build_object('area', p_area, 'antes', v_antes, 'despues', p_user, 'igual', false);
end $$;

-- ── 4 · Aceptar (misma firma): envoltorio de aceptar_fila ─────────────────────────────────────────────────────────
create or replace function public.conta_crm_cliente_responsable_aceptar(p_cuenta uuid, p_party uuid, p_area text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_fila uuid;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  select r.id into v_fila from public.conta_crm_cliente_responsable r
   where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'propuesta';
  if v_fila is null then raise exception 'No hay propuesta para esta área.' using errcode = 'P0002'; end if;
  return public._conta_crm_responsable_aceptar_fila(v_fila);
end $$;
comment on function public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text) is
  'FD10 · CRMORG2 · Acepta la propuesta del área: la propia fila pasa a vigente con su origen y su motivo (_conta_crm_responsable_aceptar_fila). Si la persona aún no tiene usuario, queda aceptada a la espera. Devuelve {area, antes, despues, igual, a_la_espera}.';

-- ── 5 · Descartar (misma firma): lo descartó el usuario ──────────────────────────────────────────────────────────
create or replace function public.conta_crm_cliente_responsable_descartar(p_cuenta uuid, p_party uuid, p_area text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_general uuid; v_n integer;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  -- El cliente tiene que ser de esa cuenta (si no, alguien de A podría colgar un responsable de un cliente de B).
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de tu cuenta.' using errcode = '42501';
  end if;
  select d.user_id into v_general from public.conta_crm_responsable_de(p_cuenta, p_party, 'general') d;
  if not public._conta_crm_puede(p_cuenta, v_general, null, true) then
    raise exception 'No puedes cambiar quién lleva a este cliente.' using errcode = '42501';
  end if;
  update public.conta_crm_cliente_responsable
     set estado = 'descartada', descartada_por = 'usuario', hasta_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and party_id = p_party and area = p_area and estado = 'propuesta';
  get diagnostics v_n = row_count;
  return jsonb_build_object('area', p_area, 'descartadas', v_n);
end $$;

-- ── 6 · Permisos: explícitos (la línea base da GRANT ALL a anon y a authenticated por defecto) ───────────────────
revoke all on function public._conta_crm_responsable_aceptar_fila(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_responsable_poner(uuid, uuid, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text) from public, anon;
revoke all on function public.conta_crm_cliente_responsable_descartar(uuid, uuid, text) from public, anon;
grant execute on function public._conta_crm_responsable_aceptar_fila(uuid) to service_role;
grant execute on function public._conta_crm_responsable_poner(uuid, uuid, text, uuid, text, text) to service_role;
grant execute on function public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_responsable_descartar(uuid, uuid, text) to authenticated, service_role;
