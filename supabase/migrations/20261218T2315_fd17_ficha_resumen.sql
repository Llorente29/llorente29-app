-- supabase/migrations/20261218T2315_fd17_ficha_resumen.sql
--
-- FD17 (18/12) · «Resumen IA» de la ficha del cliente (definición §4.16, F10). SOLO AÑADE (analizador: «añadir»): una tabla
-- nueva con RLS y cuatro funciones nuevas. No cambia tabla, función ni fila que exista. Se puede pasar dos veces
-- (create if not exists, drop policy if exists, create or replace de funciones NUEVAS). Nada en el camino del pedido; no
-- toca facturación ni cobros (solo LEE, con la RLS de quien pide, lo que la ficha ya enseña de ellos).
--
-- Cómo va:
--   · _conta_crm_ficha_resumen_material(cuenta, cliente): lo que la ficha sabe de ESE cliente, en filas cortas con su id y
--     su sección (datos, contratado, cobros, obligaciones, trámites, actividad, siguiente). SECURITY INVOKER: cada tabla
--     aplica su RLS a quien pide, así el resumen nunca lleva algo que esa persona no vería en la ficha. Todo filtrado por
--     account_id (regla 9). Los campos marcados «sensible» no entran NUNCA (conta_crm_ficha_datos ya los quita; además se
--     filtran por el atributo). Ni el NIF ni el IBAN de customer_fiscal se leen.
--   · conta_crm_ficha_resumen_material(cuenta, cliente): lo de arriba, con su huella (md5) y el tope del día. Lo llama la
--     función conta-crm-ficha-resumen con la sesión de quien pulsa «Resumir».
--   · conta_crm_ficha_resumen_guardar(…): guarda el resumen con la huella y el material que usó (las cifras), el modelo y
--     los tokens. SECURITY DEFINER (la tabla no se escribe a mano), con la cuenta y el cliente comprobados.
--   · conta_crm_ficha_resumen_leer(cuenta, cliente): el último resumen que pedí de este cliente y la huella de AHORA. Si no
--     coinciden, la ficha dice «Resumen de hace X · Rehacer». No llama a la IA (abrir la ficha no cuesta nada).
-- Cada resumen lo ve solo quien lo pidió (se hizo con SUS permisos).
-- Tope por cuenta: 200 resúmenes al día (hora de Madrid), como el del chat (CRM22).
--
-- Vuelta atrás: supabase/vuelta-atras/20261218T2315_fd17_ficha_resumen.down.sql

create table if not exists public.conta_crm_ficha_resumen (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  pedido_por uuid not null,
  resultado jsonb not null check (jsonb_typeof(resultado) = 'object'),
  huella text not null check (huella ~ '^[0-9a-f]{32}$'),
  material jsonb not null check (jsonb_typeof(material) = 'object'),
  modelo text,
  tokens_entrada integer,
  tokens_salida integer,
  tokens_cache integer,
  creado_at timestamptz not null default now()
);
comment on table public.conta_crm_ficha_resumen is
  'FD17 · Resúmenes con IA de la ficha del cliente: lo que contestó la IA, la huella y el material (las cifras) que usó. Solo los ve quien los pidió; solo se escriben con conta_crm_ficha_resumen_guardar.';
create index if not exists conta_crm_ficha_resumen_mio_idx on public.conta_crm_ficha_resumen (pedido_por, account_id, party_id, creado_at desc);
create index if not exists conta_crm_ficha_resumen_dia_idx on public.conta_crm_ficha_resumen (account_id, creado_at);

alter table public.conta_crm_ficha_resumen enable row level security;
drop policy if exists conta_crm_ficha_resumen_mio on public.conta_crm_ficha_resumen;
create policy conta_crm_ficha_resumen_mio on public.conta_crm_ficha_resumen for select to authenticated
  using (pedido_por = (select auth.uid()) and account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_ficha_resumen from anon, authenticated;
grant select on public.conta_crm_ficha_resumen to authenticated;
grant all on public.conta_crm_ficha_resumen to service_role;

create or replace function public._conta_crm_ficha_resumen_tope() returns integer
language sql immutable as $$ select 200 $$;

-- La cuenta es mía y el cliente es de esa cuenta (y lo veo). Si no, 42501.
create or replace function public._conta_crm_ficha_resumen_comprobar(p_cuenta uuid, p_party uuid) returns void
language plpgsql stable security invoker set search_path = public as $$
begin
  if auth.uid() is null or p_cuenta is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'FD17: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if p_party is null or not exists (select 1 from public.party p where p.id = p_party and p.account_id = p_cuenta) then
    raise exception 'FD17: ese cliente no está en esta cuenta.' using errcode = '42501';
  end if;
end $$;

-- El material: filas {id, seccion, etiqueta, valor}, en un orden fijo (para que la huella no baile). Sin now() salvo el día
-- de Madrid para saber qué servicio sigue de alta.
create or replace function public._conta_crm_ficha_resumen_material(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_datos jsonb; v_filas jsonb; v_nombre text;
begin
  perform public._conta_crm_ficha_resumen_comprobar(p_cuenta, p_party);
  select coalesce(nullif(btrim(p.name), ''), 'Sin nombre') into v_nombre from public.party p where p.id = p_party and p.account_id = p_cuenta;
  v_datos := coalesce(public.conta_crm_ficha_datos(p_cuenta, p_party) -> 'datos', '{}'::jsonb);

  with fuentes as (
    select f.tipo || ':' || f.externo_id as clave from public.conta_crm_fuente f
     where f.account_id = p_cuenta and f.party_id = p_party
  ), registros as (
    select r.id, r.titulo, r.creado_at, e.nombre as embudo, s.nombre as paso, s.cierre
      from public.conta_crm_registro r
      left join public.conta_crm_embudo e on e.id = r.embudo_id and e.account_id = p_cuenta
      left join public.conta_crm_paso s on s.id = r.paso_id and s.account_id = p_cuenta
     where r.account_id = p_cuenta and r.archivado_at is null
       and (r.party_id = p_party or r.externo_id in (select clave from fuentes))
  ), filas as (
    -- Datos
    select 'datos' sec, 1 o, 1 n, 'Nombre' et, v_nombre val
    union all
    select 'datos', 2, 1, 'Forma jurídica',
           case cf.entity_kind when 'company' then 'Sociedad' when 'self_employed' then 'Autónomo' when 'person' then 'Particular' end
      from public.customer_fiscal cf where cf.account_id = p_cuenta and cf.party_id = p_party and cf.entity_kind is not null
    union all
    select 'datos', 3, 1, 'Ciudad', concat_ws(' · ', nullif(btrim(cf.fiscal_city), ''), nullif(btrim(cf.fiscal_province), ''))
      from public.customer_fiscal cf where cf.account_id = p_cuenta and cf.party_id = p_party and nullif(btrim(cf.fiscal_city), '') is not null
    union all
    select 'datos', 4, 1, 'Estado',
           case when e.estado = 'activo' then 'Activo' else 'Inactivo' end || coalesce(' (' || nullif(btrim(e.porque), '') || ')', '')
      from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p_party
    union all
    select 'datos', 5, 1, 'Solo renta', 'Sí' || coalesce(' (' || nullif(btrim(e.solo_renta_porque), '') || ')', '')
      from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p_party and e.solo_renta
    union all
    select 'datos', 6, 1, 'Por revisar', coalesce(nullif(btrim(e.porque), ''), 'Sí')
      from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p_party and e.revisar
    union all
    -- Los campos propios de la ficha, salvo los marcados «sensible» (que conta_crm_ficha_datos ya quita).
    select 'datos', 10 + a.orden, row_number() over (order by a.orden, a.clave)::int, a.nombre,
           left(case jsonb_typeof(v_datos -> a.clave) when 'string' then v_datos ->> a.clave
                  when 'boolean' then case when (v_datos ->> a.clave)::boolean then 'Sí' else 'No' end
                  else (v_datos -> a.clave)::text end, 300)
      from public.conta_crm_atributo a join public.conta_crm_objeto ob on ob.id = a.objeto_id
     where ob.account_id = p_cuenta and a.account_id = p_cuenta and ob.clave = 'cliente' and not a.sensible and a.archivado_at is null
       and v_datos ? a.clave and jsonb_typeof(v_datos -> a.clave) <> 'null' and nullif(btrim(v_datos ->> a.clave), '') is not null
    union all
    -- Contratado: lo que sigue de alta.
    select 'contratado', 1, (row_number() over (order by sv.nombre, l.desde, l.id))::int, sv.nombre,
           concat_ws(' · ', nullif(btrim(l.detalle), ''),
                     case when l.importe_propio is not null then replace(to_char(l.importe_propio, 'FM9999999990.00'), '.', ',') || ' € al ' || case l.periodo when 'anio' then 'año' else l.periodo end end,
                     'desde ' || to_char(l.desde, 'MM/YYYY'),
                     case when l.baja_el is not null then 'baja el ' || to_char(l.baja_el, 'DD/MM/YYYY') end)
      from public.conta_linea l join public.conta_servicio sv on sv.id = l.servicio_id and sv.account_id = p_cuenta
     where l.account_id = p_cuenta and l.party_id = p_party and l.tipo = 'cuota'
       and (l.baja_el is null or l.baja_el >= v_hoy) and (l.hasta is null or l.hasta >= date_trunc('month', v_hoy)::date)
    union all
    -- Cobros: el cobro al mes que calcula el CRM y sus suscripciones de GoCardless.
    select 'cobros', 1, 1, 'Cobro al mes', replace(to_char(e.cobro_al_mes, 'FM9999999990.00'), '.', ',') || ' €'
      from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p_party and e.cobro_al_mes is not null
    union all
    select 'cobros', 2, (row_number() over (order by s.gc_id))::int, 'Suscripción ' || coalesce(nullif(btrim(s.nombre), ''), 'sin nombre'),
           concat_ws(' · ', s.estado, case when s.al_mes is not null then replace(to_char(s.al_mes, 'FM9999999990.00'), '.', ',') || ' € al mes' end,
                     case when s.proximo_cobro_fecha is not null then 'próximo cobro el ' || to_char(s.proximo_cobro_fecha, 'DD/MM/YYYY')
                       || coalesce(' de ' || replace(to_char(s.proximo_cobro_importe, 'FM9999999990.00'), '.', ',') || ' €', '') end)
      from public.conta_gc_suscripcion s
     where s.account_id = p_cuenta
       and s.gc_id in (select l.suscripcion_gc_id from public.conta_linea l where l.account_id = p_cuenta and l.party_id = p_party and l.suscripcion_gc_id is not null)
    union all
    -- Obligaciones: los modelos que presenta hoy.
    select 'obligaciones', 1, (row_number() over (order by m.form_code, m.valid_from))::int, 'Modelo ' || m.form_code,
           concat_ws(' · ', case m.cadence when 'quarterly' then 'trimestral' when 'monthly' then 'mensual' when 'annual' then 'anual'
                                          when 'instalments_202' then 'pagos fraccionados' else m.cadence end,
                     'desde ' || to_char(m.valid_from, 'DD/MM/YYYY'))
      from public.conta_crm_cliente_modelo m
     where m.account_id = p_cuenta and m.party_id = p_party and m.quitado_at is null
    union all
    -- Trámites: sus fichas abiertas en los embudos.
    select 'tramites', 1, (row_number() over (order by r.creado_at desc, r.id))::int, coalesce(nullif(btrim(r.titulo), ''), 'Trámite'),
           concat_ws(' · ', r.embudo, case when r.cierre is not null then r.paso || ' (cerrado)' else r.paso end,
                     'abierto el ' || to_char(r.creado_at at time zone 'Europe/Madrid', 'DD/MM/YYYY'))
      from registros r
    union all
    -- Siguiente paso: sus tareas abiertas.
    select 'siguiente', 1, (row_number() over (order by t.vence_at nulls last, t.creado_at, t.id))::int, 'Tarea',
           btrim(t.titulo) || coalesce(' · vence el ' || to_char(t.vence_at at time zone 'Europe/Madrid', 'DD/MM/YYYY'), '')
      from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.archivado_at is null and t.hecha_at is null and coalesce(t.estado, 'pendiente') not in ('hecha', 'cancelada')
       and (t.party_id = p_party or t.registro_id in (select id from registros))
    union all
    -- Actividad: las notas y llamadas más recientes (las fijadas, primero).
    select 'actividad', 1, (row_number() over (order by n.fijada desc, n.creado_at desc, n.id))::int,
           case n.tipo when 'llamada' then 'Llamada' when 'sistema' then 'Aviso' else 'Nota' end
             || case when n.fijada then ' fijada' else '' end || ' del ' || to_char(n.creado_at at time zone 'Europe/Madrid', 'DD/MM/YYYY'),
           left(regexp_replace(btrim(n.texto), '\s+', ' ', 'g'), 400)
      from public.conta_crm_cliente_nota n
     where n.account_id = p_cuenta and n.party_id = p_party and n.borrado_at is null
  ), cortas as (
    -- Topes por sección, para que el material no crezca sin fin.
    select * from filas
     where val is not null and btrim(val) <> ''
       and n <= case sec when 'actividad' then 12 when 'siguiente' then 15 when 'tramites' then 15 else 40 end
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', sec || '-' || x.k, 'seccion', sec, 'etiqueta', et, 'valor', val) order by x.so, x.k), '[]'::jsonb)
    into v_filas
    from (select c.*, row_number() over (partition by sec order by o, n, et) k,
                 array_position(array['datos', 'contratado', 'cobros', 'obligaciones', 'tramites', 'siguiente', 'actividad'], sec) so
            from cortas c) x;

  return jsonb_build_object('cliente', v_nombre, 'filas', v_filas);
end $$;
revoke all on function public._conta_crm_ficha_resumen_material(uuid, uuid) from public, anon;
grant execute on function public._conta_crm_ficha_resumen_material(uuid, uuid) to authenticated, service_role;
revoke all on function public._conta_crm_ficha_resumen_comprobar(uuid, uuid) from public, anon;
grant execute on function public._conta_crm_ficha_resumen_comprobar(uuid, uuid) to authenticated, service_role;

-- Para la función de la IA: el material, su huella y el tope del día (si se pasó, 54000 y no se llama a la IA).
create or replace function public.conta_crm_ficha_resumen_material(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_m jsonb; v_hoy integer;
begin
  v_m := public._conta_crm_ficha_resumen_material(p_cuenta, p_party);
  select count(*) into v_hoy from public.conta_crm_ficha_resumen_hoy(p_cuenta) c;
  if v_hoy >= public._conta_crm_ficha_resumen_tope() then
    raise exception 'Hoy ya se han hecho % resúmenes de fichas en esta cuenta, el tope del día. Mañana vuelve a funcionar.', v_hoy using errcode = '54000';
  end if;
  return jsonb_build_object('material', v_m, 'huella', md5(v_m::text), 'hoy', v_hoy, 'tope', public._conta_crm_ficha_resumen_tope());
end $$;

-- Cuántos resúmenes de fichas lleva hoy la cuenta (de todas las personas: el RLS de la tabla solo deja ver los míos).
create or replace function public.conta_crm_ficha_resumen_hoy(p_cuenta uuid) returns table (id uuid)
language sql stable security definer set search_path = public as $$
  select r.id from public.conta_crm_ficha_resumen r
   where r.account_id = p_cuenta and p_cuenta = any (public.current_user_account_ids()::uuid[])
     and r.creado_at >= (date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid')
$$;
revoke all on function public.conta_crm_ficha_resumen_hoy(uuid) from public, anon;
grant execute on function public.conta_crm_ficha_resumen_hoy(uuid) to authenticated, service_role;
revoke all on function public.conta_crm_ficha_resumen_material(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_ficha_resumen_material(uuid, uuid) to authenticated, service_role;

-- Guardar lo que contestó la IA, con la huella y el material que usó. Devuelve el id.
create or replace function public.conta_crm_ficha_resumen_guardar(p_cuenta uuid, p_party uuid, p_resultado jsonb, p_huella text, p_material jsonb,
                                                                  p_modelo text, p_tokens_entrada integer, p_tokens_salida integer, p_tokens_cache integer)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'FD17: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party p where p.id = p_party and p.account_id = p_cuenta) then
    raise exception 'FD17: ese cliente no está en esta cuenta.' using errcode = '42501';
  end if;
  if p_resultado is null or jsonb_typeof(p_resultado) <> 'object' then raise exception 'FD17: el resumen llega vacío.' using errcode = '22023'; end if;
  if p_material is null or jsonb_typeof(p_material) <> 'object' then raise exception 'FD17: falta el material del resumen.' using errcode = '22023'; end if;
  if coalesce(p_huella, '') !~ '^[0-9a-f]{32}$' then raise exception 'FD17: la huella no es válida.' using errcode = '22023'; end if;
  insert into public.conta_crm_ficha_resumen (account_id, party_id, pedido_por, resultado, huella, material, modelo, tokens_entrada, tokens_salida, tokens_cache)
  values (p_cuenta, p_party, auth.uid(), p_resultado, p_huella, p_material, left(p_modelo, 80), p_tokens_entrada, p_tokens_salida, p_tokens_cache)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.conta_crm_ficha_resumen_guardar(uuid, uuid, jsonb, text, jsonb, text, integer, integer, integer) from public, anon;
grant execute on function public.conta_crm_ficha_resumen_guardar(uuid, uuid, jsonb, text, jsonb, text, integer, integer, integer) to authenticated, service_role;

-- Al abrir la ficha: mi último resumen de este cliente y la huella de ahora (sin IA). null en «ultimo» si no hay.
create or replace function public.conta_crm_ficha_resumen_leer(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_m jsonb; v_u jsonb;
begin
  v_m := public._conta_crm_ficha_resumen_material(p_cuenta, p_party);
  select jsonb_build_object('id', r.id, 'resultado', r.resultado, 'huella', r.huella, 'material', r.material, 'creado_at', r.creado_at)
    into v_u
    from public.conta_crm_ficha_resumen r
   where r.pedido_por = auth.uid() and r.account_id = p_cuenta and r.party_id = p_party
   order by r.creado_at desc limit 1;
  return jsonb_build_object('ultimo', v_u, 'huella', md5(v_m::text));
end $$;
revoke all on function public.conta_crm_ficha_resumen_leer(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_ficha_resumen_leer(uuid, uuid) to authenticated, service_role;
