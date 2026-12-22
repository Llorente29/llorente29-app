-- supabase/migrations/20261222T0800_ian4_agentes.sql
--
-- IAN4 · LOS AGENTES, DENTRO DE SUMIED (Julio, 22/12: «poder hacer cualquier tipo de consulta de lo que sea o de preparar cualquier tipo de
-- informes relacionados con el despacho y sus clientes», «que esté dentro de Sumied»). Dos cosas:
--   1 · LAS LISTAS que lee el agente, de todo el despacho y no cliente a cliente: clientes, servicios, tareas, trámites y obligaciones
--       (conta_crm_agente_lista) y facturas y recibos (conta_cobro_agente_lista). SOLO LEEN y son SECURITY INVOKER: cada persona, con su
--       RLS, sus empresas y su permiso. Filtrar, agrupar y sumar lo hace el servidor (_shared/agentes/listas.ts), no la IA.
--   2 · EL GASTO Y EL RASTRO: qué despacho los tiene encendidos y su tope de dólares al mes (nace apagado; solo lo cambia el servidor),
--       y cada pregunta con su respuesta y su coste. Cada persona lee solo las suyas.
-- Solo AÑADE: ninguna tabla, función ni fila existente cambia. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T0800_ian4_agentes.down.sql

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_agente_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  activo boolean not null default false,
  tope_usd numeric(8,2) not null default 20 check (tope_usd >= 0),
  -- La fórmula puede cambiar: quién paga es el NOMBRE del secreto con la clave (nunca la clave), y cada modelo es un dato.
  clave text not null default 'ANTHROPIC_API_KEY' check (clave ~ '^([A-Z0-9_]+_)?ANTHROPIC_API_KEY$'),
  modelo_preguntas text not null default 'claude-haiku-5-5' check (modelo_preguntas in ('claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6')),
  modelo_informes text not null default 'claude-sonnet-5-6' check (modelo_informes in ('claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6')),
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_agente_ajuste is 'IAN4 · Si el despacho tiene agentes y cuánto pueden gastar al mes. Sin fila: apagado. Con qué clave se paga y qué modelos contestan. Solo lo cambia el servidor.';

create table if not exists public.conta_crm_agente_pregunta (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  charla_id uuid not null,
  agente text not null check (agente ~ '^[a-z_]{2,30}$'),
  pregunta text not null check (length(btrim(pregunta)) between 1 and 4000),
  respuesta text,
  estado text not null default 'en_curso' check (estado in ('en_curso', 'bien', 'mal')),
  consultas jsonb not null default '[]' check (jsonb_typeof(consultas) = 'array'),
  modelo text,
  tokens_entrada integer, tokens_salida integer, tokens_cache integer,
  coste_usd numeric(12,6) not null default 0 check (coste_usd >= 0),
  creado_at timestamptz not null default now(),
  acabado_at timestamptz
);
create index if not exists conta_crm_agente_pregunta_persona_idx on public.conta_crm_agente_pregunta (account_id, user_id, creado_at desc);
create index if not exists conta_crm_agente_pregunta_charla_idx on public.conta_crm_agente_pregunta (charla_id, creado_at);
comment on table public.conta_crm_agente_pregunta is 'IAN4 · Cada pregunta a un agente, con su respuesta, lo que consultó y lo que costó. La persona lee solo las suyas.';

alter table public.conta_crm_agente_ajuste enable row level security;
alter table public.conta_crm_agente_pregunta enable row level security;
revoke all on public.conta_crm_agente_ajuste, public.conta_crm_agente_pregunta from anon, authenticated;
grant select on public.conta_crm_agente_pregunta to authenticated;
grant select, insert, update, delete on public.conta_crm_agente_ajuste, public.conta_crm_agente_pregunta to service_role;
drop policy if exists conta_crm_agente_pregunta_leer on public.conta_crm_agente_pregunta;
create policy conta_crm_agente_pregunta_leer on public.conta_crm_agente_pregunta for select to authenticated
  using (user_id = auth.uid() and account_id = public._cuenta_activa());

-- ── 2 · Empezar y terminar una pregunta (solo el servidor) ─────────────────────────────────────────────────────
-- Lo gastado este mes (hora de Madrid). Una pregunta a medias de los últimos 10 minutos cuenta 0,50 $: así dos a la vez no pasan del tope.
create or replace function public.conta_crm_agente_gasto(p_cuenta uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when x.estado = 'en_curso' and x.creado_at > now() - interval '10 minutes' then greatest(x.coste_usd, 0.5) else x.coste_usd end), 0)
    from public.conta_crm_agente_pregunta x
   where x.account_id = p_cuenta and x.creado_at >= (date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid')
$$;

create or replace function public.conta_crm_agente_empezar(p_user uuid, p_cuenta uuid, p_agente text, p_charla uuid, p_pregunta text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_a public.conta_crm_agente_ajuste; v_id uuid; v_historia jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not exists (select 1 from public.user_profiles up join public.accounts a on a.id = up.account_id
                  where up.user_id = p_user and up.account_id = p_cuenta and up.active and up.suspended_at is null
                    and a.deleted_at is null and a.archived_at is null and coalesce(a.status, 'active') <> 'suspended')
     or exists (select 1 from public.conta_usuario u where u.user_id = p_user and u.account_id = p_cuenta
                 and ((u.baja_el is not null and u.baja_el <= v_hoy) or (u.caduca_el is not null and u.caduca_el < v_hoy))) then
    raise exception 'Ya no tienes acceso a este despacho en Sumied.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('agente:' || p_cuenta::text, 0));
  select * into v_a from public.conta_crm_agente_ajuste j where j.account_id = p_cuenta;
  if not coalesce(v_a.activo, false) then raise exception 'Los agentes aún no están encendidos en este despacho.' using errcode = '42501'; end if;
  if public.conta_crm_agente_gasto(p_cuenta) >= v_a.tope_usd then
    raise exception 'Los agentes han llegado al tope de gasto de este mes (% $). Vuelven a contestar el día 1.', replace(to_char(v_a.tope_usd, 'FM999990.00'), '.', ',') using errcode = '54000';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('pregunta', h.pregunta, 'respuesta', left(h.respuesta, 6000)) order by h.creado_at), '[]') into v_historia
    from (select x.pregunta, x.respuesta, x.creado_at from public.conta_crm_agente_pregunta x
           where x.charla_id = p_charla and x.account_id = p_cuenta and x.user_id = p_user and x.agente = p_agente and x.estado = 'bien'
           order by x.creado_at desc limit 6) h;
  insert into public.conta_crm_agente_pregunta (account_id, user_id, charla_id, agente, pregunta)
  values (p_cuenta, p_user, p_charla, p_agente, btrim(p_pregunta)) returning id into v_id;
  return jsonb_build_object('id', v_id, 'historia', v_historia, 'clave', v_a.clave, 'modelo_preguntas', v_a.modelo_preguntas, 'modelo_informes', v_a.modelo_informes,
    'persona', (select nullif(btrim(up.display_name), '') from public.user_profiles up where up.user_id = p_user and up.account_id = p_cuenta limit 1));
end $$;

create or replace function public.conta_crm_agente_terminar(p_id uuid, p_datos jsonb) returns void
language sql volatile security definer set search_path = public as $$
  update public.conta_crm_agente_pregunta set
    estado = case when (p_datos ->> 'bien')::boolean then 'bien' else 'mal' end, respuesta = p_datos ->> 'respuesta',
    consultas = coalesce(p_datos -> 'consultas', '[]'), modelo = p_datos ->> 'modelo',
    tokens_entrada = (p_datos ->> 'entrada')::int, tokens_salida = (p_datos ->> 'salida')::int, tokens_cache = (p_datos ->> 'cache')::int,
    coste_usd = coalesce((p_datos ->> 'coste')::numeric, 0), acabado_at = now()
  where id = p_id and estado = 'en_curso'
$$;

-- Lo que la pantalla necesita saber: si están encendidos y cuánto queda del mes.
create or replace function public.conta_crm_agente_estado(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN4: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  return coalesce((select jsonb_build_object('activo', j.activo, 'tope', j.tope_usd, 'gastado', round(public.conta_crm_agente_gasto(p_cuenta), 2))
                     from public.conta_crm_agente_ajuste j where j.account_id = p_cuenta), jsonb_build_object('activo', false, 'tope', 0, 'gastado', 0));
end $$;

-- ── 3 · Las listas ──────────────────────────────────────────────────────────────────────────────
-- Los clientes con quien los lleva: el responsable general y los de cada área. La misma idea de «cliente» que conta_crm_conector_buscar.
create or replace function public.conta_crm_agente_clientes(p_cuenta uuid) returns table (id uuid, cliente text, responsable text, lo_llevan text)
language sql stable security invoker set search_path = public as $$
  with g as (select distinct on (p.user_id) p.user_id, btrim(p.nombre) nombre from public.conta_crm_personas(p_cuenta) p
              where p.user_id is not null and nullif(btrim(p.nombre), '') is not null order by p.user_id),
  c as (select p.id, btrim(p.name) nombre from public.party p
         where p.account_id = p_cuenta and p.archived_at is null
           and (exists (select 1 from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p.id)
                or exists (select 1 from public.party_role r where r.party_id = p.id and r.account_id = p_cuenta and r.role = 'customer')))
  select c.id, c.nombre, gg.nombre,
         (select string_agg(distinct n.nombre, ', ' order by n.nombre) from (
            select gg.nombre union
            select ga.nombre from public.conta_crm_cliente_responsable a join g ga on ga.user_id = a.user_id
             where a.account_id = p_cuenta and a.party_id = c.id and a.estado = 'vigente') n)
    from c
    left join lateral public.conta_crm_responsable_de(p_cuenta, c.id, 'general') d on true
    left join g gg on gg.user_id = d.user_id
$$;

create or replace function public.conta_crm_agente_lista(p_cuenta uuid, p_lista text, p_desde date default null, p_hasta date default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v jsonb; v_hoy date := public.conta_hoy(); v_desde date; v_hasta date; c_tope constant int := 5000;
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN4: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  if p_desde > p_hasta then raise exception 'La fecha de inicio va después de la de fin.' using errcode = '22023'; end if;
  if p_lista = 'clientes' then
    select jsonb_agg(to_jsonb(x)) into v from (
      select c.id cliente_id, c.cliente, case f.entity_kind when 'company' then 'Sociedad' when 'self_employed' then 'Autónomo' when 'person' then 'Particular' end tipo,
             nullif(btrim(f.fiscal_city), '') ciudad, nullif(btrim(f.fiscal_province), '') provincia, nullif(btrim(f.email), '') correo, nullif(btrim(f.phone), '') telefono,
             e.estado, e.cobro_al_mes, e.solo_renta, e.revisar por_revisar, c.responsable, c.lo_llevan
        from public.conta_crm_agente_clientes(p_cuenta) c
        left join public.conta_crm_cliente_estado e on e.account_id = p_cuenta and e.party_id = c.id
        left join lateral (select * from public.customer_fiscal cf where cf.account_id = p_cuenta and cf.party_id = c.id limit 1) f on true
       order by c.cliente, c.id limit c_tope) x;
  elsif p_lista = 'servicios' then
    -- Lo contratado que sigue de alta en las fechas pedidas (sin ellas, hoy).
    v_desde := coalesce(p_desde, p_hasta, v_hoy); v_hasta := coalesce(p_hasta, greatest(v_desde, v_hoy));
    select jsonb_agg(to_jsonb(x)) into v from (
      select l.party_id cliente_id, c.cliente, sv.nombre servicio, nullif(btrim(l.detalle), '') detalle, l.importe_propio importe,
             case l.periodo when 'anio' then 'año' else l.periodo end cada, l.desde, coalesce(l.baja_el, l.hasta) hasta, coalesce(nullif(btrim(co.trade_name), ''), nullif(btrim(co.legal_name), '')) empresa, c.responsable, c.lo_llevan
        from public.conta_linea l
        join public.conta_servicio sv on sv.id = l.servicio_id and sv.account_id = p_cuenta
        join public.conta_crm_agente_clientes(p_cuenta) c on c.id = l.party_id
        left join public.company co on co.id = l.company_id and co.account_id = p_cuenta
       where l.account_id = p_cuenta and l.tipo = 'cuota' and l.desde <= v_hasta
         and (l.baja_el is null or l.baja_el >= v_desde) and (l.hasta is null or l.hasta >= date_trunc('month', v_desde)::date)
       order by c.cliente, sv.nombre, l.id limit c_tope) x;
  elsif p_lista = 'tareas' then
    -- Con fechas, las que vencen o se hicieron en ellas; sin fechas, las abiertas y las hechas en los últimos 30 días.
    select jsonb_agg(to_jsonb(x)) into v from (
      select btrim(t.titulo) tarea, e.estado, (t.vence_at at time zone 'Europe/Madrid')::date vence,
             e.estado not in ('hecha', 'cancelada') and t.vence_at is not null and (t.vence_at at time zone 'Europe/Madrid')::date < v_hoy vencida,
             (t.hecha_at at time zone 'Europe/Madrid')::date hecha_el, (t.creado_at at time zone 'Europe/Madrid')::date creada_el, t.prioridad, t.area,
             g.nombre responsable, c.id cliente_id, c.cliente, c.lo_llevan, nullif(btrim(r.titulo), '') tramite, nullif(btrim(t.esperando_motivo), '') esperando
        from public.conta_crm_tarea t
        cross join lateral (select case when t.hecha_at is not null then 'hecha' else coalesce(t.estado, 'pendiente') end estado) e
        left join public.conta_crm_registro r on r.id = t.registro_id and r.account_id = p_cuenta
        left join public.conta_crm_agente_clientes(p_cuenta) c on c.id = coalesce(t.party_id, r.party_id)
        left join lateral (select btrim(p.nombre) nombre from public.conta_crm_personas(p_cuenta) p where p.user_id = t.responsable_id limit 1) g on true
       where t.account_id = p_cuenta and t.archivado_at is null
         and case when p_desde is null and p_hasta is null
                  then e.estado not in ('hecha', 'cancelada') or t.hecha_at >= now() - interval '30 days'
                  else coalesce((t.vence_at at time zone 'Europe/Madrid')::date between coalesce(p_desde, '-infinity') and coalesce(p_hasta, 'infinity'), false)
                    or coalesce((t.hecha_at at time zone 'Europe/Madrid')::date between coalesce(p_desde, '-infinity') and coalesce(p_hasta, 'infinity'), false) end
       order by t.vence_at nulls last, t.creado_at, t.id limit c_tope) x;
  elsif p_lista = 'tramites' then
    -- Con fechas, los abiertos o movidos en ellas; sin fechas, los abiertos y los cerrados en los últimos 90 días.
    select jsonb_agg(to_jsonb(x)) into v from (
      select coalesce(nullif(btrim(r.titulo), ''), 'Trámite') tramite, b.nombre tipo, s.nombre paso,
             case s.cierre when 'ganado' then 'terminado' when 'perdido' then 'cancelado' else 'abierto' end estado,
             (r.creado_at at time zone 'Europe/Madrid')::date abierto_el, (r.paso_desde at time zone 'Europe/Madrid')::date en_este_paso_desde,
             r.importe, g.nombre responsable, c.id cliente_id, c.cliente, c.lo_llevan
        from public.conta_crm_registro r
        left join public.conta_crm_embudo b on b.id = r.embudo_id and b.account_id = p_cuenta
        left join public.conta_crm_paso s on s.id = r.paso_id and s.account_id = p_cuenta
        left join lateral (select f.party_id from public.conta_crm_fuente f where f.account_id = p_cuenta and r.party_id is null and f.tipo || ':' || f.externo_id = r.externo_id limit 1) fu on true
        left join public.conta_crm_agente_clientes(p_cuenta) c on c.id = coalesce(r.party_id, fu.party_id)
        left join lateral (select btrim(p.nombre) nombre from public.conta_crm_personas(p_cuenta) p where p.user_id = r.responsable_id limit 1) g on true
       where r.account_id = p_cuenta and r.archivado_at is null and r.embudo_id is not null
         and case when p_desde is null and p_hasta is null then s.cierre is null or r.paso_desde >= now() - interval '90 days'
                  else (r.creado_at at time zone 'Europe/Madrid')::date between coalesce(p_desde, '-infinity') and coalesce(p_hasta, 'infinity')
                    or coalesce((r.paso_desde at time zone 'Europe/Madrid')::date between coalesce(p_desde, '-infinity') and coalesce(p_hasta, 'infinity'), false) end
       order by r.creado_at desc, r.id limit c_tope) x;
  elsif p_lista = 'obligaciones' then
    -- Los modelos que vencen desde «desde» (hoy) hasta «hasta» (30 días más), más los atrasados sin hacer. Hasta un año de una vez.
    v_desde := coalesce(p_desde, least(p_hasta, v_hoy), v_hoy); v_hasta := least(coalesce(p_hasta, v_desde + 30), v_desde + 366);
    select jsonb_agg(to_jsonb(x)) into v from (
      select c.id cliente_id, c.cliente, o.form_code modelo, o.ejercicio, o.periodo, o.presentacion fecha_limite, o.domiciliacion fecha_domiciliar, o.estado, o.atrasada,
             nullif(btrim(o.motivo), '') motivo, o.hecho_por_nombre hecho_por, c.responsable, c.lo_llevan
        from public.conta_crm_obligaciones_vencen(p_cuenta, array(select k.id from public.conta_crm_agente_clientes(p_cuenta) k), v_desde, v_hasta - v_desde) o
        join public.conta_crm_agente_clientes(p_cuenta) c on c.id = o.party_id
       order by o.presentacion nulls last, c.cliente, o.form_code limit c_tope) x;
  else raise exception 'Esa lista no existe.' using errcode = '22023';
  end if;
  return jsonb_build_object('filas', coalesce(v, '[]'), 'tope', c_tope, 'hoy', v_hoy);
end $$;

create or replace function public.conta_cobro_agente_lista(p_cuenta uuid, p_lista text, p_desde date default null, p_hasta date default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v jsonb; v_hoy date := public.conta_hoy(); v_desde date; v_hasta date; c_tope constant int := 5000;
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN4: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  if p_desde > p_hasta then raise exception 'La fecha de inicio va después de la de fin.' using errcode = '22023'; end if;
  -- Sin fechas, los últimos doce meses.
  v_hasta := coalesce(p_hasta, greatest(v_hoy, p_desde)); v_desde := coalesce(p_desde, (v_hasta - interval '12 months')::date);
  if p_lista = 'facturas' then
    select jsonb_agg(to_jsonb(x)) into v from (
      select i.number_text numero, i.issue_date fecha, case i.doc_type when 'rectificativa' then 'rectificativa' else 'factura' end tipo, i.status estado,
             i.base, i.tax iva, i.total, case when i.status = 'emitida' then k.pendiente end pendiente, k.vence vence_cobro, coalesce(nullif(btrim(co.trade_name), ''), nullif(btrim(co.legal_name), '')) empresa,
             i.party_id cliente_id, coalesce(c.cliente, btrim(p.name)) cliente, c.responsable, c.lo_llevan
        from public.customer_invoice i
        join public.company co on co.id = i.company_id and co.account_id = p_cuenta
        left join public.conta_factura_cobro k on k.invoice_id = i.id
        left join public.party p on p.id = i.party_id and p.account_id = p_cuenta
        left join public.conta_crm_agente_clientes(p_cuenta) c on c.id = i.party_id
       where i.account_id = p_cuenta and public._acc_empresa_ok(i.company_id) and i.status in ('emitida', 'anulada')
         and not i.import_repeated and i.import_mark is distinct from 'fuera' and i.issue_date between v_desde and v_hasta
       order by i.issue_date desc, i.id limit c_tope) x;
  elsif p_lista = 'recibos' then
    select jsonb_agg(to_jsonb(x)) into v from (
      select r.mes, r.estado, round(r.previsto_cent / 100.0, 2) previsto, round(r.cobrado_cent / 100.0, 2) cobrado, round(r.devuelto_cent / 100.0, 2) devuelto,
             r.cobrado_el, r.devuelto_el, nullif(btrim(r.motivo_devuelto), '') motivo_devuelto, coalesce(r.forma_pago, 'gocardless') forma_pago, coalesce(nullif(btrim(co.trade_name), ''), nullif(btrim(co.legal_name), '')) empresa,
             r.party_id cliente_id, coalesce(c.cliente, btrim(p.name)) cliente, c.responsable, c.lo_llevan
        from public.conta_recibo_control r
        join public.company co on co.id = r.company_id and co.account_id = p_cuenta
        left join public.party p on p.id = r.party_id and p.account_id = p_cuenta
        left join public.conta_crm_agente_clientes(p_cuenta) c on c.id = r.party_id
       where r.account_id = p_cuenta and public._acc_empresa_ok(r.company_id) and r.mes between to_char(v_desde, 'YYYY-MM') and to_char(v_hasta, 'YYYY-MM')
       order by r.mes desc, r.id limit c_tope) x;
  else raise exception 'Esa lista no existe.' using errcode = '22023';
  end if;
  return jsonb_build_object('filas', coalesce(v, '[]'), 'tope', c_tope, 'hoy', v_hoy, 'desde', v_desde, 'hasta', v_hasta);
end $$;

revoke all on function public.conta_crm_agente_gasto(uuid), public.conta_crm_agente_empezar(uuid, uuid, text, uuid, text), public.conta_crm_agente_terminar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_agente_gasto(uuid), public.conta_crm_agente_empezar(uuid, uuid, text, uuid, text), public.conta_crm_agente_terminar(uuid, jsonb) to service_role;
revoke all on function public.conta_crm_agente_estado(uuid), public.conta_crm_agente_clientes(uuid), public.conta_crm_agente_lista(uuid, text, date, date), public.conta_cobro_agente_lista(uuid, text, date, date) from public, anon;
grant execute on function public.conta_crm_agente_estado(uuid), public.conta_crm_agente_clientes(uuid), public.conta_crm_agente_lista(uuid, text, date, date), public.conta_cobro_agente_lista(uuid, text, date, date) to authenticated;

-- ── 4 · Encaje con los permisos (la puerta de la API), como las demás tandas ────────────────────────────────────────
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is null or to_regprocedure('public._acc_politica_poner(text)') is null then return; end if;
  perform public._acc_clasificar();
  for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso like 'conta\_crm\_agente\_%' loop
    perform public._acc_politica_poner(t);
  end loop;
end $$;

-- ── 5 · La prueba, en un solo despacho ────────────────────────────────────────────────────────────────────────
-- Julio, 22/12: probar «con la IA que Sumied ya tiene y un tope de 20 $», solo en el suyo. Es el único que ha encendido la conexión con la
-- IA (IAN1); si hubiera más de uno, no se enciende ninguno.
insert into public.conta_crm_agente_ajuste (account_id, activo, tope_usd)
select j.account_id, true, 20 from public.conta_conector_ajuste j
 where j.activo and (select count(*) from public.conta_conector_ajuste x where x.activo) = 1
on conflict (account_id) do nothing;
