-- supabase/migrations/20261224T0600_hj9bzu_car3_nombre_titular.sql
--
-- CAR3 · El nombre del titular y del suplente en Carteras. conta_crm_persona.nombre va vacío en quien viene de la copia
-- (el nombre lo pone la copia), así que CAR1/CAR2 lo leían de la lista que no lo tiene (regla 30) y saldría «Sin nombre».
-- NUEVA: _conta_crm_cartera_persona_nombre (el mismo orden que conta_crm_personas: copia, ficha, usuario).
-- CAMBIAN EN CALIENTE (misma firma, solo de dónde sale el nombre; respaldadas antes).
--
-- cambia: public._conta_crm_cartera_titular_hacer · prueba: supabase/staging/sql/20261224_car3_carga_prueba.sql
-- cambia: public.conta_crm_carteras · prueba: supabase/staging/sql/20261224_car3_carga_prueba.sql
-- cambia: public.conta_crm_cartera_clientes · prueba: supabase/staging/sql/20261224_car3_carga_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261224T0600_hj9bzu_car3_nombre_titular.down.sql

set local lock_timeout = '20s';

create or replace function public._conta_crm_cartera_persona_nombre(p_cuenta uuid, p_persona uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
           (select nullif(btrim(b.nombre), '') from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.bitrix_id = pe.bitrix_id),
           nullif(btrim(pe.nombre), ''),
           case when pe.user_id is not null then public._conta_crm_persona_nombre(p_cuenta, pe.user_id) end,
           (select nullif(btrim(b.nombre), '') from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta and b.user_id = pe.user_id
             order by b.bitrix_id limit 1))
    from public.conta_crm_persona pe where pe.id = p_persona and pe.account_id = p_cuenta
$$;
revoke all on function public._conta_crm_cartera_persona_nombre(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_cartera_persona_nombre(uuid, uuid) to service_role;

select public._respaldar_funcion('public._conta_crm_cartera_titular_hacer(uuid,uuid,uuid,boolean,uuid)', '20261224T0600_hj9bzu_car3_nombre_titular');
create or replace function public._conta_crm_cartera_titular_hacer(p_cuenta uuid, p_cartera uuid, p_persona uuid, p_excepciones boolean, p_cambio uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.conta_crm_cartera; p public.conta_crm_persona; v_cambio uuid := p_cambio; v_parties uuid[]; v_j jsonb;
  v_antes text; v_nombre text; v_frase text; v_n integer; v_exc integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_crm_cartera:' || p_cuenta::text, 0));
  select * into c from public.conta_crm_cartera where id = p_cartera and account_id = p_cuenta and borrado_at is null for update;
  if c.id is null then raise exception 'Esa cartera no es de este despacho.' using errcode = 'P0002'; end if;
  if p_persona is not null then
    select * into p from public.conta_crm_persona where id = p_persona and account_id = p_cuenta;
    if p.id is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
    if p.baja_at is not null then raise exception 'Esa persona está de baja.' using errcode = '22023'; end if;
  end if;
  if v_cambio is null then v_cambio := public._conta_crm_cartera_cambio_nuevo(p_cuenta, 'titular', c.id); end if;
  update public.conta_crm_cartera_cambio set antes = jsonb_set(antes, '{cartera}', coalesce(antes -> 'cartera', to_jsonb(c))) where id = v_cambio;
  v_antes := public._conta_crm_cartera_persona_nombre(p_cuenta, c.titular_id);
  v_nombre := public._conta_crm_cartera_persona_nombre(p_cuenta, p_persona);
  update public.conta_crm_cartera set titular_id = p_persona, cambiado_at = now(), cambiado_por = auth.uid() where id = c.id;
  select coalesce(array_agg(m.party_id order by m.party_id), '{}') into v_parties from public.conta_crm_cartera_cliente m where m.cartera_id = c.id;
  v_j := public._conta_crm_cartera_aplicar(p_cuenta, c.id, v_parties, coalesce(p_excepciones, false), v_cambio);
  perform public._conta_crm_cartera_sellar(v_cambio, v_j);
  v_n := cardinality(v_parties);
  v_exc := (v_j ->> 'excepciones')::integer;
  if p_persona is null then
    v_frase := c.nombre || ' se queda sin titular. ' || public._conta_crm_cartera_n(v_n, 'cliente sigue', 'clientes siguen') || ' con quien estaban.';
  elsif v_n = 0 then
    v_frase := c.nombre || ' pasa a ' || coalesce(v_nombre, 'la persona elegida') || '. Todavía no tiene clientes.';
  else
    v_frase := public._conta_crm_cartera_n(v_n - v_exc, 'cliente', 'clientes') || ' de ' || c.nombre || case when v_n - v_exc = 1 then ' pasa' else ' pasan' end
      || coalesce(' de ' || v_antes, '') || ' a ' || coalesce(v_nombre, 'la persona elegida') || '.';
    if v_exc > 0 then
      v_frase := v_frase || ' ' || public._conta_crm_cartera_n(v_exc, 'tiene otra persona puesta a mano y no cambia', 'tienen otra persona puesta a mano y no cambian') || '.';
    end if;
    if (v_j ->> 'en_parte')::integer > 0 then
      v_frase := v_frase || ' ' || public._conta_crm_cartera_n((v_j ->> 'en_parte')::integer, 'tiene', 'tienen') || ' además un área puesta a mano que no cambia.';
    end if;
    if (v_j ->> 'a_la_espera')::integer > 0 then
      v_frase := v_frase || ' Quedan a la espera: ' || coalesce(v_nombre, 'esa persona') || ' no tiene usuario en Sumied.';
    end if;
  end if;
  return v_j || jsonb_build_object('id', c.id, 'cambio', v_cambio, 'clientes', v_n, 'frase', v_frase);
end $$;

select public._respaldar_funcion('public.conta_crm_carteras(uuid)', '20261224T0600_hj9bzu_car3_nombre_titular');
create or replace function public.conta_crm_carteras(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es la tuya.' using errcode = '42501';
  end if;
  with activos as (
    select s.party_id, coalesce(s.cobro_al_mes, 0) as cobro, public._conta_crm_cartera_sociedad(pa.tax_id) as sociedad
      from public.conta_crm_cliente_estado s join public.party pa on pa.id = s.party_id and pa.account_id = p_cuenta
     where s.account_id = p_cuenta and s.estado = 'activo'),
  carteras as (
    select c.*, public._conta_crm_cartera_persona_nombre(p_cuenta, pe.id) as t_nombre, pe.user_id as t_user, su.id as s_id,
           public._conta_crm_cartera_persona_nombre(p_cuenta, su.id) as s_nombre,
           public._conta_crm_cartera_areas(c.id) as areas
      from public.conta_crm_cartera c
      left join public.conta_crm_persona pe on pe.id = c.titular_id and pe.account_id = p_cuenta
      left join public.conta_crm_persona su on su.id = pe.suplente_id and su.account_id = p_cuenta
     where c.account_id = p_cuenta and c.borrado_at is null),
  cuenta_cartera as (
    select c.id,
           count(m.party_id) filter (where a.party_id is not null) as clientes,
           count(m.party_id) filter (where a.party_id is null) as no_activos,
           count(m.party_id) filter (where a.sociedad) as sociedades,
           coalesce(sum(a.cobro), 0) as cobro_mes,
           count(m.party_id) filter (where exists (select 1 from public.conta_crm_cliente_responsable x
             where x.account_id = p_cuenta and x.party_id = m.party_id and x.area = any (c.areas) and x.estado = 'propuesta' and x.cartera_id = c.id)) as a_la_espera,
           count(m.party_id) filter (where c.titular_id is not null and exists (select 1 from public.conta_crm_cliente_responsable x
             where x.account_id = p_cuenta and x.party_id = m.party_id and x.area = any (c.areas) and x.origen = 'sumied' and x.cartera_id is null
               and (x.estado = 'vigente' or (x.estado = 'propuesta' and x.aceptada_at is not null))
               and not (coalesce(x.persona_id = c.titular_id, false) or coalesce(x.user_id = c.t_user, false)))) as excepciones
      from carteras c
      left join public.conta_crm_cartera_cliente m on m.cartera_id = c.id
      left join activos a on a.party_id = m.party_id
     group by c.id)
  select jsonb_build_object(
    'activos', (select count(*) from activos),
    'carteras', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'area', c.area, 'orden', c.orden, 'lleva_general', c.lleva_general,
        'titular', case when c.titular_id is null then null else jsonb_build_object('persona_id', c.titular_id, 'nombre', c.t_nombre,
                     'user_id', c.t_user, 'con_usuario', public._conta_crm_usuario_activo(p_cuenta, c.t_user)) end,
        'suplente', case when c.s_id is null then null else jsonb_build_object('persona_id', c.s_id, 'nombre', c.s_nombre) end,
        'clientes', n.clientes, 'no_activos', n.no_activos, 'sociedades', n.sociedades, 'cobro_mes', n.cobro_mes,
        'a_la_espera', n.a_la_espera, 'excepciones', n.excepciones) order by c.area, c.orden, c.nombre)
      from carteras c join cuenta_cartera n on n.id = c.id), '[]'::jsonb),
    'sin_cartera', coalesce((select jsonb_agg(jsonb_build_object('area', ar.area, 'clientes',
        (select count(*) from activos a where not exists (select 1 from public.conta_crm_cartera_cliente m
            where m.account_id = p_cuenta and m.party_id = a.party_id and m.area = ar.area))) order by ar.area)
      from (select distinct c.area from carteras c) ar), '[]'::jsonb),
    'ajuste', coalesce((select jsonb_build_object('area_general', j.area_general,
          'sociedades_a', (select c.id from carteras c where c.id = j.sociedades_a), 'resto_a', j.resto_a)
        from public.conta_crm_cartera_ajuste j where j.account_id = p_cuenta),
      jsonb_build_object('area_general', 'contable', 'sociedades_a', null, 'resto_a', 'menos_clientes')),
    'deshacer', (select jsonb_build_object('cambio', k.id, 'que', k.que, 'cartera_id', k.cartera_id, 'hecho_at', k.hecho_at)
        from public.conta_crm_cartera_cambio k where k.account_id = p_cuenta and k.deshecho_at is null order by k.orden desc limit 1),
    'puede_cambiar', coalesce(public._conta_crm_admin_de(p_cuenta), false))
  into r;
  return r;
end $$;

select public._respaldar_funcion('public.conta_crm_cartera_clientes(uuid,uuid,text)', '20261224T0600_hj9bzu_car3_nombre_titular');
create or replace function public.conta_crm_cartera_clientes(p_cuenta uuid, p_cartera uuid, p_area text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.conta_crm_cartera; a public.conta_crm_cartera_ajuste; v_menos record; r jsonb;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es la tuya.' using errcode = '42501';
  end if;
  if p_cartera is not null then
    select * into c from public.conta_crm_cartera where id = p_cartera and account_id = p_cuenta and borrado_at is null;
    if c.id is null then raise exception 'Esa cartera no es de este despacho.' using errcode = 'P0002'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('party_id', pa.id, 'nombre', pa.name, 'nif', pa.tax_id, 'estado', s.estado,
              'cobro_mes', s.cobro_al_mes, 'sociedad', public._conta_crm_cartera_sociedad(pa.tax_id),
              'a_la_espera', exists (select 1 from public.conta_crm_cliente_responsable x where x.account_id = p_cuenta and x.party_id = pa.id
                                        and x.estado = 'propuesta' and x.cartera_id = c.id),
              'otra_persona', c.titular_id is not null and exists (select 1 from public.conta_crm_cliente_responsable x
                  left join public.conta_crm_persona pe on pe.id = c.titular_id
                 where x.account_id = p_cuenta and x.party_id = pa.id and x.area = any (public._conta_crm_cartera_areas(c.id))
                   and x.origen = 'sumied' and x.cartera_id is null and (x.estado = 'vigente' or (x.estado = 'propuesta' and x.aceptada_at is not null))
                   and not (coalesce(x.persona_id = c.titular_id, false) or coalesce(x.user_id = pe.user_id, false)))
            ) order by pa.name, pa.id), '[]'::jsonb)
      into r
      from public.conta_crm_cartera_cliente m
      join public.party pa on pa.id = m.party_id and pa.account_id = p_cuenta
      left join public.conta_crm_cliente_estado s on s.party_id = pa.id and s.account_id = p_cuenta
     where m.account_id = p_cuenta and m.cartera_id = c.id;
    return r;
  end if;
  if p_area is null then raise exception 'Elige el área.' using errcode = '22023'; end if;
  select * into a from public.conta_crm_cartera_ajuste where account_id = p_cuenta;
  -- La cartera del área con menos cobro o menos clientes activos, según el ajuste.
  select k.id, k.nombre into v_menos
    from public.conta_crm_cartera k
    left join public.conta_crm_cartera_cliente m on m.cartera_id = k.id
    left join public.conta_crm_cliente_estado s on s.party_id = m.party_id and s.account_id = p_cuenta and s.estado = 'activo'
   where k.account_id = p_cuenta and k.area = p_area and k.borrado_at is null
   group by k.id, k.nombre, k.orden
   order by case when coalesce(a.resto_a, 'menos_clientes') = 'menos_cobro' then coalesce(sum(s.cobro_al_mes), 0) else count(s.party_id) end, k.orden, k.nombre
   limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('party_id', pa.id, 'nombre', pa.name, 'nif', pa.tax_id, 'estado', s.estado,
            'cobro_mes', s.cobro_al_mes, 'sociedad', public._conta_crm_cartera_sociedad(pa.tax_id),
            'sugerida', coalesce(ya.id, soc.id, case when coalesce(a.resto_a, 'menos_clientes') <> 'nadie' then v_menos.id end),
            'porque', case
              when ya.id is not null then 'Ya lo lleva ' || coalesce(ya.titular, 'su titular') || ', de ' || ya.nombre || '.'
              when soc.id is not null then 'Es una sociedad: van a ' || soc.nombre || '.'
              when coalesce(a.resto_a, 'menos_clientes') = 'nadie' or v_menos.id is null then null
              when a.resto_a = 'menos_cobro' then v_menos.nombre || ' es la cartera con menos cobro.'
              else v_menos.nombre || ' es la cartera con menos clientes.' end
          ) order by pa.name, pa.id), '[]'::jsonb)
    into r
    from public.conta_crm_cliente_estado s
    join public.party pa on pa.id = s.party_id and pa.account_id = p_cuenta
    left join lateral (
      select k.id, k.nombre, public._conta_crm_cartera_persona_nombre(p_cuenta, pe.id) as titular from public.conta_crm_cliente_responsable x
        join public.conta_crm_cartera k on k.account_id = p_cuenta and k.area = p_area and k.borrado_at is null
        join public.conta_crm_persona pe on pe.id = k.titular_id and pe.user_id = x.user_id
       where x.account_id = p_cuenta and x.party_id = pa.id and x.area = p_area and x.estado = 'vigente'
       order by k.orden, k.nombre limit 1) ya on true
    left join public.conta_crm_cartera soc on soc.id = a.sociedades_a and soc.account_id = p_cuenta and soc.area = p_area
      and soc.borrado_at is null and public._conta_crm_cartera_sociedad(pa.tax_id)
   where s.account_id = p_cuenta and s.estado = 'activo'
     and not exists (select 1 from public.conta_crm_cartera_cliente m where m.account_id = p_cuenta and m.party_id = pa.id and m.area = p_area);
  return r;
end $$;
