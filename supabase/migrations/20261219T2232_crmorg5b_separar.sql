-- cambia: public.conta_crm_persona_deshacer_baja · prueba: supabase/staging/sql/20261219_crmorg5b_repetidos_prueba.sql
-- cambia: public.conta_crm_montar_deshacer · prueba: supabase/staging/sql/20261219_crmorg5b_repetidos_prueba.sql
-- cambia: public.conta_crm_montar_datos · prueba: supabase/staging/sql/20261219_crmorg5b_repetidos_prueba.sql
--
-- supabase/migrations/20261219T2232_crmorg5b_separar.sql
--
-- CRMORG5 · PR B (revisión del #1431): fundir se puede DESHACER, y varias guardas.
-- AÑADE una función (conta_crm_persona_separar) y REHACE dos de esta misma tanda, que no existen en producción (create or replace,
-- misma firma, con su revoke y su grant):
--   · _conta_crm_persona_fundir: apunta los ids movidos (áreas, jefaturas, suplencias, clientes, tareas, traspasos y sus líneas) en
--     baja_traspaso.ids; deja a null el suplente cruzado; se niega si las dos fichas tienen un user_id distinto (solo «Unir usuarios»
--     la deja pasar, con el ajuste local conta_crm.unir_usuarios); el recuento de clientes es count(distinct party_id).
--   · conta_crm_persona_unir: añade «Se puede separar después.» a su frase y devuelve la persona.
--   · conta_crm_persona_separar (NUEVA): devuelve a la ficha fundida lo que pasó a la otra, id a id, y la reactiva. SOLO deshace la
--     unión de una ficha suelta: se niega si la ficha tiene usuario de Sumied (o está en conta_crm_usuario_unido) o si tenía un
--     usuario de Bitrix24 (la fundió «Es este usuario»). Los clientes que dice son distintos (count distinct party_id).
-- CAMBIA EN CALIENTE (MISMA FIRMA, regla 2; respaldadas antes con _respaldar_funcion; la vuelta atrás las restaura). Ninguna es del
-- camino del pedido ni toca conta_acceso*:
--   · conta_crm_persona_deshacer_baja (CRM15): una ficha fundida (baja_traspaso.fundida_en) no se desbaja: «Esta ficha se fundió: usa Separar.»
--   · conta_crm_montar_deshacer (CRMORG5 #1418): se salta a las personas fundidas después del montaje y lo dice en la frase.
--   · conta_crm_montar_datos (CRMORG5 #1418): cada persona lleva además «clientes» (count distinct party_id de todas sus áreas), para
--     enseñar antes de unir los mismos clientes distintos que dirá la base.
-- Nunca toca usuarios de auth, user_profiles, roles ni conta_acceso*. Toda consulta ancla por account_id (regla 9).
-- Vuelta atrás: supabase/vuelta-atras/20261219T2232_crmorg5b_separar.down.sql

set local lock_timeout = '20s';

-- ── 1 · Fundir (ayuda interna), con lo que se mueve apuntado para poder separar ─────────────────────────────────────
-- Misma firma que la de la 2230 (create or replace: es de esta misma tanda y no existe en producción).
create or replace function public._conta_crm_persona_fundir(p_cuenta uuid, p_de uuid, p_a uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_de public.conta_crm_persona; v_a public.conta_crm_persona;
  n_areas int := 0; n_jefe int := 0; n_cli int := 0; n_tar int := 0; n_sup int := 0; n_tr int := 0; n_x int; v_rec jsonb;
  i_areas jsonb; i_deps jsonb; i_sup jsonb; i_cli jsonb; i_tar jsonb; i_tr1 jsonb; i_tr2 jsonb; i_l1 jsonb; i_l2 jsonb;
  a_de_filas jsonb; v_antes jsonb; v_bx boolean := false;
begin
  if p_de is null or p_a is null or p_de = p_a then raise exception 'Elige dos personas distintas.' using errcode = '22023'; end if;
  select * into v_de from public.conta_crm_persona where id = p_de and account_id = p_cuenta for update;
  select * into v_a from public.conta_crm_persona where id = p_a and account_id = p_cuenta for update;
  if v_de.id is null or v_a.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  if v_a.baja_at is not null then raise exception 'La persona que se queda está de baja.' using errcode = '22023'; end if;
  if v_de.baja_at is not null then
    return jsonb_build_object('ya', true, 'fundida_en', v_de.baja_traspaso -> 'fundida_en');
  end if;
  if v_de.bitrix_id is not null and v_a.bitrix_id is not null and v_de.bitrix_id <> v_a.bitrix_id then
    raise exception 'Las dos tienen un usuario de Bitrix24 distinto: no son la misma persona.' using errcode = '23505';
  end if;
  -- Dos fichas con usuario de Sumied distinto no se funden por aquí: solo «Unir usuarios» lo hace (avisa con este ajuste local).
  if v_de.user_id is not null and v_a.user_id is not null and v_de.user_id <> v_a.user_id
     and coalesce(current_setting('conta_crm.unir_usuarios', true), '') <> 'on' then
    raise exception 'Las dos fichas tienen un usuario de Sumied distinto: dos usuarios se unen con «Unir usuarios».' using errcode = '22023';
  end if;

  -- Cómo estaban las dos, para separarlas.
  v_antes := jsonb_build_object(
    'a', jsonb_build_object('nombre', v_a.nombre, 'correo', v_a.correo, 'movil', v_a.movil, 'cargo', v_a.cargo, 'foto_ruta', v_a.foto_ruta,
                            'departamento_id', v_a.departamento_id, 'suplente_id', v_a.suplente_id, 'bitrix_id', v_a.bitrix_id),
    'de', jsonb_build_object('departamento_id', v_de.departamento_id, 'suplente_id', v_de.suplente_id, 'bitrix_id', v_de.bitrix_id));
  -- Suplente cruzado: si la que se queda tenía de suplente a la fundida, no puede quedarse con ella de suplente.
  if v_a.suplente_id = p_de then
    update public.conta_crm_persona set suplente_id = null where id = p_a;
  end if;
  -- El usuario de Bitrix24, si la que se queda no tiene (el índice único obliga a quitarlo antes).
  if v_a.bitrix_id is null and v_de.bitrix_id is not null then
    update public.conta_crm_persona set bitrix_id = null where id = p_de;
    update public.conta_crm_persona set bitrix_id = v_de.bitrix_id where id = p_a;
    v_bx := true;
  end if;
  -- Los datos que le faltan.
  update public.conta_crm_persona
     set nombre = coalesce(nombre, v_de.nombre), correo = coalesce(correo, v_de.correo), movil = coalesce(movil, v_de.movil),
         cargo = coalesce(cargo, v_de.cargo), foto_ruta = coalesce(foto_ruta, v_de.foto_ruta),
         departamento_id = coalesce(departamento_id, v_de.departamento_id),
         suplente_id = coalesce(suplente_id, nullif(v_de.suplente_id, p_a)),
         cambiado_at = now(), cambiado_por = auth.uid()
   where id = p_a;
  -- Sus áreas: las que la otra no tenía (si las dos están en un área, vale lo de la que se queda).
  select coalesce(jsonb_agg(to_jsonb(pa) - 'account_id'), '[]') into a_de_filas
    from public.conta_crm_persona_area pa where pa.account_id = p_cuenta and pa.persona_id = p_de;
  with ins as (
    insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
    select p_cuenta, p_a, pa.area, pa.papel, pa.capacidad, now(), auth.uid()
      from public.conta_crm_persona_area pa where pa.account_id = p_cuenta and pa.persona_id = p_de
    on conflict (persona_id, area) do nothing returning area)
  select coalesce(jsonb_agg(area), '[]'), count(*) into i_areas, n_areas from ins;
  delete from public.conta_crm_persona_area where account_id = p_cuenta and persona_id = p_de;
  -- Lo que apuntaba a la otra (con los ids, para poder devolverlo).
  with u as (update public.conta_crm_departamento set responsable_id = p_a, cambiado_at = now(), cambiado_por = auth.uid()
              where account_id = p_cuenta and responsable_id = p_de returning id)
  select coalesce(jsonb_agg(id), '[]'), count(*) into i_deps, n_jefe from u;
  with u as (update public.conta_crm_persona set suplente_id = p_a where account_id = p_cuenta and suplente_id = p_de and id <> p_a returning id)
  select coalesce(jsonb_agg(id), '[]'), count(*) into i_sup, n_sup from u;
  -- Clientes: los DISTINTOS (count distinct party_id), no las filas cliente-área.
  with u as (update public.conta_crm_cliente_responsable set persona_id = p_a where account_id = p_cuenta and persona_id = p_de returning id, party_id)
  select coalesce(jsonb_agg(id), '[]'), count(distinct party_id) into i_cli, n_cli from u;
  with u as (update public.conta_crm_tarea set para_persona_id = p_a where account_id = p_cuenta and para_persona_id = p_de returning id)
  select coalesce(jsonb_agg(id), '[]'), count(*) into i_tar, n_tar from u;
  with u as (update public.conta_crm_traspaso set persona_id = p_a where account_id = p_cuenta and persona_id = p_de returning id)
  select coalesce(jsonb_agg(id), '[]'), count(*) into i_tr1, n_x from u;
  n_tr := n_tr + n_x;
  with u as (update public.conta_crm_traspaso set a_persona_id = p_a where account_id = p_cuenta and a_persona_id = p_de returning id)
  select coalesce(jsonb_agg(id), '[]'), count(*) into i_tr2, n_x from u;
  n_tr := n_tr + n_x;
  with u as (update public.conta_crm_traspaso_linea set de_persona = p_a where account_id = p_cuenta and de_persona = p_de returning traspaso_id, orden)
  select coalesce(jsonb_agg(jsonb_build_object('t', traspaso_id, 'o', orden)), '[]'), count(*) into i_l1, n_x from u;
  n_tr := n_tr + n_x;
  with u as (update public.conta_crm_traspaso_linea set a_persona = p_a where account_id = p_cuenta and a_persona = p_de returning traspaso_id, orden)
  select coalesce(jsonb_agg(jsonb_build_object('t', traspaso_id, 'o', orden)), '[]'), count(*) into i_l2, n_x from u;
  n_tr := n_tr + n_x;

  v_rec := jsonb_build_object('areas', n_areas, 'jefe', n_jefe, 'clientes', n_cli, 'tareas', n_tar, 'suplencias', n_sup, 'traspasos', n_tr);
  -- La otra, de baja (nunca se borra): deja de salir en el equipo y en el organigrama. Con lo movido, para «Separar».
  update public.conta_crm_persona
     set baja_at = now(), baja_por = auth.uid(), baja_a = v_a.user_id, departamento_id = null, suplente_id = null,
         baja_traspaso = jsonb_build_object('fundida_en', p_a, 'recuento', v_rec, 'ids', jsonb_build_object(
           'antes', v_antes, 'bitrix_movido', v_bx, 'areas_de', a_de_filas, 'areas_anadidas', i_areas, 'deps', i_deps, 'sup', i_sup,
           'cli', i_cli, 'tar', i_tar, 'tr_persona', i_tr1, 'tr_a', i_tr2, 'l_de', i_l1, 'l_a', i_l2)),
         cambiado_at = now(), cambiado_por = auth.uid()
   where id = p_de;
  return v_rec || jsonb_build_object('fundida_en', p_a);
end $$;
comment on function public._conta_crm_persona_fundir(uuid, uuid, uuid) is
  'CRMORG5 · Funde la ficha p_de en p_a (datos que faltan, Bitrix24, áreas, jefaturas, clientes distintos, tareas apartadas, suplencias, traspasos) y deja p_de de baja con baja_traspaso.fundida_en y los ids movidos (para conta_crm_persona_separar). Nunca toca user_id ni usuarios. Ayuda interna: solo service_role.';
revoke all on function public._conta_crm_persona_fundir(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_persona_fundir(uuid, uuid, uuid) to service_role;

-- ── 2 · Unir una ficha suelta con su persona ───────────────────────────────────────────────────────────
create or replace function public.conta_crm_persona_unir(p_cuenta uuid, p_de uuid, p_a text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_de public.conta_crm_persona; v_a uuid; v_r jsonb; v_nombre text; n int;
begin
  if not public._conta_crm_reparto_puede(p_cuenta) then
    raise exception 'Unir fichas es para quien cambia los ajustes del CRM y es administrador.' using errcode = '42501';
  end if;
  select * into v_de from public.conta_crm_persona where id = p_de and account_id = p_cuenta;
  if v_de.id is null then raise exception 'Esa ficha no es de este despacho.' using errcode = 'P0002'; end if;
  if v_de.user_id is not null then
    raise exception 'Esa ficha tiene usuario de Sumied: dos usuarios se unen con «Unir usuarios».' using errcode = '22023';
  end if;
  v_a := public._conta_crm_persona_de_clave(p_cuenta, p_a);
  v_r := public._conta_crm_persona_fundir(p_cuenta, p_de, v_a);
  select coalesce(pe.nombre, 'la persona elegida') into v_nombre from public.conta_crm_persona pe where pe.id = v_a;
  n := coalesce((v_r ->> 'clientes')::int, 0);
  return v_r || jsonb_build_object('persona_id', v_a, 'frase', 'Unidas en ' || v_nombre || '. Pasan '
    || coalesce((v_r ->> 'areas')::int, 0) || case when (v_r ->> 'areas')::int = 1 then ' área, ' else ' áreas, ' end
    || n || case when n = 1 then ' cliente y ' else ' clientes y ' end
    || coalesce((v_r ->> 'tareas')::int, 0) || case when (v_r ->> 'tareas')::int = 1 then ' tarea apartada' else ' tareas apartadas' end
    || case when coalesce((v_r ->> 'jefe')::int, 0) > 0 then '; y dirige su equipo.' else '.' end
    || ' Se puede separar después.');
end $$;
comment on function public.conta_crm_persona_unir(uuid, uuid, text) is
  'CRMORG5 · Une una ficha suelta (sin usuario de Sumied) con la persona que es (su clave): la funde y la deja de baja; se puede separar. Para quien cambia los ajustes del CRM y es administrador. Nunca toca usuarios ni accesos.';
revoke all on function public.conta_crm_persona_unir(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_persona_unir(uuid, uuid, text) to authenticated, service_role;

-- ── 3 · Separar: devuelve lo que pasó a la otra y reactiva la ficha ────────────────────────────────────
-- Cada cosa vuelve solo si sigue donde la dejó la fusión (lo que se haya movido después se queda). Un id a la vez.
create or replace function public.conta_crm_persona_separar(p_cuenta uuid, p_persona uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_de public.conta_crm_persona; v_a public.conta_crm_persona; v_ids jsonb; v_antes_a jsonb; v_antes_de jsonb;
  v_areas int := 0; v_jefe int := 0; v_cli int := 0; v_tar int := 0; v_sup int := 0; v_tr int := 0; v_n int; v_nombre text; v_x jsonb;
begin
  if not public._conta_crm_reparto_puede(p_cuenta) then
    raise exception 'Separar fichas es para quien cambia los ajustes del CRM y es administrador.' using errcode = '42501';
  end if;
  select * into v_de from public.conta_crm_persona where id = p_persona and account_id = p_cuenta for update;
  if v_de.id is null then raise exception 'Esa ficha no es de este despacho.' using errcode = 'P0002'; end if;
  if v_de.baja_at is null or (v_de.baja_traspaso -> 'fundida_en') is null or (v_de.baja_traspaso -> 'ids') is null then
    raise exception 'Esa ficha no se fundió: no hay nada que separar.' using errcode = '22023';
  end if;
  v_ids := v_de.baja_traspaso -> 'ids';
  v_antes_a := v_ids -> 'antes' -> 'a'; v_antes_de := v_ids -> 'antes' -> 'de';
  -- Solo se separa la unión de una ficha SUELTA. Si tiene usuario de Sumied, o está unida a otro usuario, su unión (Unir usuarios) no
  -- se deshace desde aquí; si tenía Bitrix24, la fundió «Es este usuario» y su ficha de Bitrix24 no debe volver.
  if v_de.user_id is not null or exists (select 1 from public.conta_crm_usuario_unido x
      where x.account_id = p_cuenta and (x.user_id = v_de.user_id or x.unido_a = v_de.user_id)) then
    raise exception 'Esta ficha tiene usuario de Sumied: se fundió al unir usuarios y eso no se deshace desde aquí.' using errcode = '22023';
  end if;
  if (v_antes_de ->> 'bitrix_id') is not null then
    raise exception 'Esta ficha tenía un usuario de Bitrix24: se fundió con «Es este usuario» y no se separa.' using errcode = '22023';
  end if;
  select * into v_a from public.conta_crm_persona where id = (v_de.baja_traspaso ->> 'fundida_en')::uuid and account_id = p_cuenta for update;
  if v_a.id is null or v_a.baja_at is not null then
    raise exception 'La persona en la que se fundió ya no está activa: no se puede separar.' using errcode = '22023';
  end if;

  -- El usuario de Bitrix24 vuelve a la ficha que lo tenía (el índice único obliga a quitarlo antes).
  if (v_ids ->> 'bitrix_movido')::boolean and v_a.bitrix_id is not distinct from (v_antes_de ->> 'bitrix_id') then
    update public.conta_crm_persona set bitrix_id = null where id = v_a.id;
    update public.conta_crm_persona set bitrix_id = v_antes_de ->> 'bitrix_id' where id = v_de.id;
  end if;
  -- Los datos que la fusión le dio a la que se quedó: vuelven a como estaban si siguen siendo los de la otra.
  update public.conta_crm_persona set
     nombre = case when v_antes_a ->> 'nombre' is null and nombre is not distinct from v_de.nombre then null else nombre end,
     correo = case when v_antes_a ->> 'correo' is null and correo is not distinct from v_de.correo then null else correo end,
     movil = case when v_antes_a ->> 'movil' is null and movil is not distinct from v_de.movil then null else movil end,
     cargo = case when v_antes_a ->> 'cargo' is null and cargo is not distinct from v_de.cargo then null else cargo end,
     foto_ruta = case when v_antes_a ->> 'foto_ruta' is null and foto_ruta is not distinct from v_de.foto_ruta then null else foto_ruta end,
     departamento_id = case when v_antes_a ->> 'departamento_id' is null and departamento_id is not distinct from (v_antes_de ->> 'departamento_id')::uuid then null else departamento_id end,
     suplente_id = case when v_antes_a ->> 'suplente_id' is not null and suplente_id is null then (v_antes_a ->> 'suplente_id')::uuid
                        when v_antes_a ->> 'suplente_id' is null and suplente_id is not distinct from (v_antes_de ->> 'suplente_id')::uuid then null
                        else suplente_id end,
     cambiado_at = now(), cambiado_por = auth.uid()
   where id = v_a.id;
  -- Las áreas: salen las que se le añadieron, vuelven las de la otra.
  delete from public.conta_crm_persona_area where account_id = p_cuenta and persona_id = v_a.id
     and area in (select e #>> '{}' from jsonb_array_elements(v_ids -> 'areas_anadidas') e);
  get diagnostics v_areas = row_count;
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
  select p_cuenta, v_de.id, x.area, x.papel, x.capacidad, now(), auth.uid()
    from jsonb_to_recordset(v_ids -> 'areas_de') as x(area text, papel text, capacidad int)
  on conflict (persona_id, area) do nothing;
  -- Lo que apuntaba a la otra, id a id.
  update public.conta_crm_departamento set responsable_id = v_de.id, cambiado_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and responsable_id = v_a.id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v_ids -> 'deps') e);
  get diagnostics v_jefe = row_count;
  update public.conta_crm_persona set suplente_id = v_de.id
   where account_id = p_cuenta and suplente_id = v_a.id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v_ids -> 'sup') e);
  get diagnostics v_sup = row_count;
  with u as (update public.conta_crm_cliente_responsable set persona_id = v_de.id
               where account_id = p_cuenta and persona_id = v_a.id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v_ids -> 'cli') e)
               returning party_id)
  select count(distinct party_id) into v_cli from u;
  update public.conta_crm_tarea set para_persona_id = v_de.id
   where account_id = p_cuenta and para_persona_id = v_a.id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v_ids -> 'tar') e);
  get diagnostics v_tar = row_count;
  update public.conta_crm_traspaso set persona_id = v_de.id
   where account_id = p_cuenta and persona_id = v_a.id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v_ids -> 'tr_persona') e);
  get diagnostics v_n = row_count; v_tr := v_tr + v_n;
  update public.conta_crm_traspaso set a_persona_id = v_de.id
   where account_id = p_cuenta and a_persona_id = v_a.id and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v_ids -> 'tr_a') e);
  get diagnostics v_n = row_count; v_tr := v_tr + v_n;
  for v_x in select * from jsonb_array_elements(v_ids -> 'l_de') loop
    update public.conta_crm_traspaso_linea set de_persona = v_de.id
     where account_id = p_cuenta and traspaso_id = (v_x ->> 't')::uuid and orden = (v_x ->> 'o')::int and de_persona = v_a.id;
    get diagnostics v_n = row_count; v_tr := v_tr + v_n;
  end loop;
  for v_x in select * from jsonb_array_elements(v_ids -> 'l_a') loop
    update public.conta_crm_traspaso_linea set a_persona = v_de.id
     where account_id = p_cuenta and traspaso_id = (v_x ->> 't')::uuid and orden = (v_x ->> 'o')::int and a_persona = v_a.id;
    get diagnostics v_n = row_count; v_tr := v_tr + v_n;
  end loop;
  -- La ficha, otra vez en el equipo.
  update public.conta_crm_persona
     set baja_at = null, baja_por = null, baja_a = null, baja_traspaso = null,
         departamento_id = (v_antes_de ->> 'departamento_id')::uuid, suplente_id = (v_antes_de ->> 'suplente_id')::uuid,
         cambiado_at = now(), cambiado_por = auth.uid()
   where id = v_de.id;
  v_nombre := coalesce(v_de.nombre, 'La ficha');
  return jsonb_build_object('persona_id', v_de.id, 'de', v_a.id, 'areas', v_areas, 'jefe', v_jefe, 'clientes', v_cli, 'tareas', v_tar,
    'suplencias', v_sup, 'traspasos', v_tr,
    'frase', 'Separadas: ' || v_nombre || ' vuelve al equipo con sus ' || v_cli || case when v_cli = 1 then ' cliente, ' else ' clientes, ' end
      || v_tar || case when v_tar = 1 then ' tarea apartada y ' else ' tareas apartadas y ' end
      || v_areas || case when v_areas = 1 then ' área.' else ' áreas.' end);
end $$;
comment on function public.conta_crm_persona_separar(uuid, uuid) is
  'CRMORG5 B · Deshace una fusión de fichas: devuelve a la ficha de baja (fundida_en) lo que pasó a la otra, id a id (solo lo que sigue donde la dejó la fusión), y la reactiva. Para quien cambia los ajustes del CRM y es administrador. Nunca toca usuarios ni accesos.';
revoke all on function public.conta_crm_persona_separar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_persona_separar(uuid, uuid) to authenticated, service_role;

-- ── 4 · Cambia en caliente: deshacer una baja que fue una fusión ────────────────────────────────────────
select public._respaldar_funcion('public.conta_crm_persona_deshacer_baja(uuid,uuid)', '20261219T2232_crmorg5b_separar');
create or replace function public.conta_crm_persona_deshacer_baja(p_cuenta uuid, p_persona uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.conta_crm_persona;
  t jsonb;
  v_vuelven int := 0; v_n int; v_total int := 0;
  q jsonb;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El equipo lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  select * into v from public.conta_crm_persona where id = p_persona and account_id = p_cuenta for update;
  if v.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  if v.baja_at is null then raise exception 'No está de baja.' using errcode = '22023'; end if;
  -- CRMORG5 B · Una ficha fundida no se «desbaja»: se separa (devuelve todo lo que pasó a la otra).
  if (v.baja_traspaso -> 'fundida_en') is not null then
    raise exception 'Esta ficha se fundió: usa Separar.' using errcode = '22023';
  end if;
  t := coalesce(v.baja_traspaso, '{}');

  if v.baja_a is not null and v.user_id is not null then
    v_total := jsonb_array_length(coalesce(t -> 'tareas', '[]')) + jsonb_array_length(coalesce(t -> 'fichas', '[]'))
             + jsonb_array_length(coalesce(t -> 'conversaciones', '[]')) + jsonb_array_length(coalesce(t -> 'colas', '[]'))
             + jsonb_array_length(coalesce(t -> 'encarga', '[]'));
    update public.conta_crm_tarea x set responsable_id = v.user_id
     where x.account_id = p_cuenta and x.responsable_id = v.baja_a and x.hecha_at is null and x.archivado_at is null
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'tareas', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    update public.conta_crm_registro x set responsable_id = v.user_id
     where x.account_id = p_cuenta and x.responsable_id = v.baja_a and x.externo_crm is null
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'fichas', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    update public.conta_crm_canal_conversacion x set responsable = v.user_id, asignado_motivo = 'baja_deshecha', asignado_at = now()
     where x.account_id = p_cuenta and x.responsable = v.baja_a and x.estado <> 'cerrada'
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'conversaciones', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    for q in select * from jsonb_array_elements(coalesce(t -> 'colas', '[]')) loop
      if not exists (select 1 from public.conta_crm_canal_cola c where c.id = (q ->> 'cola')::uuid and c.account_id = p_cuenta) then continue; end if;
      if (q ->> 'anadida')::boolean then
        delete from public.conta_crm_canal_cola_persona where cola_id = (q ->> 'cola')::uuid and user_id = v.baja_a;
      end if;
      insert into public.conta_crm_canal_cola_persona (cola_id, user_id, account_id, puede)
      values ((q ->> 'cola')::uuid, v.user_id, p_cuenta, q ->> 'puede') on conflict do nothing;
      get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
    end loop;
    update public.conta_crm_canal_cola x set encargado = v.user_id
     where x.account_id = p_cuenta and x.encargado = v.baja_a
       and x.id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(t -> 'encarga', '[]')) e);
    get diagnostics v_n = row_count; v_vuelven := v_vuelven + v_n;
  end if;

  update public.conta_crm_persona
     set baja_at = null, baja_por = null, baja_a = null, baja_traspaso = null, cambiado_at = now(), cambiado_por = auth.uid()
   where id = v.id;
  return jsonb_build_object('id', v.id, 'vuelven', v_vuelven, 'se_quedan', greatest(v_total - v_vuelven, 0));
end $$;

-- ── 5 · Cambia en caliente: deshacer un montaje con fichas fundidas después ─────────────────────────────────
select public._respaldar_funcion('public.conta_crm_montar_deshacer(uuid,uuid)', '20261219T2232_crmorg5b_separar');
create or replace function public.conta_crm_montar_deshacer(p_cuenta uuid, p_montaje uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.conta_crm_montaje; v_x jsonb; v_y jsonb; v_ult uuid; v_fund int;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El organigrama lo monta el administrador del CRM.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('conta_crm_montar:' || p_cuenta::text));
  select * into v from public.conta_crm_montaje m where m.id = p_montaje and m.account_id = p_cuenta for update;
  if v.id is null then raise exception 'Ese montaje no es de este despacho.' using errcode = 'P0002'; end if;
  if v.deshecho_at is not null then raise exception 'Ese montaje ya está deshecho.' using errcode = '22023'; end if;
  select m.id into v_ult from public.conta_crm_montaje m where m.account_id = p_cuenta and m.deshecho_at is null order by m.hecho_at desc limit 1;
  if v_ult is distinct from v.id then raise exception 'Solo se deshace el último montaje.' using errcode = '22023'; end if;
  if v.hecho_at < now() - interval '7 days' then raise exception 'Ese montaje tiene más de 7 días: cámbialo a mano en Ajustes avanzados.' using errcode = '22023'; end if;

  -- Las áreas de cada persona, como estaban.
  for v_x in select * from jsonb_array_elements(v.antes -> 'persona_area') loop
    -- CRMORG5 B · Una ficha fundida después del montaje no se toca: se separa con «Separar».
    continue when exists (select 1 from public.conta_crm_persona pf where pf.id = (v_x ->> 'persona_id')::uuid and pf.account_id = p_cuenta and pf.baja_traspaso ? 'fundida_en');
    delete from public.conta_crm_persona_area where account_id = p_cuenta and persona_id = (v_x ->> 'persona_id')::uuid;
    for v_y in select * from jsonb_array_elements(v_x -> 'filas') loop
      insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
      values (p_cuenta, (v_y ->> 'persona_id')::uuid, v_y ->> 'area', v_y ->> 'papel', (v_y ->> 'capacidad')::int, now(), auth.uid());
    end loop;
  end loop;
  -- Las personas que creó: sin áreas.
  delete from public.conta_crm_persona_area pa where pa.account_id = p_cuenta
     and pa.persona_id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'personas_creadas') e);
  -- El departamento de cada persona.
  for v_x in select * from jsonb_array_elements(v.antes -> 'personas') loop
    continue when exists (select 1 from public.conta_crm_persona pf where pf.id = (v_x ->> 'id')::uuid and pf.account_id = p_cuenta and pf.baja_traspaso ? 'fundida_en');
    update public.conta_crm_persona set departamento_id = (v_x ->> 'departamento_id')::uuid, cambiado_at = now(), cambiado_por = auth.uid()
     where id = (v_x ->> 'id')::uuid and account_id = p_cuenta;
  end loop;
  -- La correspondencia de Bitrix24.
  for v_x in select * from jsonb_array_elements(v.antes -> 'bitrix') loop
    if v_x ->> 'departamento_id' is null then
      delete from public.conta_crm_departamento_bitrix where account_id = p_cuenta and bitrix_id = v_x ->> 'bitrix_id';
    else
      update public.conta_crm_departamento_bitrix set departamento_id = (v_x ->> 'departamento_id')::uuid, cambiado_at = now(), cambiado_por = auth.uid()
       where account_id = p_cuenta and bitrix_id = v_x ->> 'bitrix_id';
    end if;
  end loop;
  -- El área y el jefe de cada equipo.
  for v_x in select * from jsonb_array_elements(v.antes -> 'departamentos') loop
    update public.conta_crm_departamento set area = v_x ->> 'area', responsable_id = (v_x ->> 'responsable_id')::uuid,
           cambiado_at = now(), cambiado_por = auth.uid()
     where id = (v_x ->> 'id')::uuid and account_id = p_cuenta;
  end loop;
  -- Los equipos que creó: fuera (borrado_at), sin nadie dentro.
  update public.conta_crm_persona set departamento_id = null, cambiado_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta
     and departamento_id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'departamentos_creados') e);
  delete from public.conta_crm_departamento_bitrix where account_id = p_cuenta
     and departamento_id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'departamentos_creados') e);
  update public.conta_crm_departamento set borrado_at = now(), borrado_por = auth.uid()
   where account_id = p_cuenta and borrado_at is null
     and id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'departamentos_creados') e);
  -- Las fichas que creó, si nada las usa: fuera, para que Equipo quede exactamente como estaba.
  delete from public.conta_crm_persona pe
   where pe.account_id = p_cuenta
     and pe.id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'personas_creadas') e)
     and not (pe.baja_traspaso ? 'fundida_en')
     and not exists (select 1 from public.conta_crm_persona_area pa where pa.persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_departamento d where d.responsable_id = pe.id and d.borrado_at is null)
     and not exists (select 1 from public.conta_crm_persona s where s.suplente_id = pe.id)
     and not exists (select 1 from public.conta_crm_cliente_responsable r where r.persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_tarea t where t.para_persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_traspaso t where t.persona_id = pe.id or t.a_persona_id = pe.id)
     and not exists (select 1 from public.conta_crm_traspaso_linea l where l.de_persona = pe.id or l.a_persona = pe.id);

  -- Las fichas que se fundieron después del montaje se dejan como están, y se dice.
  select count(*) into v_fund from public.conta_crm_persona pe where pe.account_id = p_cuenta and pe.baja_traspaso ? 'fundida_en'
     and (pe.id in (select (e #>> '{}')::uuid from jsonb_array_elements(v.antes -> 'personas_creadas') e)
       or pe.id in (select (x ->> 'persona_id')::uuid from jsonb_array_elements(v.antes -> 'persona_area') x));
  update public.conta_crm_montaje set deshecho_at = now(), deshecho_por = auth.uid() where id = v.id;
  return jsonb_build_object('id', v.id, 'fundidas', v_fund, 'frase', 'Deshecho: el organigrama vuelve a como estaba antes de montarlo.'
    || case when v_fund = 1 then ' Una ficha fundida se queda como está: usa «Separar» si hace falta.'
            when v_fund > 1 then ' ' || v_fund || ' fichas fundidas se quedan como están: usa «Separar» si hace falta.' else '' end);
end $$;

-- Los permisos, como estaban (create or replace los conserva; se repiten por si acaso).
revoke all on function public.conta_crm_persona_deshacer_baja(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_persona_deshacer_baja(uuid, uuid) to authenticated;
revoke all on function public.conta_crm_montar_deshacer(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_montar_deshacer(uuid, uuid) to authenticated, service_role;

-- ── 6 · Cambia en caliente: los datos del asistente llevan los clientes distintos de cada persona ──────────────
select public._respaldar_funcion('public.conta_crm_montar_datos(uuid)', '20261219T2232_crmorg5b_separar');
create or replace function public.conta_crm_montar_datos(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'El organigrama lo monta el administrador del CRM.' using errcode = '42501';
  end if;

  with gente as (
    select x.* from public.conta_crm_personas(p_cuenta) x where x.grupo = 'equipo'
  ), resp as (
    select r.party_id, r.area, r.persona_id, r.user_id, r.bitrix_usuario
      from public.conta_crm_cliente_responsable r
     where r.account_id = p_cuenta and r.estado in ('vigente', 'propuesta') and r.descartada_por is null
  ), lleva_t as (
    select g.clave, count(distinct r.party_id) as n
      from gente g join resp r
        on (g.persona_id is not null and r.persona_id = g.persona_id)
        or (r.persona_id is null and g.user_id is not null and r.user_id = g.user_id)
        or (r.persona_id is null and r.user_id is null and g.bitrix_id is not null and r.bitrix_usuario = g.bitrix_id)
     group by g.clave
  ), lleva as (
    select g.clave, r.area, count(distinct r.party_id) as n
      from gente g join resp r
        on (g.persona_id is not null and r.persona_id = g.persona_id)
        or (r.persona_id is null and g.user_id is not null and r.user_id = g.user_id)
        or (r.persona_id is null and r.user_id is null and g.bitrix_id is not null and r.bitrix_usuario = g.bitrix_id)
     group by g.clave, r.area
  )
  select jsonb_build_object(
    'con_bitrix', exists (select 1 from public.conta_crm_bitrix_departamento b where b.account_id = p_cuenta),
    'despacho', (select a.name from public.accounts a where a.id = p_cuenta),
    'clientes_por_area', coalesce((select jsonb_object_agg(x.area, x.n) from (
        select r.area, count(distinct r.party_id) as n from resp r group by r.area) x), '{}'::jsonb),
    'clientes_total', (select count(distinct r.party_id) from resp r),
    'equipos', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'nombre', d.nombre, 'area', d.area,
        'responsable_id', d.responsable_id) order by d.orden, d.nombre)
      from public.conta_crm_departamento d where d.account_id = p_cuenta and d.borrado_at is null), '[]'::jsonb),
    'bitrix', coalesce((select jsonb_agg(jsonb_build_object(
        'bitrix_id', b.bitrix_id, 'nombre', b.nombre, 'jefe', b.jefe,
        'corresponde_a', m.departamento_id,
        'gente', (select count(*) from public.conta_crm_bitrix_usuario u
                   where u.account_id = p_cuenta and b.bitrix_id = any (u.departamentos) and u.activo is not false
                     and coalesce(u.tipo, 'employee') = 'employee')) order by b.orden, b.nombre)
      from public.conta_crm_bitrix_departamento b
      left join public.conta_crm_departamento_bitrix m on m.account_id = p_cuenta and m.bitrix_id = b.bitrix_id
     where b.account_id = p_cuenta), '[]'::jsonb),
    'personas', coalesce((select jsonb_agg(jsonb_build_object(
        'clave', g.clave, 'persona_id', g.persona_id, 'user_id', g.user_id, 'bitrix_id', g.bitrix_id,
        'nombre', g.nombre, 'cargo', g.cargo, 'foto_ruta', g.foto_ruta, 'con_acceso', g.con_acceso,
        'ultima_conexion', g.ultima_conexion,
        'bitrix_departamentos', coalesce((select to_jsonb(u.departamentos) from public.conta_crm_bitrix_usuario u
                                           where u.account_id = p_cuenta and u.bitrix_id = g.bitrix_id), '[]'::jsonb),
        'areas', coalesce((select jsonb_agg(jsonb_build_object('area', pa.area, 'papel', pa.papel, 'capacidad', pa.capacidad) order by pa.area)
                             from public.conta_crm_persona_area pa
                            where pa.account_id = p_cuenta and pa.persona_id = g.persona_id), '[]'::jsonb),
        'jefe_de', coalesce((select jsonb_agg(distinct d.area) from public.conta_crm_departamento d
                              where d.account_id = p_cuenta and d.borrado_at is null and d.area is not null
                                and g.persona_id is not null and d.responsable_id = g.persona_id), '[]'::jsonb),
        'llevaba', coalesce((select jsonb_object_agg(l.area, l.n) from lleva l where l.clave = g.clave), '{}'::jsonb),
        'clientes', coalesce((select t.n from lleva_t t where t.clave = g.clave), 0))
        order by g.nombre)
      from gente g), '[]'::jsonb),
    'ultimo', (select jsonb_build_object('id', m.id, 'hecho_at', m.hecho_at, 'resumen', m.resumen, 'deshecho_at', m.deshecho_at)
                 from public.conta_crm_montaje m where m.account_id = p_cuenta order by m.hecho_at desc limit 1)
  ) into v;
  return v;
end $$;
revoke all on function public.conta_crm_montar_datos(uuid) from public, anon;
grant execute on function public.conta_crm_montar_datos(uuid) to authenticated, service_role;
