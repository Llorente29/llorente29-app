-- HOY2 · Lo que lleva cada persona, para que «Hoy» le enseñe lo suyo (Julio, 26/12). Rama claude/project-thread-2p2w2a.
--
--   Una persona puede llevar varias cosas (Laboral y Contable, por ejemplo) y una es la principal. Las áreas ya se guardan en
--   conta_crm_persona_area (el Organigrama) y siguen siendo la única verdad: aquí no se copian. Solo faltaban lo que no es un
--   área (dirección, atención y cobros) y cuál es la principal.
--
--   Columnas nuevas en conta_crm_persona, nulas: hoy_extra y hoy_principal.
--   conta_crm_hoy_papeles: lee lo de cada persona. Sin nada puesto: el área de su departamento, y dirección para quien administra.
--   conta_crm_hoy_papeles_guardar: lo cambia el administrador del CRM. Devuelve lo de antes, para «Deshacer».
--
-- Solo añade. Nada en el camino del pedido. No cambia ningún permiso, pero ojo: el área Renta ya deja ver las declaraciones de la
-- renta (REN3), igual que cuando se pone en el Organigrama; el panel lo dice al marcarla. Lo que sale del departamento no escribe nada.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1430_2p2w2a_hoy2_responsabilidades.down.sql

alter table public.conta_crm_persona
  add column if not exists hoy_extra text[] check (hoy_extra is null or hoy_extra <@ array['direccion', 'atencion', 'cobros']::text[]),
  add column if not exists hoy_principal text check (hoy_principal is null or hoy_principal in
    ('direccion', 'atencion', 'cobros', 'general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'));
comment on column public.conta_crm_persona.hoy_extra is
  'HOY2 · Lo que lleva y no es un área: direccion, atencion, cobros. Nulo = nadie lo ha puesto. Sus áreas, en conta_crm_persona_area.';
comment on column public.conta_crm_persona.hoy_principal is
  'HOY2 · De todo lo que lleva, lo principal: lo primero que ve en Hoy.';

create or replace function public.conta_crm_hoy_papeles(p_cuenta uuid)
returns table (clave text, persona_id uuid, user_id uuid, papeles text[], principal text, puesto boolean)
language sql stable security definer set search_path = public as $$
  with r as (
    select x.clave, x.persona_id, x.user_id, pe.hoy_extra, pe.hoy_principal,
           array(select pa.area from public.conta_crm_persona_area pa
                  where pa.account_id = p_cuenta and pa.persona_id = x.persona_id
                  order by array_position(array['general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'], pa.area)) as areas,
           (select d.area from public.conta_crm_departamento d
             where d.account_id = p_cuenta and d.id = pd.departamento_id and d.borrado_at is null) as del_departamento,
           coalesce(case when x.user_id is null then false when x.user_id = auth.uid() then public._conta_crm_admin_de(p_cuenta)
             else (select rol.ajustes from public._conta_crm_roles_de(p_cuenta) rol
                    where rol.clave = public._conta_crm_rol_de(p_cuenta, x.user_id)) end, false) as administra
      from public.conta_crm_personas(p_cuenta) x
      left join public.conta_crm_persona pe on pe.id = x.persona_id and pe.account_id = p_cuenta
      left join public.conta_crm_persona_departamentos(p_cuenta) pd on pd.clave = x.clave
     where x.grupo = 'equipo' and p_cuenta = any (public.current_user_account_ids()::uuid[])
  ), t as (
    select r.*, (r.hoy_extra is not null or cardinality(r.areas) > 0) as ya,
           case when r.hoy_extra is not null then r.hoy_extra when r.administra then array['direccion'] else '{}'::text[] end
           || case when r.hoy_extra is null and cardinality(r.areas) = 0 and r.del_departamento is not null
                   then array[r.del_departamento] else r.areas end as todos
      from r
  )
  select t.clave, t.persona_id, t.user_id, t.todos,
         case when t.hoy_principal = any (t.todos) then t.hoy_principal else t.todos[1] end, t.ya
    from t
$$;
comment on function public.conta_crm_hoy_papeles(uuid) is
  'HOY2 · Lo que lleva cada persona del equipo (áreas, dirección, atención, cobros) y lo principal. puesto = false: sale de su departamento o de que administra.';
revoke all on function public.conta_crm_hoy_papeles(uuid) from public, anon;
grant execute on function public.conta_crm_hoy_papeles(uuid) to authenticated, service_role;

-- p_datos: {papeles: [..] | null, principal: texto | null, areas: {contable: {papel, capacidad}}}. papeles null = como si nadie hubiera
-- puesto nada. areas solo hace falta para devolver a un área quitada el papel y la capacidad que tenía («Deshacer»).
create or replace function public.conta_crm_hoy_papeles_guardar(p_cuenta uuid, p_clave text, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_antes public.conta_crm_persona; v_areas_antes jsonb; v_papeles text[]; v_principal text; v_extra text[]; v_areas text[];
  c_areas constant text[] := array['general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil'];
  c_extra constant text[] := array['direccion', 'atencion', 'cobros'];
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo el administrador cambia lo que lleva cada persona.' using errcode = '42501';
  end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' or not p_datos ? 'papeles' then
    raise exception 'Faltan los datos.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_datos -> 'papeles') = 'array' then
    select coalesce(array_agg(distinct x), '{}') into v_papeles from jsonb_array_elements_text(p_datos -> 'papeles') x;
    if not v_papeles <@ (c_areas || c_extra) then raise exception 'Hay una responsabilidad que no existe.' using errcode = '22023'; end if;
  elsif jsonb_typeof(p_datos -> 'papeles') <> 'null' then
    raise exception 'Las responsabilidades van en una lista.' using errcode = '22023';
  end if;
  v_principal := nullif(p_datos ->> 'principal', '');
  if v_papeles is not null and v_principal is not null and not v_principal = any (v_papeles) then
    raise exception 'La principal tiene que ser una de las que lleva.' using errcode = '22023';
  end if;

  v_id := public._conta_crm_persona_de_clave(p_cuenta, p_clave);
  select * into v_antes from public.conta_crm_persona where id = v_id and account_id = p_cuenta for update;
  if v_antes.baja_at is not null then raise exception 'Esa persona está de baja.' using errcode = 'P0002'; end if;
  select coalesce(jsonb_object_agg(pa.area, jsonb_build_object('papel', pa.papel, 'capacidad', pa.capacidad)), '{}') into v_areas_antes
    from public.conta_crm_persona_area pa where pa.account_id = p_cuenta and pa.persona_id = v_id;

  v_areas := array(select a from unnest(c_areas) a where a = any (coalesce(v_papeles, '{}')));
  v_extra := case when v_papeles is not null then array(select e from unnest(c_extra) e where e = any (v_papeles)) end;

  delete from public.conta_crm_persona_area pa
   where pa.account_id = p_cuenta and pa.persona_id = v_id and not pa.area = any (v_areas);
  -- Quien ya está en el área se queda con su papel y su capacidad.
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad, cambiado_at, cambiado_por)
  select p_cuenta, v_id, a, coalesce(p_datos #>> array['areas', a, 'papel'], 'miembro'), (p_datos #>> array['areas', a, 'capacidad'])::int, now(), auth.uid()
    from unnest(v_areas) a
  on conflict (persona_id, area) do nothing;
  update public.conta_crm_persona set hoy_extra = v_extra, hoy_principal = v_principal, cambiado_at = now(), cambiado_por = auth.uid()
   where id = v_id and account_id = p_cuenta;

  return jsonb_build_object('persona', v_id, 'antes', jsonb_build_object(
    'papeles', case when v_antes.hoy_extra is null and v_areas_antes = '{}'::jsonb then null
                    else to_jsonb(coalesce(v_antes.hoy_extra, '{}') || array(select jsonb_object_keys(v_areas_antes))) end,
    'principal', v_antes.hoy_principal, 'areas', v_areas_antes));
end $$;
comment on function public.conta_crm_hoy_papeles_guardar(uuid, text, jsonb) is
  'HOY2 · Pone lo que lleva una persona y lo principal (solo el administrador del CRM). Devuelve lo de antes para deshacer.';
revoke all on function public.conta_crm_hoy_papeles_guardar(uuid, text, jsonb) from public, anon;
grant execute on function public.conta_crm_hoy_papeles_guardar(uuid, text, jsonb) to authenticated, service_role;
