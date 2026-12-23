-- supabase/migrations/20261224T0301_f69uny_car1_carteras_enlace.sql
--
-- CAR1 · Carteras: las funciones y su enlace con lo que ya hay (la 0300 pone las tablas delante).
--   1–5 · NUEVAS: las internas y las conta_crm_cartera_* (leer: cualquiera de la cuenta; cambiar: _conta_crm_admin_de).
--   6   · NUEVAS: al tener usuario una persona, lo que tenía a la espera pasa a su nombre, sin avisos (disparador en
--         conta_crm_persona); y no se da de baja a quien es titular de una cartera (otro disparador).
--   7   · CAMBIAN EN CALIENTE (misma firma, regla 2; respaldadas antes): conta_crm_cliente_responsable_proponer (no choca
--         con lo que está a la espera), _conta_crm_persona_fundir y conta_crm_persona_separar (llevan también las carteras) y
--         _conta_crm_bch_t_cliente_responsable (con «sin avisos» no reparte la cola).
-- Ninguna función que exista gana parámetros. Nada del camino del pedido ni de conta_acceso*. Regla 9: todo por account_id.
--
-- cambia: public.conta_crm_persona · prueba: supabase/staging/sql/20261224_car1_carteras_prueba.sql
-- cambia: public.conta_crm_cliente_responsable_proponer · prueba: supabase/staging/sql/20261224_car1_carteras_prueba.sql
-- cambia: public._conta_crm_persona_fundir · prueba: supabase/staging/sql/20261224_car1_carteras_prueba.sql
-- cambia: public.conta_crm_persona_separar · prueba: supabase/staging/sql/20261224_car1_carteras_prueba.sql
-- cambia: public._conta_crm_bch_t_cliente_responsable · prueba: supabase/staging/sql/20261224_car1_carteras_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261224T0301_f69uny_car1_carteras_enlace.down.sql

set local lock_timeout = '20s';

-- ── 1 · Internas: áreas que toca, foto de una fila, y apuntar lo de antes ──────────────────────────────────────
-- Las áreas de una cartera: la suya y, si es la que lleva el general del despacho y la cartera lo lleva, también «general».
create or replace function public._conta_crm_cartera_areas(p_cartera uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select case when c.lleva_general and c.area = coalesce(a.area_general, 'contable') then array[c.area, 'general'] else array[c.area] end
    from public.conta_crm_cartera c left join public.conta_crm_cartera_ajuste a on a.account_id = c.account_id
   where c.id = p_cartera
$$;

-- Cómo está un cliente en un área: la vigente (y de qué cartera es) y la propuesta pendiente.
create or replace function public._conta_crm_cartera_foto(p_cuenta uuid, p_party uuid, p_area text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'party', p_party, 'area', p_area,
    'vig', (select r.id from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'vigente'),
    'vig_cartera', (select r.cartera_id from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'vigente'),
    'vig_adoptada', (select r.cartera_adoptada from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'vigente'),
    'prop', (select r.id from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = p_party and r.area = p_area and r.estado = 'propuesta'))
$$;

-- Guarda en el cambio cómo estaban esos clientes en esas áreas, si aún no está guardado (lo primero es lo que vale).
create or replace function public._conta_crm_cartera_antes(p_cambio uuid, p_cuenta uuid, p_parties uuid[], p_areas text[]) returns void
language sql security definer set search_path = public as $$
  update public.conta_crm_cartera_cambio c
     set antes = jsonb_set(c.antes, '{filas}',
           coalesce((select jsonb_object_agg(x.p::text || '|' || a.a, public._conta_crm_cartera_foto(p_cuenta, x.p, a.a))
                       from unnest(p_parties) x(p) cross join unnest(p_areas) a(a)), '{}'::jsonb)
           || coalesce(c.antes -> 'filas', '{}'::jsonb))
   where c.id = p_cambio and c.account_id = p_cuenta
$$;

-- Y en qué cartera estaba cada cliente en el área.
create or replace function public._conta_crm_cartera_antes_miembros(p_cambio uuid, p_cuenta uuid, p_parties uuid[], p_area text) returns void
language sql security definer set search_path = public as $$
  update public.conta_crm_cartera_cambio c
     set antes = jsonb_set(c.antes, '{miembros}',
           coalesce((select jsonb_object_agg(x.p::text || '|' || p_area, jsonb_build_object('party', x.p, 'area', p_area,
                              'cartera', m.cartera_id, 'desde', m.desde_at, 'por', m.puesto_por))
                       from unnest(p_parties) x(p)
                       left join public.conta_crm_cartera_cliente m on m.account_id = p_cuenta and m.party_id = x.p and m.area = p_area), '{}'::jsonb)
           || coalesce(c.antes -> 'miembros', '{}'::jsonb))
   where c.id = p_cambio and c.account_id = p_cuenta
$$;

-- Guarda cómo han quedado las filas que se guardaron en «antes», y el resumen.
create or replace function public._conta_crm_cartera_sellar(p_cambio uuid, p_resumen jsonb) returns void
language sql security definer set search_path = public as $$
  update public.conta_crm_cartera_cambio c
     set despues = jsonb_build_object('filas', coalesce((
           select jsonb_object_agg(f.key, public._conta_crm_cartera_foto(c.account_id, (f.value ->> 'party')::uuid, f.value ->> 'area'))
             from jsonb_each(coalesce(c.antes -> 'filas', '{}'::jsonb)) f), '{}'::jsonb)),
         resumen = c.resumen || p_resumen
   where c.id = p_cambio
$$;

create or replace function public._conta_crm_cartera_cambio_nuevo(p_cuenta uuid, p_que text, p_cartera uuid) returns uuid
language sql security definer set search_path = public as $$
  insert into public.conta_crm_cartera_cambio (account_id, que, cartera_id, hecho_por) values (p_cuenta, p_que, p_cartera, auth.uid()) returning id
$$;

create or replace function public._conta_crm_cartera_n(p_n bigint, p_uno text, p_varios text) returns text
language sql immutable set search_path = public as $$
  select p_n || ' ' || case when p_n = 1 then p_uno else p_varios end
$$;

-- ── 2 · Qué hace una cartera con sus clientes ──────────────────────────────────────────────────────────────────
-- Por cada cliente y área: respeta la excepción (puesta a mano a OTRA persona); con titular con usuario, lo pone; sin
-- usuario, lo deja «aceptado a la espera» y la vigente de antes sigue mandando; sin titular, quita lo que tenía a la espera.
create or replace function public._conta_crm_cartera_aplicar(p_cuenta uuid, p_cartera uuid, p_parties uuid[], p_excepciones boolean, p_cambio uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.conta_crm_cartera; v_areas text[]; v_area text; v_party uuid; v_user uuid; v_j jsonb; v_prop uuid;
  v_exc uuid[] := '{}'; v_puestos uuid[] := '{}'; v_espera uuid[] := '{}';
begin
  select * into c from public.conta_crm_cartera where id = p_cartera and account_id = p_cuenta and borrado_at is null;
  if c.id is null then raise exception 'Esa cartera no es de este despacho.' using errcode = 'P0002'; end if;
  if coalesce(cardinality(p_parties), 0) = 0 then return jsonb_build_object('excepciones', 0, 'puestos', 0, 'a_la_espera', 0); end if;
  v_areas := public._conta_crm_cartera_areas(p_cartera);
  select pe.user_id into v_user from public.conta_crm_persona pe where pe.id = c.titular_id and pe.account_id = p_cuenta;
  if not public._conta_crm_usuario_activo(p_cuenta, v_user) then v_user := null; end if;
  perform public._conta_crm_cartera_antes(p_cambio, p_cuenta, p_parties, v_areas);

  foreach v_party in array p_parties loop
    foreach v_area in array v_areas loop
      perform pg_advisory_xact_lock(hashtextextended(p_cuenta::text || v_party::text || v_area, 0));
      if c.titular_id is null then
        update public.conta_crm_cliente_responsable set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
         where account_id = p_cuenta and party_id = v_party and area = v_area and estado = 'propuesta' and cartera_id = p_cartera;
        continue;
      end if;
      if not p_excepciones and exists (select 1 from public.conta_crm_cliente_responsable r
            where r.account_id = p_cuenta and r.party_id = v_party and r.area = v_area and r.origen = 'sumied' and r.cartera_id is null
              and (r.estado = 'vigente' or (r.estado = 'propuesta' and r.aceptada_at is not null))
              and not (coalesce(r.persona_id = c.titular_id, false) or coalesce(r.user_id = v_user, false))) then
        -- Lo que esta cartera dejó a la espera para el titular de antes ya no vale: si no, al tener usuario pisaría lo puesto a mano.
        update public.conta_crm_cliente_responsable set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
         where account_id = p_cuenta and party_id = v_party and area = v_area and estado = 'propuesta' and cartera_id = p_cartera
           and persona_id is distinct from c.titular_id;
        v_exc := v_exc || v_party;
        continue;
      end if;
      if v_user is not null then
        v_j := public._conta_crm_responsable_poner(p_cuenta, v_party, v_area, v_user, 'sumied', null);
        update public.conta_crm_cliente_responsable
           set cartera_adoptada = case when (v_j ->> 'igual')::boolean and cartera_id is null then true else cartera_adoptada end, cartera_id = p_cartera
         where account_id = p_cuenta and party_id = v_party and area = v_area and estado = 'vigente';
        if (v_j ->> 'igual')::boolean then
          update public.conta_crm_cliente_responsable set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
           where account_id = p_cuenta and party_id = v_party and area = v_area and estado = 'propuesta';
        end if;
        v_puestos := v_puestos || v_party;
      else
        select r.id into v_prop from public.conta_crm_cliente_responsable r
         where r.account_id = p_cuenta and r.party_id = v_party and r.area = v_area and r.estado = 'propuesta'
           and r.persona_id = c.titular_id and r.user_id is null and r.aceptada_at is not null;
        if v_prop is not null then
          update public.conta_crm_cliente_responsable set cartera_id = p_cartera where id = v_prop;
        else
          update public.conta_crm_cliente_responsable set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
           where account_id = p_cuenta and party_id = v_party and area = v_area and estado = 'propuesta';
          insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen, aceptada_at, aceptada_por, cartera_id, cambiado_por)
          values (p_cuenta, v_party, v_area, null, c.titular_id, 'propuesta', 'sumied', now(), auth.uid(), p_cartera, auth.uid());
        end if;
        v_espera := v_espera || v_party;
      end if;
    end loop;
  end loop;
  return jsonb_build_object(
    'excepciones', (select count(distinct x) from unnest(v_exc) x where not (x = any (v_puestos || v_espera))),
    'en_parte', (select count(distinct x) from unnest(v_exc) x where x = any (v_puestos || v_espera)),
    'puestos', (select count(distinct x) from unnest(v_puestos) x),
    'a_la_espera', (select count(distinct x) from unnest(v_espera) x));
end $$;

-- Al salir de una cartera: lo que ella tenía a la espera se descarta. Las vigentes se quedan (nadie sin responsable).
create or replace function public._conta_crm_cartera_soltar(p_cuenta uuid, p_cartera uuid, p_parties uuid[], p_cambio uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(cardinality(p_parties), 0) = 0 then return; end if;
  perform public._conta_crm_cartera_antes(p_cambio, p_cuenta, p_parties, public._conta_crm_cartera_areas(p_cartera));
  update public.conta_crm_cliente_responsable set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and party_id = any (p_parties) and estado = 'propuesta' and cartera_id = p_cartera;
end $$;

-- Al dejar de llevar el general: quita SOLO lo que puso la cartera en «general» y vuelve a lo de antes.
create or replace function public._conta_crm_cartera_quitar_general(p_cuenta uuid, p_cartera uuid, p_parties uuid[], p_cambio uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_prev uuid;
begin
  if coalesce(cardinality(p_parties), 0) = 0 then return; end if;
  perform public._conta_crm_cartera_antes(p_cambio, p_cuenta, p_parties, array['general']);
  update public.conta_crm_cliente_responsable set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and party_id = any (p_parties) and area = 'general' and estado = 'propuesta' and cartera_id = p_cartera;
  for r in
    select x.id, x.party_id, x.cartera_adoptada
      from public.conta_crm_cliente_responsable x
     where x.account_id = p_cuenta and x.party_id = any (p_parties) and x.area = 'general' and x.estado = 'vigente' and x.cartera_id = p_cartera
  loop
    if r.cartera_adoptada then
      -- Ya estaba cuando la cartera la hizo suya: vuelve a ser como era.
      update public.conta_crm_cliente_responsable set cartera_id = null, cartera_adoptada = null where id = r.id;
    else
      select y.id into v_prev from public.conta_crm_cliente_responsable y
       where y.account_id = p_cuenta and y.party_id = r.party_id and y.area = 'general' and y.estado = 'anterior'
         and (y.cartera_id is distinct from p_cartera or y.cartera_adoptada) and public._conta_crm_usuario_activo(p_cuenta, y.user_id)
       order by y.hasta_at desc nulls last limit 1;
      update public.conta_crm_cliente_responsable set estado = 'anterior', hasta_at = now(), cambiado_por = auth.uid() where id = r.id;
      if v_prev is not null then
        update public.conta_crm_cliente_responsable
           set estado = 'vigente', hasta_at = null, cambiado_por = auth.uid(), cartera_id = case when cartera_adoptada then null else cartera_id end, cartera_adoptada = null
         where id = v_prev;
      end if;
    end if;
  end loop;
end $$;

-- ── 3 · Las de cambio, internas (las llaman las públicas y, en CAR3, la carga) ─────────────────────────────────
-- Con p_cambio, apuntan en ese cambio en vez de abrir otro (la carga deja un solo «carga» por cartera).
create or replace function public._conta_crm_cartera_guardar_hacer(p_cuenta uuid, p_cartera uuid, p_datos jsonb, p_cambio uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.conta_crm_cartera; v public.conta_crm_cartera; v_cambio uuid := p_cambio; v_nombre text; v_area text;
  v_parties uuid[]; v_j jsonb; v_frase text; v_antes_areas text[];
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Faltan los datos.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_crm_cartera:' || p_cuenta::text, 0));
  if p_cartera is not null then
    select * into c from public.conta_crm_cartera where id = p_cartera and account_id = p_cuenta and borrado_at is null for update;
    if c.id is null then raise exception 'Esa cartera no es de este despacho.' using errcode = 'P0002'; end if;
    if p_datos ? 'area' and p_datos ->> 'area' <> c.area then
      raise exception 'Una cartera no cambia de área: crea otra.' using errcode = '22023';
    end if;
  end if;
  v_nombre := btrim(coalesce(p_datos ->> 'nombre', c.nombre, ''));
  if length(v_nombre) not between 1 and 40 then raise exception 'El nombre de la cartera va de 1 a 40 letras.' using errcode = '22023'; end if;
  v_area := coalesce(c.area, p_datos ->> 'area');
  if v_area is null or v_area not in ('contable', 'fiscal', 'laboral', 'renta', 'mercantil') then
    raise exception 'Elige el área de la cartera.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_crm_cartera x where x.account_id = p_cuenta and x.area = v_area and x.borrado_at is null
               and lower(x.nombre) = lower(v_nombre) and x.id is distinct from p_cartera) then
    raise exception 'Ya hay una cartera «%» en esa área.', v_nombre using errcode = '23505';
  end if;

  if p_cartera is null then
    insert into public.conta_crm_cartera (account_id, nombre, area, orden, lleva_general, creado_por, cambiado_por)
    values (p_cuenta, v_nombre, v_area,
            coalesce((p_datos ->> 'orden')::integer, (select coalesce(max(x.orden), 0) + 1 from public.conta_crm_cartera x where x.account_id = p_cuenta and x.area = v_area)),
            coalesce((p_datos ->> 'lleva_general')::boolean, true), auth.uid(), auth.uid())
    returning * into v;
    if v_cambio is null then v_cambio := public._conta_crm_cartera_cambio_nuevo(p_cuenta, 'crear', v.id); end if;
    update public.conta_crm_cartera_cambio set cartera_id = v.id,
           antes = jsonb_set(antes, '{cartera}', coalesce(antes -> 'cartera', jsonb_build_object('id', v.id, 'nueva', true)))
     where id = v_cambio;
    perform public._conta_crm_cartera_sellar(v_cambio, '{}'::jsonb);
    return jsonb_build_object('id', v.id, 'cambio', v_cambio, 'frase', 'Cartera ' || v.nombre || ' creada.');
  end if;

  if v_cambio is null then v_cambio := public._conta_crm_cartera_cambio_nuevo(p_cuenta, 'editar', c.id); end if;
  update public.conta_crm_cartera_cambio set antes = jsonb_set(antes, '{cartera}', coalesce(antes -> 'cartera', to_jsonb(c))) where id = v_cambio;
  select coalesce(array_agg(m.party_id order by m.party_id), '{}') into v_parties from public.conta_crm_cartera_cliente m where m.cartera_id = c.id;
  v_antes_areas := public._conta_crm_cartera_areas(c.id);
  -- Lo que puso en «general» se quita ANTES de apagar el ajuste, mientras la cartera aún lo lleva.
  if 'general' = any (v_antes_areas) and coalesce((p_datos ->> 'lleva_general')::boolean, c.lleva_general) is false then
    perform public._conta_crm_cartera_quitar_general(p_cuenta, c.id, v_parties, v_cambio);
  end if;
  update public.conta_crm_cartera
     set nombre = v_nombre, orden = coalesce((p_datos ->> 'orden')::integer, orden),
         lleva_general = coalesce((p_datos ->> 'lleva_general')::boolean, lleva_general), cambiado_at = now(), cambiado_por = auth.uid()
   where id = c.id;
  v_frase := 'Cartera ' || v_nombre || ' guardada.';
  if not ('general' = any (v_antes_areas)) and 'general' = any (public._conta_crm_cartera_areas(c.id)) and cardinality(v_parties) > 0 then
    v_j := public._conta_crm_cartera_aplicar(p_cuenta, c.id, v_parties, false, v_cambio);
    v_frase := v_frase || ' Ahora lleva también el general de ' || public._conta_crm_cartera_n(cardinality(v_parties), 'cliente', 'clientes') || '.';
  elsif 'general' = any (v_antes_areas) and not ('general' = any (public._conta_crm_cartera_areas(c.id))) and cardinality(v_parties) > 0 then
    v_frase := v_frase || ' Ya no lleva el general: ' || public._conta_crm_cartera_n(cardinality(v_parties), 'cliente vuelve', 'clientes vuelven') || ' a como estaban.';
  end if;
  perform public._conta_crm_cartera_sellar(v_cambio, coalesce(v_j, '{}'::jsonb));
  return jsonb_build_object('id', c.id, 'cambio', v_cambio, 'frase', v_frase);
end $$;

create or replace function public._conta_crm_cartera_titular_hacer(p_cuenta uuid, p_cartera uuid, p_persona uuid, p_excepciones boolean, p_cambio uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.conta_crm_cartera; p public.conta_crm_persona; v_cambio uuid := p_cambio; v_parties uuid[]; v_j jsonb;
  v_antes text; v_frase text; v_n integer; v_exc integer;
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
  select pe.nombre into v_antes from public.conta_crm_persona pe where pe.id = c.titular_id;
  update public.conta_crm_cartera set titular_id = p_persona, cambiado_at = now(), cambiado_por = auth.uid() where id = c.id;
  select coalesce(array_agg(m.party_id order by m.party_id), '{}') into v_parties from public.conta_crm_cartera_cliente m where m.cartera_id = c.id;
  v_j := public._conta_crm_cartera_aplicar(p_cuenta, c.id, v_parties, coalesce(p_excepciones, false), v_cambio);
  perform public._conta_crm_cartera_sellar(v_cambio, v_j);
  v_n := cardinality(v_parties);
  v_exc := (v_j ->> 'excepciones')::integer;
  if p_persona is null then
    v_frase := c.nombre || ' se queda sin titular. ' || public._conta_crm_cartera_n(v_n, 'cliente sigue', 'clientes siguen') || ' con quien estaban.';
  elsif v_n = 0 then
    v_frase := c.nombre || ' pasa a ' || coalesce(p.nombre, 'la persona elegida') || '. Todavía no tiene clientes.';
  else
    v_frase := public._conta_crm_cartera_n(v_n - v_exc, 'cliente', 'clientes') || ' de ' || c.nombre || case when v_n - v_exc = 1 then ' pasa' else ' pasan' end
      || coalesce(' de ' || v_antes, '') || ' a ' || coalesce(p.nombre, 'la persona elegida') || '.';
    if v_exc > 0 then
      v_frase := v_frase || ' ' || public._conta_crm_cartera_n(v_exc, 'tiene otra persona puesta a mano y no cambia', 'tienen otra persona puesta a mano y no cambian') || '.';
    end if;
    if (v_j ->> 'en_parte')::integer > 0 then
      v_frase := v_frase || ' ' || public._conta_crm_cartera_n((v_j ->> 'en_parte')::integer, 'tiene', 'tienen') || ' además un área puesta a mano que no cambia.';
    end if;
    if (v_j ->> 'a_la_espera')::integer > 0 then
      v_frase := v_frase || ' Quedan a la espera: ' || coalesce(p.nombre, 'esa persona') || ' no tiene usuario en Sumied.';
    end if;
  end if;
  return v_j || jsonb_build_object('id', c.id, 'cambio', v_cambio, 'clientes', v_n, 'frase', v_frase);
end $$;

create or replace function public._conta_crm_cartera_mover_hacer(p_cuenta uuid, p_parties uuid[], p_area text, p_cartera uuid, p_cambio uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.conta_crm_cartera; v_cambio uuid := p_cambio; v_todos uuid[]; v_mueven uuid[]; v_j jsonb; v_old record; v_n integer; v_frase text;
begin
  if p_area is null or p_area not in ('contable', 'fiscal', 'laboral', 'renta', 'mercantil') then
    raise exception 'Área desconocida.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_crm_cartera:' || p_cuenta::text, 0));
  select coalesce(array_agg(distinct x order by x), '{}') into v_todos from unnest(p_parties) x where x is not null;
  if cardinality(v_todos) = 0 then raise exception 'Elige al menos un cliente.' using errcode = '22023'; end if;
  if (select count(*) from public.party pa where pa.account_id = p_cuenta and pa.id = any (v_todos)) <> cardinality(v_todos) then
    raise exception 'Hay clientes que no son de este despacho.' using errcode = '42501';
  end if;
  if p_cartera is not null then
    select * into c from public.conta_crm_cartera where id = p_cartera and account_id = p_cuenta and borrado_at is null for update;
    if c.id is null then raise exception 'Esa cartera no es de este despacho.' using errcode = 'P0002'; end if;
    if c.area <> p_area then raise exception 'La cartera % es de otra área.', c.nombre using errcode = '22023'; end if;
  end if;
  -- Los que de verdad cambian.
  select coalesce(array_agg(x order by x), '{}') into v_mueven from unnest(v_todos) x
   where (select m.cartera_id from public.conta_crm_cartera_cliente m where m.account_id = p_cuenta and m.party_id = x and m.area = p_area)
         is distinct from p_cartera;
  v_n := cardinality(v_mueven);
  if v_n = 0 then
    return jsonb_build_object('clientes', 0, 'cambio', p_cambio,
      'frase', case when p_cartera is null then 'No estaban en ninguna cartera: no cambia nada.' else 'Ya estaban en ' || c.nombre || ': no cambia nada.' end);
  end if;
  if v_cambio is null then v_cambio := public._conta_crm_cartera_cambio_nuevo(p_cuenta, 'clientes', p_cartera); end if;
  perform public._conta_crm_cartera_antes_miembros(v_cambio, p_cuenta, v_mueven, p_area);
  for v_old in
    select m.cartera_id, array_agg(m.party_id order by m.party_id) as parties from public.conta_crm_cartera_cliente m
     where m.account_id = p_cuenta and m.area = p_area and m.party_id = any (v_mueven) group by m.cartera_id
  loop
    perform public._conta_crm_cartera_soltar(p_cuenta, v_old.cartera_id, v_old.parties, v_cambio);
  end loop;
  if p_cartera is null then
    delete from public.conta_crm_cartera_cliente where account_id = p_cuenta and area = p_area and party_id = any (v_mueven);
    v_frase := public._conta_crm_cartera_n(v_n, 'cliente sale de su cartera', 'clientes salen de su cartera') || '.';
    perform public._conta_crm_cartera_sellar(v_cambio, jsonb_build_object('clientes', v_n));
  else
    insert into public.conta_crm_cartera_cliente (account_id, party_id, area, cartera_id, puesto_por)
    select p_cuenta, x, p_area, p_cartera, auth.uid() from unnest(v_mueven) x
    on conflict (account_id, party_id, area) do update set cartera_id = excluded.cartera_id, desde_at = now(), puesto_por = excluded.puesto_por;
    v_j := public._conta_crm_cartera_aplicar(p_cuenta, p_cartera, v_mueven, false, v_cambio);
    perform public._conta_crm_cartera_sellar(v_cambio, v_j || jsonb_build_object('clientes', v_n));
    v_frase := public._conta_crm_cartera_n(v_n, 'cliente pasa', 'clientes pasan') || ' a ' || c.nombre || '.';
    if (v_j ->> 'excepciones')::integer > 0 then
      v_frase := v_frase || ' ' || public._conta_crm_cartera_n((v_j ->> 'excepciones')::integer, 'tiene otra persona puesta a mano y no cambia', 'tienen otra persona puesta a mano y no cambian') || '.';
    end if;
    if (v_j ->> 'a_la_espera')::integer > 0 then
      v_frase := v_frase || ' Quedan a la espera: su titular no tiene usuario en Sumied.';
    end if;
  end if;
  return coalesce(v_j, '{}'::jsonb) || jsonb_build_object('clientes', v_n, 'cambio', v_cambio, 'frase', v_frase);
end $$;

create or replace function public._conta_crm_cartera_borrar_hacer(p_cuenta uuid, p_cartera uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.conta_crm_cartera; v_cambio uuid; v_n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_crm_cartera:' || p_cuenta::text, 0));
  select * into c from public.conta_crm_cartera where id = p_cartera and account_id = p_cuenta and borrado_at is null for update;
  if c.id is null then raise exception 'Esa cartera no es de este despacho.' using errcode = 'P0002'; end if;
  select count(*) into v_n from public.conta_crm_cartera_cliente m where m.cartera_id = c.id;
  if v_n > 0 then
    raise exception '% tiene %. Muévelos antes.', c.nombre, public._conta_crm_cartera_n(v_n, 'cliente', 'clientes') using errcode = '22023';
  end if;
  v_cambio := public._conta_crm_cartera_cambio_nuevo(p_cuenta, 'borrar', c.id);
  update public.conta_crm_cartera_cambio set antes = jsonb_set(antes, '{cartera}', to_jsonb(c)) where id = v_cambio;
  update public.conta_crm_cartera set borrado_at = now(), cambiado_at = now(), cambiado_por = auth.uid() where id = c.id;
  return jsonb_build_object('id', c.id, 'cambio', v_cambio, 'frase', 'Cartera ' || c.nombre || ' quitada.');
end $$;

-- Vuelve cada fila a como estaba. Lo que alguien cambió después se deja y se cuenta.
create or replace function public._conta_crm_cartera_deshacer_hacer(p_cuenta uuid, p_cambio uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k public.conta_crm_cartera_cambio; v_ult uuid; f record; a jsonb; d jsonb; h jsonb; v_no uuid[] := '{}'; v_car jsonb; m record;
  v_esperan uuid[] := '{}'; v_antes_titular public.conta_crm_persona;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_crm_cartera:' || p_cuenta::text, 0));
  select * into k from public.conta_crm_cartera_cambio where id = p_cambio and account_id = p_cuenta for update;
  if k.id is null then raise exception 'Ese cambio no es de este despacho.' using errcode = 'P0002'; end if;
  if k.deshecho_at is not null then raise exception 'Ese cambio ya está deshecho.' using errcode = '22023'; end if;
  select x.id into v_ult from public.conta_crm_cartera_cambio x where x.account_id = p_cuenta and x.deshecho_at is null order by x.orden desc limit 1;
  if v_ult <> k.id then raise exception 'Solo se deshace el último cambio.' using errcode = '22023'; end if;

  -- No se devuelve una cartera a quien ya no está.
  if k.que = 'titular' and k.antes -> 'cartera' ->> 'titular_id' is not null then
    select * into v_antes_titular from public.conta_crm_persona where id = (k.antes -> 'cartera' ->> 'titular_id')::uuid and account_id = p_cuenta;
    if v_antes_titular.baja_at is not null then
      raise exception 'No se puede deshacer: % está de baja. Elige titular.', coalesce(v_antes_titular.nombre, 'la persona de antes') using errcode = '22023';
    end if;
  end if;

  -- 1 · Los responsables.
  for f in select * from jsonb_each(coalesce(k.antes -> 'filas', '{}'::jsonb)) loop
    a := f.value;
    d := coalesce(k.despues -> 'filas' -> f.key, a);
    h := public._conta_crm_cartera_foto(p_cuenta, (a ->> 'party')::uuid, a ->> 'area');
    if h = a then continue; end if;
    -- Como lo dejó el cambio, o con su «a la espera» ya convertida en vigente porque la persona tiene usuario.
    if not ((h ->> 'vig' is not distinct from d ->> 'vig' and h ->> 'prop' is not distinct from d ->> 'prop')
            or (d ->> 'prop' is not null and h ->> 'vig' = d ->> 'prop' and h ->> 'prop' is null)
            -- o la persona ya lo llevaba al tener usuario, y lo que esperaba quedó «sustituido»
            or (h ->> 'vig' is not distinct from d ->> 'vig' and h ->> 'prop' is null
                and exists (select 1 from public.conta_crm_cliente_responsable z where z.id = (d ->> 'prop')::uuid and z.descartada_por = 'sustituida'))) then
      v_no := v_no || (a ->> 'party')::uuid;
      continue;
    end if;
    -- Tampoco se vuelve a poner a quien ya no tiene usuario activo.
    if a ->> 'vig' is not null and h ->> 'vig' is distinct from a ->> 'vig' and not exists (select 1 from public.conta_crm_cliente_responsable z
          where z.id = (a ->> 'vig')::uuid and public._conta_crm_usuario_activo(p_cuenta, z.user_id)) then
      v_no := v_no || (a ->> 'party')::uuid;
      continue;
    end if;
    if h ->> 'prop' is not null and h ->> 'prop' is distinct from a ->> 'prop' then
      update public.conta_crm_cliente_responsable set estado = 'descartada', descartada_por = 'sustituida', hasta_at = now(), cambiado_por = auth.uid()
       where id = (h ->> 'prop')::uuid and account_id = p_cuenta;
    end if;
    if h ->> 'vig' is distinct from a ->> 'vig' then
      if h ->> 'vig' is not null then
        update public.conta_crm_cliente_responsable set estado = 'anterior', hasta_at = now(), cambiado_por = auth.uid()
         where id = (h ->> 'vig')::uuid and account_id = p_cuenta;
      end if;
      if a ->> 'vig' is not null then
        update public.conta_crm_cliente_responsable
           set estado = 'vigente', hasta_at = null, descartada_por = null, cartera_id = (a ->> 'vig_cartera')::uuid,
               cartera_adoptada = (a ->> 'vig_adoptada')::boolean, cambiado_por = auth.uid()
         where id = (a ->> 'vig')::uuid and account_id = p_cuenta;
      end if;
    elsif a ->> 'vig' is not null then
      update public.conta_crm_cliente_responsable set cartera_id = (a ->> 'vig_cartera')::uuid, cartera_adoptada = (a ->> 'vig_adoptada')::boolean where id = (a ->> 'vig')::uuid and account_id = p_cuenta;
    end if;
    if a ->> 'prop' is not null and h ->> 'prop' is distinct from a ->> 'prop' then
      update public.conta_crm_cliente_responsable set estado = 'propuesta', descartada_por = null, hasta_at = null, cambiado_por = auth.uid()
       where id = (a ->> 'prop')::uuid and account_id = p_cuenta;
      v_esperan := v_esperan || (a ->> 'prop')::uuid;
    end if;
  end loop;

  -- 2 · En qué cartera estaba cada uno.
  for m in select * from jsonb_each(coalesce(k.antes -> 'miembros', '{}'::jsonb)) loop
    a := m.value;
    if a ->> 'cartera' is null then
      delete from public.conta_crm_cartera_cliente where account_id = p_cuenta and party_id = (a ->> 'party')::uuid and area = a ->> 'area';
    elsif exists (select 1 from public.party pa where pa.id = (a ->> 'party')::uuid and pa.account_id = p_cuenta) then
      insert into public.conta_crm_cartera_cliente (account_id, party_id, area, cartera_id, desde_at, puesto_por)
      values (p_cuenta, (a ->> 'party')::uuid, a ->> 'area', (a ->> 'cartera')::uuid, (a ->> 'desde')::timestamptz, (a ->> 'por')::uuid)
      on conflict (account_id, party_id, area) do update set cartera_id = excluded.cartera_id, desde_at = excluded.desde_at, puesto_por = excluded.puesto_por;
    end if;
  end loop;

  -- 3 · La propia cartera.
  v_car := k.antes -> 'cartera';
  if v_car is not null then
    if coalesce((v_car ->> 'nueva')::boolean, false) then
      update public.conta_crm_cartera set borrado_at = now(), cambiado_at = now(), cambiado_por = auth.uid() where id = (v_car ->> 'id')::uuid and account_id = p_cuenta;
    elsif k.que = 'titular' then
      -- Solo lo que ese cambio tocó.
      update public.conta_crm_cartera set titular_id = (v_car ->> 'titular_id')::uuid, cambiado_at = now(), cambiado_por = auth.uid()
       where id = (v_car ->> 'id')::uuid and account_id = p_cuenta;
    else
      if exists (select 1 from public.conta_crm_cartera x where x.account_id = p_cuenta and x.area = v_car ->> 'area' and x.borrado_at is null
                   and lower(x.nombre) = lower(v_car ->> 'nombre') and x.id <> (v_car ->> 'id')::uuid) then
        raise exception 'No se puede deshacer: ya hay otra cartera «%».', v_car ->> 'nombre' using errcode = '23505';
      end if;
      update public.conta_crm_cartera
         set nombre = v_car ->> 'nombre', orden = (v_car ->> 'orden')::integer, lleva_general = (v_car ->> 'lleva_general')::boolean,
             borrado_at = (v_car ->> 'borrado_at')::timestamptz, cambiado_at = now(), cambiado_por = auth.uid()
       where id = (v_car ->> 'id')::uuid and account_id = p_cuenta;
    end if;
  end if;

  -- Si lo que vuelve a la espera es de quien ya tiene usuario, pasa a su nombre.
  perform public._conta_crm_persona_al_tener_usuario(z.persona_id)
    from (select distinct r.persona_id from public.conta_crm_cliente_responsable r
           where r.id = any (v_esperan) and r.account_id = p_cuenta and r.persona_id is not null) z;

  update public.conta_crm_cartera_cambio set deshecho_at = now(), deshecho_por = auth.uid() where id = k.id;
  return jsonb_build_object('cambio', k.id, 'sin_tocar', (select count(distinct x) from unnest(v_no) x), 'frase',
    'Deshecho.' || case (select count(distinct x) from unnest(v_no) x)
      when 0 then '' when 1 then ' 1 cliente no, porque alguien lo cambió después.'
      else ' ' || (select count(distinct x) from unnest(v_no) x) || ' clientes no, porque alguien los cambió después.' end);
end $$;

-- ── 4 · Las públicas de cambio: permiso, silencio y a la interna ───────────────────────────────────────────────
create or replace function public._conta_crm_cartera_puede(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Las carteras las cambia el administrador del CRM.' using errcode = '42501';
  end if;
end $$;

create or replace function public.conta_crm_cartera_guardar(p_cuenta uuid, p_cartera uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_sin text := current_setting('conta_crm.sin_avisos', true); r jsonb;
begin
  perform public._conta_crm_cartera_puede(p_cuenta);
  perform set_config('conta_crm.sin_avisos', '1', true);
  r := public._conta_crm_cartera_guardar_hacer(p_cuenta, p_cartera, p_datos);
  perform set_config('conta_crm.sin_avisos', coalesce(v_sin, ''), true);
  return r;
end $$;

create or replace function public.conta_crm_cartera_titular(p_cuenta uuid, p_cartera uuid, p_persona uuid, p_excepciones boolean, p_avisar boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_sin text := current_setting('conta_crm.sin_avisos', true); r jsonb;
begin
  perform public._conta_crm_cartera_puede(p_cuenta);
  if not coalesce(p_avisar, false) then perform set_config('conta_crm.sin_avisos', '1', true); end if;
  r := public._conta_crm_cartera_titular_hacer(p_cuenta, p_cartera, p_persona, p_excepciones);
  perform set_config('conta_crm.sin_avisos', coalesce(v_sin, ''), true);
  return r;
end $$;

create or replace function public.conta_crm_cartera_mover(p_cuenta uuid, p_parties uuid[], p_area text, p_cartera uuid, p_avisar boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_sin text := current_setting('conta_crm.sin_avisos', true); r jsonb;
begin
  perform public._conta_crm_cartera_puede(p_cuenta);
  if not coalesce(p_avisar, false) then perform set_config('conta_crm.sin_avisos', '1', true); end if;
  r := public._conta_crm_cartera_mover_hacer(p_cuenta, p_parties, p_area, p_cartera);
  perform set_config('conta_crm.sin_avisos', coalesce(v_sin, ''), true);
  return r;
end $$;

create or replace function public.conta_crm_cartera_borrar(p_cuenta uuid, p_cartera uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm_cartera_puede(p_cuenta);
  return public._conta_crm_cartera_borrar_hacer(p_cuenta, p_cartera);
end $$;

create or replace function public.conta_crm_cartera_deshacer(p_cuenta uuid, p_cambio uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_sin text := current_setting('conta_crm.sin_avisos', true); r jsonb;
begin
  perform public._conta_crm_cartera_puede(p_cuenta);
  perform set_config('conta_crm.sin_avisos', '1', true);
  r := public._conta_crm_cartera_deshacer_hacer(p_cuenta, p_cambio);
  perform set_config('conta_crm.sin_avisos', coalesce(v_sin, ''), true);
  return r;
end $$;

create or replace function public.conta_crm_cartera_ajuste_guardar(p_cuenta uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.conta_crm_cartera_ajuste; v_nombre text;
begin
  perform public._conta_crm_cartera_puede(p_cuenta);
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then raise exception 'Faltan los datos.' using errcode = '22023'; end if;
  select * into a from public.conta_crm_cartera_ajuste where account_id = p_cuenta;
  a.area_general := coalesce(p_datos ->> 'area_general', a.area_general, 'contable');
  a.resto_a := coalesce(p_datos ->> 'resto_a', a.resto_a, 'menos_clientes');
  if p_datos ? 'sociedades_a' then a.sociedades_a := nullif(p_datos ->> 'sociedades_a', '')::uuid; end if;
  if a.area_general is distinct from coalesce((select x.area_general from public.conta_crm_cartera_ajuste x where x.account_id = p_cuenta), 'contable')
     and exists (select 1 from public.conta_crm_cartera c join public.conta_crm_cartera_cliente m on m.cartera_id = c.id
                  where c.account_id = p_cuenta and c.borrado_at is null and c.lleva_general) then
    raise exception 'Hay carteras con clientes que llevan el general. Apágalo en ellas antes de cambiar de área.' using errcode = '22023';
  end if;
  -- 10 · Solo se comprueba la de las sociedades si es lo que se está cambiando (la de antes puede estar ya quitada).
  if a.sociedades_a is not null and not (p_datos ? 'sociedades_a')
     and not exists (select 1 from public.conta_crm_cartera c where c.id = a.sociedades_a and c.borrado_at is null) then
    a.sociedades_a := null;
  end if;
  if a.sociedades_a is not null then
    select c.nombre into v_nombre from public.conta_crm_cartera c where c.id = a.sociedades_a and c.account_id = p_cuenta and c.borrado_at is null;
    if v_nombre is null then raise exception 'Esa cartera no es de este despacho.' using errcode = 'P0002'; end if;
  end if;
  insert into public.conta_crm_cartera_ajuste (account_id, area_general, sociedades_a, resto_a, cambiado_por)
  values (p_cuenta, a.area_general, a.sociedades_a, a.resto_a, auth.uid())
  on conflict (account_id) do update set area_general = excluded.area_general, sociedades_a = excluded.sociedades_a,
    resto_a = excluded.resto_a, cambiado_at = now(), cambiado_por = excluded.cambiado_por;
  return jsonb_build_object('cambio', null, 'frase', 'Clientes nuevos: '
    || case when v_nombre is null then '' else 'las sociedades, a ' || v_nombre || '; el resto, ' end
    || case a.resto_a when 'menos_cobro' then 'a la cartera con menos cobro.' when 'menos_clientes' then 'a la cartera con menos clientes.' else 'sin cartera sugerida.' end
    || ' Vale para lo que pongas a partir de ahora.');
end $$;

-- ── 5 · Las de leer ────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_crm_cartera_sociedad(p_nif text) returns boolean
language sql immutable set search_path = public as $$ select coalesce(p_nif ~ '^[ABCDEFGHJNPQRSUVW]', false) $$;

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
    select c.*, pe.nombre as t_nombre, pe.user_id as t_user, su.id as s_id, su.nombre as s_nombre,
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

-- La lista de una cartera o, con p_cartera nula, los clientes activos sin cartera en p_area con la sugerida y por qué.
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
      select k.id, k.nombre, pe.nombre as titular from public.conta_crm_cliente_responsable x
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

-- ── 6 · La persona: al tener usuario, y al darla de baja ───────────────────────────────────────────────────────
-- Lo que tenía «aceptado a la espera» pasa a su nombre, sin avisos. Con el usuario sin activar, no hace nada.
create or replace function public._conta_crm_persona_al_tener_usuario(p_persona uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.conta_crm_persona; f record; v_sin text := current_setting('conta_crm.sin_avisos', true); v_hechas jsonb := '[]'; v_j jsonb; v_antes uuid;
begin
  select * into p from public.conta_crm_persona where id = p_persona;
  if p.id is null or p.user_id is null or p.baja_at is not null or not public._conta_crm_usuario_activo(p.account_id, p.user_id) then return v_hechas; end if;
  perform set_config('conta_crm.sin_avisos', '1', true);
  for f in select r.id, r.party_id, r.area, r.cartera_id from public.conta_crm_cliente_responsable r
            where r.account_id = p.account_id and r.persona_id = p.id and r.estado = 'propuesta' and r.aceptada_at is not null and r.user_id is null
              -- Lo de una cartera, solo si esa persona sigue siendo su titular.
              and (r.cartera_id is null or exists (select 1 from public.conta_crm_cartera c where c.id = r.cartera_id and c.titular_id = p.id and c.borrado_at is null))
            order by r.party_id, r.area loop
    -- Una que falle (p. ej. quien une usuarios no puede cambiar a ese cliente) no para el resto ni el alta: se queda a la espera.
    begin
      select r.id into v_antes from public.conta_crm_cliente_responsable r
       where r.account_id = p.account_id and r.party_id = f.party_id and r.area = f.area and r.estado = 'vigente';
      update public.conta_crm_cliente_responsable set user_id = p.user_id where id = f.id;
      v_j := public._conta_crm_responsable_aceptar_fila(f.id);
      if (v_j ->> 'igual')::boolean and f.cartera_id is not null then
        update public.conta_crm_cliente_responsable
           set cartera_adoptada = case when cartera_id is null then true else cartera_adoptada end, cartera_id = f.cartera_id
         where account_id = p.account_id and party_id = f.party_id and area = f.area and estado = 'vigente';
      end if;
      if not (v_j ->> 'igual')::boolean then v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('fila', f.id, 'antes', v_antes)); end if;
    exception when others then
      raise log 'CAR1 · no se ha podido pasar a su nombre la fila %: %', f.id, sqlerrm;
    end;
  end loop;
  perform set_config('conta_crm.sin_avisos', coalesce(v_sin, ''), true);
  return v_hechas;
end $$;

create or replace function public._conta_crm_persona_t_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and (tg_op = 'INSERT' or old.user_id is null) then
    perform public._conta_crm_persona_al_tener_usuario(new.id);
  end if;
  return null;
end $$;
drop trigger if exists conta_crm_persona_car1_usuario on public.conta_crm_persona;
create trigger conta_crm_persona_car1_usuario after insert or update of user_id on public.conta_crm_persona
  for each row execute function public._conta_crm_persona_t_usuario();

-- No se da de baja al titular de una cartera (fundir dos fichas sí: pasa las carteras antes).
create or replace function public._conta_crm_persona_t_baja() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lista text;
begin
  if old.baja_at is null and new.baja_at is not null and not coalesce(new.baja_traspaso ? 'fundida_en', false) then
    select string_agg(c.nombre || ' (' || public._conta_crm_cartera_n((select count(*) from public.conta_crm_cartera_cliente m where m.cartera_id = c.id), 'cliente', 'clientes') || ')', ', ' order by c.area, c.orden)
      into v_lista from public.conta_crm_cartera c where c.account_id = new.account_id and c.titular_id = new.id and c.borrado_at is null;
    if v_lista is not null then
      raise exception 'Lleva %. Cambia antes el titular.', v_lista using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists conta_crm_persona_car1_baja on public.conta_crm_persona;
create trigger conta_crm_persona_car1_baja before update of baja_at on public.conta_crm_persona
  for each row execute function public._conta_crm_persona_t_baja();

-- ── 7 · Lo que cambia en caliente ──────────────────────────────────────────────────────────────────────────────

select public._respaldar_funcion('public.conta_crm_cliente_responsable_proponer(uuid)', '20261224T0301_f69uny_car1_carteras_enlace');
create or replace function public.conta_crm_cliente_responsable_proponer(p_cuenta uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_prop integer := 0; v_sin integer := 0; v_varios integer := 0; v_quitadas integer := 0;
begin
  if auth.uid() is not null and not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo el administrador rehace las propuestas de Bitrix24.' using errcode = '42501';
  end if;
  delete from public.conta_crm_cliente_responsable where account_id = p_cuenta and estado = 'propuesta' and origen = 'bitrix';
  get diagnostics v_quitadas = row_count;
  -- Dos campos del mapa para la misma área cuentan juntos: si no dicen lo mismo, «varios».
  with agrupado as (
    select v.party_id, v.area, min(v.campo) as campo, count(distinct v.valor) as n, min(v.valor) as valor
      from public._conta_crm_bitrix_valores_area(p_cuenta) v where v.valor is not null group by v.party_id, v.area
  ), buenos as (
    select a.*, public._conta_crm_usuario_de_bitrix(p_cuenta, a.valor) as user_id from agrupado a
     where a.n = 1 and a.valor <> '*varios*'
       and not exists (select 1 from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = a.party_id and r.area = a.area and r.estado = 'vigente')
       and not exists (select 1 from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = a.party_id and r.area = a.area
                         and r.estado = 'descartada' and r.origen = 'bitrix' and r.bitrix_usuario = a.valor
                         -- CAR1 · Lo que se quitó porque otra fila lo sustituyó (p. ej. una cartera) puede volver si queda libre.
                         and r.descartada_por is distinct from 'sustituida')
       -- CAR1 · Si ya hay una propuesta de Sumied (una cartera a la espera), no se le pone otra encima (las de Bitrix24 ya se han borrado).
       and not exists (select 1 from public.conta_crm_cliente_responsable r where r.account_id = p_cuenta and r.party_id = a.party_id and r.area = a.area and r.estado = 'propuesta')
  ), ins as (
    insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, bitrix_usuario, bitrix_campo, cambiado_por)
    select p_cuenta, b.party_id, b.area, b.user_id, 'propuesta', 'bitrix', b.valor, b.campo, auth.uid() from buenos b
    returning user_id
  ) select count(*), count(*) filter (where user_id is null) into v_prop, v_sin from ins;
  select count(*) into v_varios from (select v.party_id, v.area from public._conta_crm_bitrix_valores_area(p_cuenta) v where v.valor is not null
    group by v.party_id, v.area having count(distinct v.valor) > 1 or bool_or(v.valor = '*varios*')) x;
  return jsonb_build_object('propuestas', v_prop, 'sin_usuario', v_sin, 'varios', v_varios, 'quitadas', v_quitadas);
end $$;

select public._respaldar_funcion('public._conta_crm_persona_fundir(uuid,uuid,uuid)', '20261224T0301_f69uny_car1_carteras_enlace');
create or replace function public._conta_crm_persona_fundir(p_cuenta uuid, p_de uuid, p_a uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_de public.conta_crm_persona; v_a public.conta_crm_persona;
  n_areas int := 0; n_jefe int := 0; n_cli int := 0; n_tar int := 0; n_sup int := 0; n_tr int := 0; n_x int; v_rec jsonb;
  i_areas jsonb; i_deps jsonb; i_sup jsonb; i_cli jsonb; i_tar jsonb; i_tr1 jsonb; i_tr2 jsonb; i_l1 jsonb; i_l2 jsonb;
  a_de_filas jsonb; v_antes jsonb; v_bx boolean := false; i_car jsonb; n_car int := 0;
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

  -- CAR1 · Las carteras de la que se va pasan a la que se queda.
  with u as (update public.conta_crm_cartera set titular_id = p_a, cambiado_at = now(), cambiado_por = auth.uid()
              where account_id = p_cuenta and titular_id = p_de returning id)
  select coalesce(jsonb_agg(id), '[]'), count(*) into i_car, n_car from u;

  v_rec := jsonb_build_object('areas', n_areas, 'jefe', n_jefe, 'clientes', n_cli, 'tareas', n_tar, 'suplencias', n_sup, 'traspasos', n_tr, 'carteras', n_car);
  -- La otra, de baja (nunca se borra): deja de salir en el equipo y en el organigrama. Con lo movido, para «Separar».
  update public.conta_crm_persona
     set baja_at = now(), baja_por = auth.uid(), baja_a = v_a.user_id, departamento_id = null, suplente_id = null,
         baja_traspaso = jsonb_build_object('fundida_en', p_a, 'recuento', v_rec, 'ids', jsonb_build_object(
           'antes', v_antes, 'bitrix_movido', v_bx, 'areas_de', a_de_filas, 'areas_anadidas', i_areas, 'deps', i_deps, 'sup', i_sup,
           'cli', i_cli, 'tar', i_tar, 'tr_persona', i_tr1, 'tr_a', i_tr2, 'l_de', i_l1, 'l_a', i_l2, 'carteras', i_car)),
         cambiado_at = now(), cambiado_por = auth.uid()
   where id = p_de;
  -- CAR1 · Si la que se queda tiene usuario, lo que estaba a la espera pasa a su nombre.
  -- Se apunta lo que pasa a vigente para que «Separar» lo devuelva.
  update public.conta_crm_persona
     set baja_traspaso = jsonb_set(baja_traspaso, '{ids,activadas}', public._conta_crm_persona_al_tener_usuario(p_a))
   where id = p_de;
  return v_rec || jsonb_build_object('fundida_en', p_a);
end $$;

select public._respaldar_funcion('public.conta_crm_persona_separar(uuid,uuid)', '20261224T0301_f69uny_car1_carteras_enlace');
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
  -- Solo se separa la unión de una ficha SUELTA. Si tiene usuario de Sumied (también el unido a otro: su ficha conserva su user_id), su
  -- unión (Unir usuarios) no se deshace desde aquí; si tenía Bitrix24, la fundió «Es este usuario» y su ficha de Bitrix24 no debe volver.
  if v_de.user_id is not null then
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
  -- CAR1 · Lo que la fusión activó vuelve a la espera (si nadie lo ha cambiado), y la de antes, a mandar.
  for v_x in select * from jsonb_array_elements(coalesce(v_ids -> 'activadas', '[]'::jsonb)) loop
    update public.conta_crm_cliente_responsable r set estado = 'propuesta', user_id = null, hasta_at = null, cambiado_por = auth.uid()
     where r.account_id = p_cuenta and r.id = (v_x ->> 'fila')::uuid and r.estado = 'vigente' and r.persona_id = v_de.id
       and not exists (select 1 from public.conta_crm_cliente_responsable o where o.account_id = p_cuenta and o.party_id = r.party_id and o.area = r.area and o.estado = 'propuesta');
    get diagnostics v_n = row_count;
    if v_n > 0 and v_x ->> 'antes' is not null then
      update public.conta_crm_cliente_responsable set estado = 'vigente', hasta_at = null, cambiado_por = auth.uid()
       where account_id = p_cuenta and id = (v_x ->> 'antes')::uuid and estado = 'anterior';
    end if;
  end loop;
  -- CAR1 · Sus carteras vuelven, si siguen en la otra.
  update public.conta_crm_cartera set titular_id = v_de.id, cambiado_at = now(), cambiado_por = auth.uid()
   where account_id = p_cuenta and titular_id = v_a.id
     and id in (select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(v_ids -> 'carteras', '[]'::jsonb)) e);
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

-- 1 · Con «sin avisos», el cambio de responsable no reparte la cola: repartir crea avisos (y al móvil) y no se deshace con la
-- cartera. Las tareas siguen en la cola; las reparte «Repartir la cola» o el siguiente cambio con avisos.
select public._respaldar_funcion('public._conta_crm_bch_t_cliente_responsable()', '20261224T0301_f69uny_car1_carteras_enlace');
create or replace function public._conta_crm_bch_t_cliente_responsable() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('conta_crm.sin_avisos', true), '') = '1' then return null; end if;
  begin
    perform public._conta_crm_bch_repartir_cola(new.account_id, new.party_id);
  exception when others then
    raise log 'BCH · no se ha podido repartir la cola del cliente %: %', new.party_id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_crm_bch_t_cliente_responsable() from public, anon, authenticated;

-- ── 8 · Permisos: las internas, solo service_role; las públicas, con sesión ─────────────────────────────────────
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.proname ~ '^_conta_crm_cartera' or p.proname in ('_conta_crm_persona_al_tener_usuario', '_conta_crm_persona_t_usuario', '_conta_crm_persona_t_baja')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.proname ~ '^conta_crm_cartera_(guardar|titular|mover|borrar|deshacer|ajuste_guardar|clientes)$' or p.proname = 'conta_crm_carteras') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
revoke all on function public.conta_crm_cliente_responsable_proponer(uuid) from public, anon;
grant execute on function public.conta_crm_cliente_responsable_proponer(uuid) to authenticated, service_role;
revoke all on function public._conta_crm_persona_fundir(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_crm_persona_fundir(uuid, uuid, uuid) to service_role;
revoke all on function public.conta_crm_persona_separar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_persona_separar(uuid, uuid) to authenticated, service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
