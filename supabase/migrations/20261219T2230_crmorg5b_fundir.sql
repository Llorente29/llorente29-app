-- supabase/migrations/20261219T2230_crmorg5b_fundir.sql
--
-- CRMORG5 · PR B · Repetidos: fundir dos fichas del equipo en una (docs/conta/crm/organigrama_diseno.md §17, PR 5).
-- SOLO AÑADE: dos funciones nuevas, cada una con su revoke y su grant explícitos.
--   1 · _conta_crm_persona_fundir (solo service_role): lo de una ficha (p_de) pasa a otra (p_a): los datos que le faltan,
--       su usuario de Bitrix24, sus áreas, las jefaturas de equipo, los clientes, las tareas apartadas, los suplentes y los
--       traspasos. p_de queda DE BAJA con baja_traspaso = {fundida_en, recuento}: nunca se borra una fila, y deja de
--       salir en el equipo y en el organigrama. NUNCA toca user_id, usuarios de auth, user_profiles, roles ni conta_acceso*.
--   2 · conta_crm_persona_unir (authenticated; dentro, quien cambia los ajustes del CRM y es administrador): unir una
--       ficha suelta (sin usuario de Sumied) con la persona que es, p. ej. la que dejó «Es este usuario» antes de este PR.
-- La 2231 hace que casar y unir_usuarios la llamen (en caliente, con respaldo). Nada en el camino del pedido; nada de
-- cobros, recibos ni party. Toda consulta ancla por account_id (regla 9).
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T2230_crmorg5b_fundir.down.sql

set local lock_timeout = '20s';

-- ── 1 · Fundir (ayuda interna) ───────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_crm_persona_fundir(p_cuenta uuid, p_de uuid, p_a uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_de public.conta_crm_persona; v_a public.conta_crm_persona;
  n_areas int := 0; n_jefe int := 0; n_cli int := 0; n_tar int := 0; n_sup int := 0; n_tr int := 0; n_x int; v_rec jsonb;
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

  -- El usuario de Bitrix24, si la que se queda no tiene (el índice único obliga a quitarlo antes).
  if v_a.bitrix_id is null and v_de.bitrix_id is not null then
    update public.conta_crm_persona set bitrix_id = null where id = p_de;
    update public.conta_crm_persona set bitrix_id = v_de.bitrix_id where id = p_a;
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
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
  select p_cuenta, p_a, pa.area, pa.papel, pa.capacidad, now(), auth.uid()
    from public.conta_crm_persona_area pa where pa.account_id = p_cuenta and pa.persona_id = p_de
  on conflict (persona_id, area) do nothing;
  get diagnostics n_areas = row_count;
  delete from public.conta_crm_persona_area where account_id = p_cuenta and persona_id = p_de;
  -- Lo que apuntaba a la otra.
  update public.conta_crm_departamento set responsable_id = p_a, cambiado_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and responsable_id = p_de;
  get diagnostics n_jefe = row_count;
  update public.conta_crm_persona set suplente_id = p_a where account_id = p_cuenta and suplente_id = p_de and id <> p_a;
  get diagnostics n_sup = row_count;
  update public.conta_crm_cliente_responsable set persona_id = p_a where account_id = p_cuenta and persona_id = p_de;
  get diagnostics n_cli = row_count;
  update public.conta_crm_tarea set para_persona_id = p_a where account_id = p_cuenta and para_persona_id = p_de;
  get diagnostics n_tar = row_count;
  update public.conta_crm_traspaso set persona_id = p_a where account_id = p_cuenta and persona_id = p_de;
  get diagnostics n_x = row_count; n_tr := n_tr + n_x;
  update public.conta_crm_traspaso set a_persona_id = p_a where account_id = p_cuenta and a_persona_id = p_de;
  get diagnostics n_x = row_count; n_tr := n_tr + n_x;
  update public.conta_crm_traspaso_linea set de_persona = p_a where account_id = p_cuenta and de_persona = p_de;
  get diagnostics n_x = row_count; n_tr := n_tr + n_x;
  update public.conta_crm_traspaso_linea set a_persona = p_a where account_id = p_cuenta and a_persona = p_de;
  get diagnostics n_x = row_count; n_tr := n_tr + n_x;

  v_rec := jsonb_build_object('areas', n_areas, 'jefe', n_jefe, 'clientes', n_cli, 'tareas', n_tar, 'suplencias', n_sup, 'traspasos', n_tr);
  -- La otra, de baja (nunca se borra): deja de salir en el equipo y en el organigrama.
  update public.conta_crm_persona
     set baja_at = now(), baja_por = auth.uid(), baja_a = v_a.user_id, departamento_id = null, suplente_id = null,
         baja_traspaso = jsonb_build_object('fundida_en', p_a, 'recuento', v_rec), cambiado_at = now(), cambiado_por = auth.uid()
   where id = p_de;
  return v_rec || jsonb_build_object('fundida_en', p_a);
end $$;
comment on function public._conta_crm_persona_fundir(uuid, uuid, uuid) is
  'CRMORG5 · Funde la ficha p_de en p_a (datos que faltan, Bitrix24, áreas, jefaturas, clientes, tareas apartadas, suplencias, traspasos) y deja p_de de baja con baja_traspaso.fundida_en. Nunca toca user_id ni usuarios. Ayuda interna: la llaman casar, unir_usuarios y persona_unir tras su comprobación.';
revoke all on function public._conta_crm_persona_fundir(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_persona_fundir(uuid, uuid, uuid) to service_role;

-- ── 2 · Unir una ficha suelta con su persona ─────────────────────────────────────────────────────────────────────
-- p_de: una ficha SIN usuario de Sumied. p_a: la clave de la persona que es (p:…, u:… o b:…, como en conta_crm_personas).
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
  return v_r || jsonb_build_object('frase', 'Unidas en ' || v_nombre || '. Pasan '
    || coalesce((v_r ->> 'areas')::int, 0) || case when (v_r ->> 'areas')::int = 1 then ' área, ' else ' áreas, ' end
    || n || case when n = 1 then ' cliente y ' else ' clientes y ' end
    || coalesce((v_r ->> 'tareas')::int, 0) || case when (v_r ->> 'tareas')::int = 1 then ' tarea apartada' else ' tareas apartadas' end
    || case when coalesce((v_r ->> 'jefe')::int, 0) > 0 then '; y dirige su equipo.' else '.' end);
end $$;
comment on function public.conta_crm_persona_unir(uuid, uuid, text) is
  'CRMORG5 · Une una ficha suelta (sin usuario de Sumied) con la persona que es (su clave): la funde y la deja de baja. Para quien cambia los ajustes del CRM y es administrador. Nunca toca usuarios ni accesos.';
revoke all on function public.conta_crm_persona_unir(uuid, uuid, text) from public, anon;
grant execute on function public.conta_crm_persona_unir(uuid, uuid, text) to authenticated, service_role;
