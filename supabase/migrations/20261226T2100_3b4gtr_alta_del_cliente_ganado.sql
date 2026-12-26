-- supabase/migrations/20261226T2100_3b4gtr_alta_del_cliente_ganado.sql
-- cambia: public.conta_crm_presupuesto_preparar_lineas · prueba: supabase/staging/sql/20261226_3b4gtr_alta_del_cliente_ganado_prueba.sql
-- cambia: public.conta_crm_presupuesto · prueba: supabase/staging/sql/20261226_3b4gtr_alta_del_cliente_ganado_prueba.sql
--
-- EL ALTA DEL CLIENTE GANADO (Julio, 26/12: «Sí: paga y luego se identifica»). Al aceptar o pagar un presupuesto se dan de alta solos el
-- cliente, su identificación y sus tareas. La cuota se queda en espera: no existe para el cobro hasta que alguien del despacho da por buena la
-- identificación y el primer pago ha llegado.
--   1. conta_alta: una por presupuesto. Lleva lo que el cliente dice de sí mismo, lo que el despacho ha comprobado, el riesgo y hasta cuándo vale.
--   2. conta_alta_papel: cada documento de identidad o escritura. El fichero va al almacén privado «conta-identificacion».
--   3. Un disparador en conta_crm_presupuesto que lo arranca. Nunca frena una aceptación ni un pago: si algo falla, queda dicho en la ficha.
--   4. Lo que hace el cliente son funciones que solo puede llamar el servidor (la función de borde conta-identificacion).
--   5. Lo que hace el despacho pide ser administrador o encargado. El resto de la casa ve en qué paso está, no los documentos ni los datos.
--   6. conta_crm_presupuesto_preparar_lineas guarda además qué servicio de la tarifa es cada línea (tarifa_id). Los importes no cambian.
-- La ley que lo pide: 10/2010 (art. 2.1 m, 3, 4, 5, 7, 14 y 25) y su reglamento, RD 304/2014 (art. 6, 8 a 11 y 21).
-- No cobra nada, no manda nada a ningún cliente y no toca los presupuestos de antes: solo arranca con lo que se acepte o se pague desde ahora.
-- Nada en el camino del pedido. Regla 9: todo filtra por account_id.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2100_3b4gtr_alta_del_cliente_ganado.down.sql

select public._respaldar_funcion('public.conta_crm_presupuesto_preparar_lineas(uuid,uuid,text,jsonb,text)', '20261226T2100_3b4gtr_alta_del_cliente_ganado');

-- ── 1 · Las tablas ──
create table if not exists public.conta_alta (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  presupuesto_id uuid not null unique references public.conta_crm_presupuesto(id) on delete restrict,
  registro_id uuid references public.conta_crm_registro(id) on delete set null,
  party_id uuid not null references public.party(id) on delete restrict,
  cliente_nuevo boolean not null default false,
  estado text not null default 'esperando' check (estado in ('esperando', 'enviado', 'identificado', 'rechazado', 'cancelado')),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  caduca_at timestamptz not null default now() + interval '60 days',
  abierto_at timestamptz,
  datos jsonb check (jsonb_typeof(datos) = 'object'),
  enviado_at timestamptz,
  enviado_ip text,
  enviado_navegador text,
  se_le_pide text check (length(se_le_pide) <= 1000),
  comprobaciones jsonb not null default '{}'::jsonb check (jsonb_typeof(comprobaciones) = 'object'),
  riesgo text check (riesgo in ('bajo', 'normal', 'alto')),
  riesgo_porque text check (length(riesgo_porque) <= 1000),
  revisar_el date,
  decidido_at timestamptz,
  decidido_por uuid,
  decidido_por_nombre text,
  -- La identificación que ya valía: la de otra alta del mismo cliente.
  vale_la_de uuid references public.conta_alta(id) on delete set null,
  pagado_at timestamptz,
  tareas_id uuid references public.conta_crm_tarea(id) on delete set null,
  revisar_tarea_id uuid references public.conta_crm_tarea(id) on delete set null,
  -- Lo puesto en el cobro, línea a línea, y lo que ha quedado para ponerlo a mano. Nulo: la cuota sigue en espera.
  cuota jsonb check (jsonb_typeof(cuota) = 'array'),
  cuota_at timestamptz,
  cuota_fallo text,
  historia jsonb not null default '[]'::jsonb check (jsonb_typeof(historia) = 'array'),
  creado_at timestamptz not null default now(),
  constraint conta_alta_decidida check ((estado in ('identificado', 'rechazado')) = (decidido_at is not null)),
  constraint conta_alta_con_riesgo check (estado <> 'identificado' or (riesgo is not null and revisar_el is not null))
);
create index if not exists conta_alta_party_idx on public.conta_alta (party_id, creado_at desc);
create index if not exists conta_alta_cuenta_idx on public.conta_alta (account_id, estado);
create index if not exists conta_alta_registro_idx on public.conta_alta (registro_id);
comment on table public.conta_alta is 'Alta del cliente ganado: identificación (Ley 10/2010) y cuota en espera. Una por presupuesto aceptado o pagado. No se borra: la ley pide guardarla diez años.';

create table if not exists public.conta_alta_papel (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  alta_id uuid not null references public.conta_alta(id) on delete restrict,
  que text not null check (que in ('dni_delante', 'dni_detras', 'escrituras', 'titular', 'otro')),
  nombre text not null check (length(nombre) between 1 and 120),
  tipo text not null check (tipo in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif')),
  bytes bigint not null check (bytes between 1 and 15728640),
  ruta text not null unique,
  creado_at timestamptz not null default now(),
  subido_at timestamptz,
  quitado_at timestamptz,
  visto_at timestamptz,
  visto_por uuid
);
create index if not exists conta_alta_papel_alta_idx on public.conta_alta_papel (alta_id);
comment on table public.conta_alta_papel is 'Documentos con los que se identifica un cliente nuevo. subido_at nulo: ha pedido subirlo y no ha llegado.';

-- Nadie las lee directamente (llevan enlaces y datos de identidad): solo por sus funciones.
alter table public.conta_alta enable row level security;
alter table public.conta_alta_papel enable row level security;
revoke all on public.conta_alta, public.conta_alta_papel from public, anon, authenticated;
grant all on public.conta_alta, public.conta_alta_papel to service_role;

-- ── 2 · Piezas ──
-- Quien ve los documentos y decide: administrador o encargado de la cuenta, o administrador del CRM.
create or replace function public._conta_alta_puedo(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_cuenta is not null
     and (coalesce(public.current_user_is_admin_or_manager_of(p_cuenta), false) or coalesce(public._conta_crm_admin_de(p_cuenta), false))
$$;

create or replace function public._conta_alta_cuentas() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a), '{}') from unnest(public.current_user_account_ids()::uuid[]) a where public._conta_alta_puedo(a)
$$;

create or replace function public._conta_alta_apuntar(p_alta uuid, p_que text) returns void
language sql security definer set search_path = public as $$
  update public.conta_alta set historia = historia || jsonb_build_array(jsonb_build_object('at', now(), 'que', p_que, 'quien', case when auth.uid() is not null then public.conta_nombre_actor() end)) where id = p_alta
$$;

-- Lo que se repite de un presupuesto, línea a línea: a qué servicio de la tarifa corresponde, a cuánto y desde cuándo.
--   · modo «cuota»: Sumied la pone sola. «a_mano»: se dice por qué y la pone una persona en «Su tarifa».
--   · El importe va como la tarifa de la empresa (con el IVA dentro o sin él). «propio»: no es el de la tarifa general.
--   · El primer pago cubre el primer mes (o el primer año): la cuota empieza al mes (o al año) siguiente de p_mes.
create or replace function public._conta_alta_lineas(p_presupuesto uuid, p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  b public.conta_crm_presupuesto; v_con_iva boolean; v_iva numeric; x jsonb; r jsonb := '[]'; c record; v_n int; v_imp numeric; v_t public.conta_precio; v_mes date := date_trunc('month', p_mes)::date; v_desde date; v_porque text; v_party uuid;
begin
  select * into b from public.conta_crm_presupuesto where id = p_presupuesto;
  select coalesce(precios_con_iva, true), coalesce(iva_pct, 21) into v_con_iva, v_iva from public.conta_gestoria_ajustes where company_id = b.company_id;
  v_con_iva := coalesce(v_con_iva, true); v_iva := coalesce(v_iva, 21);
  select party_id into v_party from public.conta_alta where presupuesto_id = b.id;
  for x in select y from jsonb_array_elements(b.lineas) y where y ->> 'periodo' in ('mes', 'anio') loop
    v_desde := (v_mes + case x ->> 'periodo' when 'mes' then interval '1 month' else interval '12 months' end)::date;
    v_imp := (x ->> 'cantidad')::numeric * (x ->> 'precio_cent')::numeric / 100 * (1 - (x ->> 'descuento')::numeric / 100);
    if (x ->> 'con_iva')::boolean and not v_con_iva then v_imp := v_imp / (1 + (x ->> 'iva')::numeric / 100);
    elsif not (x ->> 'con_iva')::boolean and v_con_iva then v_imp := v_imp * (1 + (x ->> 'iva')::numeric / 100); end if;
    v_imp := round(v_imp, 2); v_porque := null;
    -- Por lo que se eligió de la tarifa. Un presupuesto de antes no lo lleva: por el nombre, si solo hay uno que se llame así.
    select q.servicio, q.nivel, q.paquete, q.forma, count(*) over () n into c from (
      select s.id servicio, null::uuid nivel, null::uuid paquete, s.forma, s.id id, s.nombre from public.conta_servicio s
       where s.company_id = b.company_id and s.activo and not exists (select 1 from public.conta_servicio_nivel n where n.servicio_id = s.id and n.activo)
      union all
      select s.id, n.id, null, s.forma, n.id, s.nombre || ' · ' || n.nombre from public.conta_servicio_nivel n join public.conta_servicio s on s.id = n.servicio_id
       where s.company_id = b.company_id and s.activo and n.activo
      union all
      select null, null, k.id, null, k.id, k.nombre from public.conta_paquete k where k.company_id = b.company_id and k.activo) q
     where case when x ->> 'tarifa_id' is not null then q.id::text = x ->> 'tarifa_id' else lower(btrim(q.nombre)) = lower(btrim(x ->> 'nombre')) end limit 1;
    v_n := coalesce(c.n, 0);
    v_t := null;
    if v_n = 1 then
      select p.* into v_t from public.conta_precio p
       where p.company_id = b.company_id and p.party_id is null and p.servicio_id is not distinct from c.servicio and p.nivel_id is not distinct from c.nivel and p.paquete_id is not distinct from c.paquete
         and p.desde <= v_desde and (p.hasta is null or p.hasta >= v_desde) order by p.desde desc limit 1;
    end if;
    if v_n = 0 then v_porque := 'No está en la tarifa.';
    elsif v_n > 1 then v_porque := 'Hay más de un servicio con ese nombre en la tarifa.';
    elsif c.forma in ('por_empleado', 'por_uso') or v_t.forma in ('por_trabajador', 'tramos', 'tramo_y_por_trabajador') then v_porque := 'Depende de cuántos trabajadores tenga: se cobra al darlos de alta.';
    elsif (x ->> 'iva')::numeric <> v_iva then v_porque := 'Lleva un IVA distinto del de tus cuotas.';
    elsif (select count(*) from jsonb_array_elements(b.lineas) o where o ->> 'periodo' in ('mes', 'anio')
             and coalesce(o ->> 'tarifa_id', lower(btrim(o ->> 'nombre'))) = coalesce(x ->> 'tarifa_id', lower(btrim(x ->> 'nombre')))) > 1 then v_porque := 'Está dos veces en el presupuesto.';
    elsif v_party is not null and (exists (select 1 from public.conta_linea l where l.party_id = v_party and l.company_id = b.company_id and l.tipo = 'cuota' and l.servicio_id = c.servicio and (l.hasta is null or l.hasta >= v_desde))
       or exists (select 1 from public.conta_cliente_paquete l where l.party_id = v_party and l.company_id = b.company_id and l.paquete_id = c.paquete and (l.hasta is null or l.hasta >= v_desde))) then v_porque := 'Este cliente ya lo tenía.';
    end if;
    r := r || jsonb_build_array(jsonb_build_object('nombre', x ->> 'nombre', 'periodo', x ->> 'periodo', 'importe', v_imp, 'con_iva', v_con_iva, 'desde', v_desde, 'modo', case when v_porque is null then 'cuota' else 'a_mano' end, 'porque', v_porque,
      'servicio_id', c.servicio, 'nivel_id', c.nivel, 'paquete_id', c.paquete, 'propio', v_t.forma is distinct from 'fijo' or v_t.periodo is distinct from (x ->> 'periodo') or round(v_t.importe, 2) is distinct from v_imp));
  end loop;
  return r;
end $$;

-- Las tareas del alta: la plantilla «Alta de cliente nuevo» del despacho, con lo que le hayan cambiado. Si no está, una tarea con lo mínimo.
-- Quedan esperando: el trabajo no empieza hasta que la identificación se da por buena.
create or replace function public._conta_alta_tareas(p_alta uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta; g public.conta_crm_registro; v_quien uuid; v_pl uuid; v_id uuid; v_nombre text;
begin
  select * into a from public.conta_alta where id = p_alta;
  select * into g from public.conta_crm_registro where id = a.registro_id;
  select coalesce(g.responsable_id, b.creado_por) into v_quien from public.conta_crm_presupuesto b where b.id = a.presupuesto_id;
  select name into v_nombre from public.party where id = a.party_id;
  select id into v_pl from public.conta_crm_tarea_plantilla where account_id = a.account_id and archivado_at is null and (lower(nombre) like 'alta de cliente%' or lower(titulo) like 'alta de cliente%')
   order by (lower(nombre) = 'alta de cliente nuevo') desc, (lower(titulo) like 'alta de cliente nuevo%') desc, id limit 1;
  if v_pl is not null then
    v_id := public.conta_crm_tarea_desde_plantilla(v_pl, jsonb_build_object('registro_id', a.registro_id, 'responsable_id', v_quien));
  else
    v_id := public.conta_crm_tarea_crear(a.account_id, jsonb_build_object('titulo', left('Alta de ' || v_nombre, 200), 'registro_id', a.registro_id, 'responsable_id', v_quien,
      'vence_at', (((now() at time zone 'Europe/Madrid')::date + 7) + time '18:00') at time zone 'Europe/Madrid',
      'puntos', jsonb_build_array('Firmar el encargo y el tratamiento de datos', 'Pedir el apoderamiento en Hacienda', 'Pedir la autorización en la Seguridad Social', 'Pedir la documentación a la asesoría anterior', 'Llamar para darle la bienvenida')));
  end if;
  with recursive t as (select v_id id union all select h.id from public.conta_crm_tarea h join t on h.padre_id = t.id)
  update public.conta_crm_tarea x set party_id = a.party_id,
         titulo = case when x.id = v_id and position(v_nombre in x.titulo) = 0 then left(x.titulo || ': ' || v_nombre, 200) else x.titulo end,
         estado = case when a.estado = 'identificado' then x.estado else 'esperando' end,
         esperando_motivo = case when a.estado = 'identificado' then x.esperando_motivo else 'Falta dar por buena su identificación' end
    from t where x.id = t.id;
  update public.conta_alta set tareas_id = v_id where id = a.id;
end $$;

-- Las tareas echan a andar (o se dejan). El plazo cuenta desde hoy, no desde que pagó.
create or replace function public._conta_alta_tareas_seguir(p_alta uuid, p_seguir boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta;
begin
  select * into a from public.conta_alta where id = p_alta;
  if a.tareas_id is null then return; end if;
  with recursive t as (select a.tareas_id id union all select h.id from public.conta_crm_tarea h join t on h.padre_id = t.id)
  update public.conta_crm_tarea x set estado = case when p_seguir then 'pendiente' else 'cancelada' end,
         vence_at = case when p_seguir then x.vence_at + (date_trunc('day', now()) - date_trunc('day', x.creado_at)) else x.vence_at end
    from t where x.id = t.id and x.estado not in ('hecha', 'cancelada') and (not p_seguir or x.estado = 'esperando');
end $$;

-- La cuota entra en el cobro. Solo con la identificación buena y el primer pago hecho, y una vez. Devuelve null si se ha puesto, o por qué no.
create or replace function public._conta_alta_cuota_poner(p_alta uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta; v_l jsonb; x jsonb; r jsonb := '[]'; v_id uuid; v_quien text; v_mes date; v_party text; v_puestas int := 0; v_fallo text;
begin
  select * into a from public.conta_alta where id = p_alta for update;
  if a.id is null or a.cuota_at is not null then return null; end if;
  if a.estado <> 'identificado' then return 'Falta dar por buena su identificación.'; end if;
  if a.pagado_at is null then return 'Falta el primer pago.'; end if;
  -- El mes que cubre el primer pago: aquel en el que ya están las dos cosas. No se cobra un mes en el que aún no se podía trabajar.
  v_mes := date_trunc('month', greatest(a.pagado_at, a.decidido_at) at time zone 'Europe/Madrid')::date;
  v_l := public._conta_alta_lineas(a.presupuesto_id, v_mes);
  if exists (select 1 from jsonb_array_elements(v_l) y where y ->> 'modo' = 'cuota') and not coalesce((select cambios_de_tarifa from public.conta_gestoria_ajustes where company_id = a.company_id), false) then
    v_fallo := 'En esta empresa los cambios de tarifa aún no están encendidos. Enciéndelos y vuelve a probar, o ponla a mano.';
    update public.conta_alta set cuota_fallo = v_fallo where id = a.id;
    return v_fallo;
  end if;
  v_quien := coalesce(a.decidido_por_nombre, 'Sumied');
  begin
    for x in select y from jsonb_array_elements(v_l) y loop
      v_id := null;
      if x ->> 'modo' = 'cuota' then
        if x ->> 'paquete_id' is not null then
          insert into public.conta_cliente_paquete (account_id, company_id, party_id, paquete_id, desde, created_by_name, updated_by_name)
          values (a.account_id, a.company_id, a.party_id, (x ->> 'paquete_id')::uuid, (x ->> 'desde')::date, v_quien, v_quien) returning id into v_id;
        else
          insert into public.conta_linea (account_id, company_id, party_id, servicio_id, nivel_id, tipo, origen, periodo, desde, created_by_name, updated_by_name)
          values (a.account_id, a.company_id, a.party_id, (x ->> 'servicio_id')::uuid, (x ->> 'nivel_id')::uuid, 'cuota', 'manual', x ->> 'periodo', (x ->> 'desde')::date, v_quien, v_quien) returning id into v_id;
        end if;
        if (x ->> 'propio')::boolean then
          -- Un precio suyo de antes para lo mismo deja de valer cuando empieza este.
          update public.conta_precio set hasta = ((x ->> 'desde')::date - interval '1 month')::date where company_id = a.company_id and party_id = a.party_id and servicio_id is not distinct from (x ->> 'servicio_id')::uuid
             and nivel_id is not distinct from (x ->> 'nivel_id')::uuid and paquete_id is not distinct from (x ->> 'paquete_id')::uuid and desde < (x ->> 'desde')::date and (hasta is null or hasta >= (x ->> 'desde')::date);
          perform public._conta_precio_insertar(a.account_id, a.company_id, (x ->> 'servicio_id')::uuid, (x ->> 'nivel_id')::uuid, (x ->> 'paquete_id')::uuid, a.party_id, 'fijo', x ->> 'periodo', (x ->> 'importe')::numeric, null, (x ->> 'desde')::date, null, null, v_quien);
        end if;
        v_puestas := v_puestas + 1;
      end if;
      r := r || jsonb_build_array(x || jsonb_build_object('id', v_id));
    end loop;
  exception when others then
    -- Todo o nada: lo de dentro del bloque se deshace.
    v_fallo := left(sqlerrm, 500);
  end;
  if v_fallo is not null then update public.conta_alta set cuota_fallo = v_fallo where id = a.id; return v_fallo; end if;
  update public.conta_alta set cuota = r, cuota_at = now(), cuota_fallo = null where id = a.id;
  if jsonb_array_length(r) > 0 then
    perform public._conta_alta_apuntar(a.id, case when v_puestas = 0 then 'La cuota hay que ponerla a mano' when v_puestas < jsonb_array_length(r) then 'Cuota puesta en parte: el resto, a mano' else 'Cuota puesta' end);
  end if;
  return null;
end $$;

-- ── 3 · Arranca con el presupuesto ──
create or replace function public._conta_alta_empezar(p_presupuesto uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b public.conta_crm_presupuesto; g public.conta_crm_registro; a public.conta_alta; v_party uuid; v_nuevo boolean := false; v_nif text; v_antes public.conta_alta; v_p public.party; v_quien text;
begin
  select * into b from public.conta_crm_presupuesto where id = p_presupuesto;
  select * into g from public.conta_crm_registro where id = b.registro_id;
  if b.id is null or g.id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_alta:' || g.id::text, 0));
  select * into a from public.conta_alta where presupuesto_id = b.id;
  if a.id is not null then
    if a.estado = 'cancelado' then
      update public.conta_alta set estado = 'esperando', caduca_at = now() + interval '60 days' where id = a.id;
      perform public._conta_alta_tareas(a.id);
    end if;
    return a.id;
  end if;

  -- El cliente: el que ya tiene la ficha, el que tiene su NIF, o uno nuevo.
  v_nif := public.party_nif(g.nif);
  select id into v_party from public.party where id = g.party_id and account_id = b.account_id and archived_at is null;
  if v_party is null and v_nif is not null then
    select * into v_p from public.party where account_id = b.account_id and tax_id = v_nif;
    if v_p.archived_at is null then v_party := v_p.id; end if;
  end if;
  if v_party is null then
    v_quien := (select public._conta_crm_persona_nombre(b.account_id, coalesce(g.responsable_id, b.creado_por)));
    insert into public.party (account_id, name, tax_id, source, created_by, created_by_name)
    values (b.account_id, g.titulo, case when v_p.id is null then v_nif end, 'crm', coalesce(g.responsable_id, b.creado_por), v_quien) returning id into v_party;
    insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, fuentes)
    values (v_party, b.account_id, 'activo', true, false, 'Alta por el presupuesto ' || b.referencia, 0) on conflict (party_id) do nothing;
    v_nuevo := true;
  end if;
  if g.party_id is distinct from v_party then update public.conta_crm_registro set party_id = v_party where id = g.id; end if;

  -- Si ya está identificado y no toca revisarlo, vale la que hay.
  select * into v_antes from public.conta_alta where party_id = v_party and account_id = b.account_id and estado = 'identificado' and vale_la_de is null and revisar_el > public.conta_hoy() order by decidido_at desc limit 1;
  insert into public.conta_alta (account_id, company_id, presupuesto_id, registro_id, party_id, cliente_nuevo, estado, vale_la_de, riesgo, riesgo_porque, revisar_el, decidido_at, decidido_por, decidido_por_nombre, historia)
  values (b.account_id, b.company_id, b.id, g.id, v_party, v_nuevo, case when v_antes.id is null then 'esperando' else 'identificado' end, v_antes.id, v_antes.riesgo, v_antes.riesgo_porque, v_antes.revisar_el, v_antes.decidido_at, v_antes.decidido_por, v_antes.decidido_por_nombre,
    jsonb_build_array(jsonb_build_object('at', now(), 'que', case when v_nuevo then 'Cliente creado por el presupuesto ' else 'Presupuesto aceptado por un cliente que ya estaba: ' end || b.referencia, 'quien', null))) returning * into a;
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto)
  values (b.account_id, v_party, 'sistema', case when v_nuevo then 'Dado de alta al aceptar el presupuesto ' else 'Ha aceptado el presupuesto ' end || b.referencia || ': ' || b.concepto || '.');
  -- Un trabajo de una sola vez no lleva tareas de alta; tampoco un cliente que ya estaba identificado.
  if v_antes.id is null and (jsonb_array_length(b.lineas) = 0 or exists (select 1 from jsonb_array_elements(b.lineas) x where x ->> 'periodo' in ('mes', 'anio'))) then
    perform public._conta_alta_tareas(a.id);
  end if;
  return a.id;
end $$;

create or replace function public._conta_alta_al_presupuesto() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_antes text := current_setting('conta_crm.origen', true); v_id uuid; v_fallo text; a public.conta_alta;
begin
  begin
    perform set_config('conta_crm.origen', 'automatizacion', true);
    if new.estado = 'pagado' and old.estado is distinct from 'pagado' and old.estado <> 'anulado' then
      v_id := public._conta_alta_empezar(new.id);
      update public.conta_alta set pagado_at = coalesce(pagado_at, new.pagado_at, now()) where id = v_id;
      perform public._conta_alta_apuntar(v_id, 'Primer pago recibido');
      perform public._conta_alta_cuota_poner(v_id);
    elsif new.estado = 'enviado' and new.aceptado_at is not null and old.aceptado_at is null then
      v_id := public._conta_alta_empezar(new.id);
    elsif new.aceptado_at is null and old.aceptado_at is not null and new.estado <> 'pagado' then
      -- Se ha echado atrás antes de pagar: lo del alta se deja, y el cliente queda en la lista por si vuelve.
      select * into a from public.conta_alta where presupuesto_id = new.id and pagado_at is null and estado in ('esperando', 'enviado') for update;
      if a.id is not null then
        update public.conta_alta set estado = 'cancelado' where id = a.id;
        perform public._conta_alta_tareas_seguir(a.id, false);
        update public.conta_crm_tarea set estado = 'cancelada' where id = a.revisar_tarea_id and estado not in ('hecha', 'cancelada');
      end if;
    end if;
  exception when others then
    -- El pago y la aceptación ya están hechos: un fallo del alta no los para, pero se dice en la ficha.
    v_fallo := sqlerrm;
  end;
  if v_fallo is not null then
    begin
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
      values (new.account_id, new.registro_id, 'sistema', jsonb_build_object('presupuesto', new.id, 'texto', 'No se ha podido dar de alta al cliente solo: ' || v_fallo), 'presupuesto');
    exception when others then null;
    end;
  end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  return null;
end $$;
drop trigger if exists conta_alta_al_presupuesto on public.conta_crm_presupuesto;
create trigger conta_alta_al_presupuesto after update of estado, aceptado_at on public.conta_crm_presupuesto
  for each row when (old.estado is distinct from new.estado or old.aceptado_at is distinct from new.aceptado_at) execute function public._conta_alta_al_presupuesto();

-- ── 4 · El cliente ──
-- Desde la página del presupuesto ya aceptado o pagado: el enlace para identificarse, o null si no hace falta.
create or replace function public.conta_alta_enlace_de(p_token text) returns text
language sql stable security definer set search_path = public as $$
  select a.token from public.conta_enlace_pago e join public.conta_alta a on a.presupuesto_id = e.presupuesto_id
   where p_token ~ '^[0-9a-f]{64}$' and e.token = p_token and a.estado = 'esperando' and a.caduca_at > now()
$$;

-- La puerta. No devuelve nada de lo que el cliente haya escrito antes: el enlace puede acabar en otras manos.
create or replace function public.conta_alta_entrar(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta; co public.company; v_marca jsonb; t public.treasury_account;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into a from public.conta_alta where token = p_token for update;
  if a.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = a.company_id;
  v_marca := jsonb_build_object('despacho', coalesce(nullif(btrim(co.trade_name), ''), co.legal_name), 'color', co.color);
  if a.estado = 'enviado' then return v_marca || jsonb_build_object('estado', 'enviado', 'enviado_at', a.enviado_at); end if;
  if a.estado = 'identificado' then return v_marca || jsonb_build_object('estado', 'hecho'); end if;
  if a.estado <> 'esperando' or a.caduca_at <= now() then return v_marca || jsonb_build_object('estado', 'caducado'); end if;
  if a.abierto_at is null then update public.conta_alta set abierto_at = now() where id = a.id; end if;
  select * into t from public.treasury_account where company_id = a.company_id and is_active and kind = 'bank' order by created_at limit 1;
  return v_marca || jsonb_build_object('estado', 'dentro', 'alta', a.id, 'se_le_pide', a.se_le_pide, 'ya_envio', a.datos is not null, 'caduca_at', a.caduca_at,
    -- La cuenta del banco solo se pide a un cliente nuevo que aún no la ha dado, y solo si algo se repite.
    'pide_cuenta', a.cliente_nuevo and not exists (select 1 from public.customer_fiscal f where f.party_id = a.party_id and f.iban is not null)
      and exists (select 1 from public.conta_crm_presupuesto b, jsonb_array_elements(b.lineas) x where b.id = a.presupuesto_id and x ->> 'periodo' in ('mes', 'anio')),
    'acreedor', jsonb_build_object('nombre', co.legal_name, 'identificador', public._pc01e3_identificador_acreedor(co.tax_id, t.sepa_suffix)),
    'papeles', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'que', p.que, 'nombre', p.nombre, 'bytes', p.bytes, 'visto', p.visto_at is not null) order by p.creado_at, p.id), '[]')
                  from public.conta_alta_papel p where p.alta_id = a.id and p.subido_at is not null and p.quitado_at is null));
end $$;

create or replace function public._conta_alta_viva(p_alta uuid) returns public.conta_alta
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta;
begin
  select * into a from public.conta_alta where id = p_alta for update;
  if a.id is null or a.estado <> 'esperando' or a.caduca_at <= now() then raise exception 'Este enlace ya no admite cambios. Si falta algo, pregunta a quien te lo mandó.' using errcode = '22023'; end if;
  return a;
end $$;

create or replace function public.conta_alta_papel_pedir(p_alta uuid, p_que text, p_nombre text, p_tipo text, p_bytes bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta := public._conta_alta_viva(p_alta); v_id uuid := gen_random_uuid(); v_ruta text;
begin
  if (select count(*) from public.conta_alta_papel where alta_id = a.id and quitado_at is null) >= 30 then raise exception 'Ya hay 30 documentos. Quita alguno que sobre.' using errcode = '53400'; end if;
  v_ruta := a.account_id || '/' || a.id || '/' || v_id || case p_tipo when 'application/pdf' then '.pdf' when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' else '.heic' end;
  insert into public.conta_alta_papel (id, account_id, alta_id, que, nombre, tipo, bytes, ruta) values (v_id, a.account_id, a.id, p_que, p_nombre, p_tipo, p_bytes, v_ruta);
  return jsonb_build_object('id', v_id, 'ruta', v_ruta);
end $$;

create or replace function public.conta_alta_papel_de(p_alta uuid, p_papel uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'ruta', ruta, 'subido', subido_at is not null) from public.conta_alta_papel where id = p_papel and alta_id = p_alta and quitado_at is null
$$;

create or replace function public.conta_alta_papel_subido(p_alta uuid, p_papel uuid, p_tipo text, p_bytes bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_alta_viva(p_alta);
  update public.conta_alta_papel set subido_at = coalesce(subido_at, now()), tipo = p_tipo, bytes = p_bytes where id = p_papel and alta_id = p_alta and quitado_at is null;
  if not found then raise exception 'Ese documento ya no está. Súbelo otra vez.' using errcode = 'P0002'; end if;
end $$;

-- Quitar uno subido por error. Lo que el despacho ya ha abierto es parte del expediente y no se quita.
create or replace function public.conta_alta_papel_quitar(p_alta uuid, p_papel uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_ruta text;
begin
  perform public._conta_alta_viva(p_alta);
  update public.conta_alta_papel set quitado_at = now() where id = p_papel and alta_id = p_alta and quitado_at is null and visto_at is null returning ruta into v_ruta;
  if v_ruta is null and exists (select 1 from public.conta_alta_papel where id = p_papel and alta_id = p_alta and visto_at is not null) then raise exception 'Tu asesoría ya ha abierto ese documento y no se puede quitar.' using errcode = '22023'; end if;
  return v_ruta;
end $$;

-- El cliente lo manda. La función de borde ya lo ha leído y limpiado; aquí se vuelve a mirar lo imprescindible.
create or replace function public.conta_alta_enviar(p_alta uuid, p_datos jsonb, p_iban text, p_acepta_recibos boolean, p_ip text, p_navegador text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta := public._conta_alta_viva(p_alta); v_nif text; v_iban text; v_nombre text; v_firma text; v_token text; v_quien uuid; v_id uuid; v_otro boolean := false; g public.conta_crm_registro; v_antes text := current_setting('conta_crm.origen', true); v_h text := current_setting('request.headers', true);
begin
  -- Se le pidió algo más: contesta y añade documentos sin volver a escribirlo todo. Vale lo que ya mandó.
  if a.datos is not null and nullif(btrim(p_datos ->> 'respuesta'), '') is not null then p_datos := a.datos || jsonb_build_object('respuesta', left(btrim(p_datos ->> 'respuesta'), 1000)); end if;
  if jsonb_typeof(p_datos) is distinct from 'object' or p_datos ->> 'tipo' not in ('persona', 'empresa') or p_datos ->> 'tipo' is null then raise exception 'Faltan tus datos.' using errcode = '22023'; end if;
  v_nombre := left(nullif(btrim(p_datos ->> 'nombre'), ''), 200); v_nif := public.party_nif(p_datos ->> 'nif'); v_firma := case p_datos ->> 'tipo' when 'empresa' then p_datos #>> '{representante,nombre}' else v_nombre end;
  if v_nombre is null or v_nif is null then raise exception 'Faltan el nombre y el NIF.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_alta_papel where alta_id = a.id and que = 'dni_delante' and subido_at is not null and quitado_at is null) then raise exception 'Falta la foto de tu documento de identidad.' using errcode = '22023'; end if;
  if p_datos ->> 'tipo' = 'empresa' and not exists (select 1 from public.conta_alta_papel where alta_id = a.id and que = 'escrituras' and subido_at is not null and quitado_at is null) then raise exception 'Faltan las escrituras de la empresa.' using errcode = '22023'; end if;
  perform set_config('conta_crm.origen', 'automatizacion', true);

  -- El NIF y el nombre legal, a su ficha si es nuevo. Si ese NIF ya es de otro cliente, no se toca nada y se avisa a quien lo revisa.
  if exists (select 1 from public.party where account_id = a.account_id and tax_id = v_nif and id <> a.party_id) then v_otro := true;
  elsif a.cliente_nuevo then update public.party set tax_id = v_nif, name = v_nombre where id = a.party_id; end if;

  -- La cuenta para los recibos: un mandato firmado, igual que el del enlace del mandato. No cobra nada: aún no hay cuota.
  v_iban := public._pc01e2_iban(regexp_replace(coalesce(p_iban, ''), '[-.]', '', 'g'));
  if v_iban is not null and a.cliente_nuevo and not exists (select 1 from public.customer_fiscal where party_id = a.party_id and iban is not null) then
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.conta_mandato (account_id, company_id, party_id, ref, token, expires_at, created_by_name) values (a.account_id, a.company_id, a.party_id, public._pc01e3_ref_mandato(a.company_id), v_token, now() + interval '1 hour', 'Sumied');
    perform set_config('request.headers', jsonb_build_object('x-forwarded-for', p_ip, 'user-agent', p_navegador)::text, true);
    perform public.conta_mandato_firmar(v_token, v_firma, coalesce(p_datos #>> '{representante,nif}', v_nif), v_iban, p_acepta_recibos);
    perform set_config('request.headers', coalesce(v_h, ''), true);
  end if;

  update public.conta_alta set datos = p_datos || jsonb_build_object('nif_de_otro', v_otro, 'iban_final', right(v_iban, 4)), estado = 'enviado', enviado_at = now(), enviado_ip = left(p_ip, 64), enviado_navegador = left(p_navegador, 300) where id = a.id;
  perform public._conta_alta_apuntar(a.id, 'El cliente ha mandado sus datos');

  -- La tarea de revisarlo, para quien lo lleva. Sin ningún dato de identidad en ella.
  select * into g from public.conta_crm_registro where id = a.registro_id;
  select coalesce(g.responsable_id, b.creado_por) into v_quien from public.conta_crm_presupuesto b where b.id = a.presupuesto_id;
  select name into v_nombre from public.party where id = a.party_id;
  if a.revisar_tarea_id is not null and exists (select 1 from public.conta_crm_tarea where id = a.revisar_tarea_id) then
    update public.conta_crm_tarea set estado = 'pendiente', vence_at = (((now() at time zone 'Europe/Madrid')::date + 1) + time '18:00') at time zone 'Europe/Madrid' where id = a.revisar_tarea_id;
  else
    v_id := public.conta_crm_tarea_crear(a.account_id, jsonb_build_object('titulo', left('Revisar la identificación de ' || v_nombre, 200), 'registro_id', a.registro_id, 'responsable_id', v_quien, 'prioridad', 3,
      'detalle', 'Ha mandado sus datos y sus documentos. Se revisan en su ficha de cliente. Hasta que se den por buenos no empieza su cuota.', 'vence_at', (((now() at time zone 'Europe/Madrid')::date + 1) + time '18:00') at time zone 'Europe/Madrid'));
    update public.conta_crm_tarea set party_id = a.party_id where id = v_id;
    update public.conta_alta set revisar_tarea_id = v_id where id = a.id;
  end if;
  if v_quien is not null and g.id is not null then perform public._conta_crm_avisar(a.account_id, v_quien, v_nombre || ' ha mandado su identificación. Está por revisar.', 'registro', g.id, g.id); end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  return jsonb_build_object('estado', 'enviado', 'enviado_at', now());
end $$;

-- ── 5 · El despacho ──
create or replace function public._conta_alta_suya(p_alta uuid) returns public.conta_alta
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta;
begin
  select * into a from public.conta_alta where id = p_alta for update;
  if a.id is null or not public._conta_alta_puedo(a.account_id) or not public._acc_empresa_ok(a.company_id) then raise exception 'La identificación de un cliente la revisa un administrador o un encargado.' using errcode = '42501'; end if;
  return a;
end $$;

-- Las altas de un cliente, la última primero. Los datos y los documentos, solo para quien puede revisarlos.
create or replace function public.conta_alta_de_cliente(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_puedo boolean := public._conta_alta_puedo(p_cuenta);
begin
  if auth.uid() is null or not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then raise exception 'Esta cuenta no es tuya.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'estado', a.estado, 'puedo', v_puedo and public._acc_empresa_ok(a.company_id), 'cliente_nuevo', a.cliente_nuevo, 'empresa', coalesce(nullif(btrim(c.trade_name), ''), c.legal_name),
      'presupuesto', jsonb_build_object('referencia', b.referencia, 'concepto', b.concepto, 'importe_cent', b.importe_cent, 'pagado_cent', b.pagado_cent, 'metodo', b.metodo, 'aceptado_at', b.aceptado_at),
      'pagado_at', a.pagado_at, 'enviado_at', a.enviado_at, 'abierto_at', a.abierto_at, 'caduca_at', a.caduca_at, 'decidido_at', a.decidido_at, 'decidido_por', a.decidido_por_nombre, 'se_le_pide', a.se_le_pide,
      'vale_la_de', a.vale_la_de is not null, 'revisar_el', a.revisar_el, 'cuota_at', a.cuota_at, 'cuota_fallo', a.cuota_fallo,
      'cuota', coalesce(a.cuota, public._conta_alta_lineas(a.presupuesto_id, (greatest(now(), a.pagado_at) at time zone 'Europe/Madrid')::date)),
      'tareas', case when a.tareas_id is not null then (with recursive t as (select a.tareas_id id union all select h.id from public.conta_crm_tarea h join t on h.padre_id = t.id)
                  select jsonb_build_object('id', a.tareas_id, 'titulo', (select titulo from public.conta_crm_tarea where id = a.tareas_id), 'total', count(*), 'hechas', count(*) filter (where x.hecha_at is not null)) from t join public.conta_crm_tarea x on x.id = t.id
                   where x.id <> a.tareas_id or not exists (select 1 from public.conta_crm_tarea h where h.padre_id = a.tareas_id)) end)
    || case when v_puedo and public._acc_empresa_ok(a.company_id) then jsonb_build_object('token', a.token, 'datos', a.datos, 'comprobaciones', a.comprobaciones, 'riesgo', a.riesgo, 'riesgo_porque', a.riesgo_porque, 'historia', a.historia, 'correo', g.correo,
         'papeles', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'que', p.que, 'nombre', p.nombre, 'tipo', p.tipo, 'bytes', p.bytes, 'ruta', p.ruta, 'subido_at', p.subido_at) order by p.creado_at, p.id), '[]')
                       from public.conta_alta_papel p where p.alta_id = a.id and p.subido_at is not null and p.quitado_at is null)) else '{}'::jsonb end
    order by a.creado_at desc), '[]')
    from public.conta_alta a join public.conta_crm_presupuesto b on b.id = a.presupuesto_id join public.company c on c.id = a.company_id left join public.conta_crm_registro g on g.id = a.registro_id
   where a.account_id = p_cuenta and a.party_id = p_party and a.estado <> 'cancelado');
end $$;

-- Queda apuntado quién ha abierto cada documento de identidad.
create or replace function public.conta_alta_papel_visto(p_papel uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.conta_alta_papel;
begin
  select * into p from public.conta_alta_papel where id = p_papel;
  perform public._conta_alta_suya(p.alta_id);
  if p.visto_at is null then update public.conta_alta_papel set visto_at = now(), visto_por = auth.uid() where id = p.id; end if;
  perform public._conta_alta_apuntar(p.alta_id, 'Ha abierto «' || p.nombre || '»');
end $$;

-- Lo que se mira fuera de Sumied: el registro de titularidades reales y las listas de sanciones. Se apunta el resultado, con quién y cuándo.
create or replace function public.conta_alta_comprobar(p_alta uuid, p_cual text, p_resultado text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta := public._conta_alta_suya(p_alta); v text := left(nullif(btrim(coalesce(p_resultado, '')), ''), 500);
begin
  if p_cual is null or p_cual not in ('titulares', 'sanciones') then raise exception 'Esa comprobación no existe.' using errcode = '22023'; end if;
  if v is null then raise exception 'Escribe qué has encontrado.' using errcode = '22023'; end if;
  if a.estado <> 'enviado' then raise exception 'Ahora no hay nada que comprobar.' using errcode = '22023'; end if;
  update public.conta_alta set comprobaciones = comprobaciones || jsonb_build_object(p_cual, jsonb_build_object('resultado', v, 'at', now(), 'quien', public.conta_nombre_actor())) where id = a.id;
  perform public._conta_alta_apuntar(a.id, case p_cual when 'titulares' then 'Registro de titularidades reales' else 'Listas de sanciones' end || ': ' || v);
end $$;

-- identificar: { riesgo, porque, revisar_el } · pedir: { que } · no_seguir: { porque }.
create or replace function public.conta_alta_decidir(p_alta uuid, p_que text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.conta_alta := public._conta_alta_suya(p_alta); v_riesgo text := p_datos ->> 'riesgo'; v_porque text := left(nullif(btrim(coalesce(p_datos ->> 'porque', '')), ''), 1000); v_el date; v_hoy date := public.conta_hoy(); v_quien text := public.conta_nombre_actor();
  v_nombre text; v_no text; v_pide text; v_id uuid; v_cuota jsonb; v_ps int; v_mano int;
begin
  select name into v_nombre from public.party where id = a.party_id;
  if p_que = 'identificar' then
    if a.estado <> 'enviado' then raise exception 'Solo se da por buena una identificación que el cliente haya mandado.' using errcode = '22023'; end if;
    if v_riesgo is null or v_riesgo not in ('bajo', 'normal', 'alto') then raise exception 'Elige el riesgo.' using errcode = '22023'; end if;
    if v_porque is null then raise exception 'Escribe por qué ese riesgo: la ley pide que quede por escrito.' using errcode = '22023'; end if;
    v_el := nullif(p_datos ->> 'revisar_el', '')::date;
    if v_el is null or v_el <= v_hoy then raise exception 'Di cuándo hay que volver a revisarlo.' using errcode = '22023'; end if;
    if v_riesgo = 'alto' and v_el > (v_hoy + interval '1 year')::date then raise exception 'Con riesgo alto se revisa al menos una vez al año.' using errcode = '22023'; end if;
    if not (a.comprobaciones ? 'sanciones') then raise exception 'Falta apuntar si está en las listas de sanciones.' using errcode = '22023'; end if;
    if a.datos ->> 'tipo' = 'empresa' and not (a.comprobaciones ? 'titulares') then raise exception 'Falta apuntar lo que dice el registro de titularidades reales.' using errcode = '22023'; end if;
    if exists (select 1 from public.party where account_id = a.account_id and tax_id = public.party_nif(a.datos ->> 'nif') and id <> a.party_id) then
      raise exception 'Ese NIF ya es de otro cliente. Únelos antes de darlo por identificado.' using errcode = '22023'; end if;
    update public.conta_alta set estado = 'identificado', riesgo = v_riesgo, riesgo_porque = v_porque, revisar_el = v_el, decidido_at = now(), decidido_por = auth.uid(), decidido_por_nombre = v_quien, se_le_pide = null where id = a.id;
    perform public._conta_alta_apuntar(a.id, 'Identificado, con riesgo ' || v_riesgo);
    perform public._conta_alta_tareas_seguir(a.id, true);
    v_no := public._conta_alta_cuota_poner(a.id);
    -- Volver a mirarlo: una tarea para ese día.
    v_id := public.conta_crm_tarea_crear(a.account_id, jsonb_build_object('titulo', left('Volver a revisar la identificación de ' || v_nombre, 200), 'responsable_id', auth.uid(), 'vence_at', (v_el + time '12:00') at time zone 'Europe/Madrid'));
    update public.conta_crm_tarea set party_id = a.party_id where id = v_id;
  elsif p_que = 'pedir' then
    v_pide := left(nullif(btrim(coalesce(p_datos ->> 'que', '')), ''), 1000);
    if a.estado <> 'enviado' then raise exception 'Aún no ha mandado nada.' using errcode = '22023'; end if;
    if v_pide is null then raise exception 'Escribe qué le falta.' using errcode = '22023'; end if;
    update public.conta_alta set estado = 'esperando', se_le_pide = v_pide, caduca_at = greatest(caduca_at, now() + interval '30 days') where id = a.id;
    perform public._conta_alta_apuntar(a.id, 'Se le ha pedido: ' || v_pide);
  elsif p_que = 'no_seguir' then
    if a.estado not in ('esperando', 'enviado') then raise exception 'Esta identificación ya está decidida.' using errcode = '22023'; end if;
    if v_porque is null then raise exception 'Escribe por qué no se sigue: la ley pide que quede por escrito.' using errcode = '22023'; end if;
    update public.conta_alta set estado = 'rechazado', riesgo_porque = v_porque, decidido_at = now(), decidido_por = auth.uid(), decidido_por_nombre = v_quien where id = a.id;
    perform public._conta_alta_apuntar(a.id, 'No se sigue: ' || v_porque);
    perform public._conta_alta_tareas_seguir(a.id, false);
    if a.pagado_at is not null then
      v_id := public.conta_crm_tarea_crear(a.account_id, jsonb_build_object('titulo', left('Decidir si se devuelve el primer pago de ' || v_nombre, 200), 'registro_id', a.registro_id, 'responsable_id', auth.uid(), 'prioridad', 3,
        'vence_at', (((now() at time zone 'Europe/Madrid')::date + 1) + time '18:00') at time zone 'Europe/Madrid'));
      update public.conta_crm_tarea set party_id = a.party_id where id = v_id;
    end if;
  else raise exception 'No se sabe qué hacer con eso.' using errcode = '22023';
  end if;
  update public.conta_crm_tarea set estado = 'hecha' where id = a.revisar_tarea_id and estado not in ('hecha', 'cancelada');
  select cuota into v_cuota from public.conta_alta where id = a.id;
  select count(*) filter (where x ->> 'modo' = 'cuota'), count(*) filter (where x ->> 'modo' = 'a_mano') into v_ps, v_mano from jsonb_array_elements(coalesce(v_cuota, '[]')) x;
  return jsonb_build_object('cuota_en_espera', v_no, 'frase', case p_que
    when 'pedir' then 'Apuntado. Mándale el enlace para que complete lo que falta.'
    when 'no_seguir' then v_nombre || ' no sigue adelante. ' || case when a.pagado_at is not null then 'Te hemos puesto una tarea para decidir si se devuelve el pago.' else 'No había pagado nada.' end
    else v_nombre || ' está identificado. ' || case when v_no is not null then 'La cuota sigue en espera. ' || v_no
      when v_ps = 0 and v_mano = 0 then 'No tiene cuota que poner.' when v_ps = 0 then 'La cuota hay que ponerla a mano.'
      else 'Su cuota empieza en ' || public._conta_gestoria_mes((select min((x ->> 'desde')::date) from jsonb_array_elements(v_cuota) x where x ->> 'modo' = 'cuota')) || '.' || case when v_mano > 0 then ' Queda algo por poner a mano.' else '' end end end);
end $$;

-- Volver a probar la cuota que se quedó en espera por la tarifa.
create or replace function public.conta_alta_cuota(p_alta uuid, p_a_mano boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta := public._conta_alta_suya(p_alta); v text;
begin
  -- Una persona dice que ya la ha puesto ella en «Su tarifa»: Sumied deja de avisar y ya no la pondrá.
  if p_a_mano then
    if a.estado <> 'identificado' then raise exception 'Falta dar por buena su identificación.' using errcode = '22023'; end if;
    update public.conta_alta set cuota_at = coalesce(cuota_at, now()), cuota_fallo = null, cuota = (
      select coalesce(jsonb_agg(case when a.cuota_at is null or y ->> 'modo' = 'a_mano' then y || jsonb_build_object('modo', 'puesta', 'porque', null) else y end order by n), '[]')
        from jsonb_array_elements(coalesce(case when a.cuota_at is not null then a.cuota end, public._conta_alta_lineas(a.presupuesto_id, date_trunc('month', now() at time zone 'Europe/Madrid')::date))) with ordinality q(y, n))
     where id = a.id;
    perform public._conta_alta_apuntar(a.id, 'Cuota puesta a mano');
    return jsonb_build_object('frase', 'Apuntado: la cuota ya está puesta.');
  end if;
  v := public._conta_alta_cuota_poner(a.id);
  if v is not null then raise exception '%', v using errcode = '22023'; end if;
  return jsonb_build_object('frase', 'Cuota puesta.');
end $$;

-- Un enlace nuevo: el de antes deja de valer.
create or replace function public.conta_alta_enlace_nuevo(p_alta uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a public.conta_alta := public._conta_alta_suya(p_alta); v text := replace(gen_random_uuid()::text, '-', '');
begin
  if a.estado <> 'esperando' then raise exception 'Ahora no le hace falta un enlace.' using errcode = '22023'; end if;
  update public.conta_alta set token = v, caduca_at = now() + interval '60 days' where id = a.id;
  perform public._conta_alta_apuntar(a.id, 'Enlace nuevo');
  return v;
end $$;

-- ── 6 · Cada línea del presupuesto recuerda de qué servicio de la tarifa sale ──
create or replace function public.conta_crm_presupuesto_preparar_lineas(p_registro uuid, p_empresa uuid, p_concepto text, p_lineas jsonb, p_forma text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare x jsonb; r jsonb; v_l jsonb := '[]'; v_total bigint; v_n text;
begin
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) not between 1 and 30 then raise exception 'Un presupuesto lleva de 1 a 30 líneas.' using errcode = '22023'; end if;
  for x in select y from jsonb_array_elements(p_lineas) y loop
    v_n := btrim(coalesce(x ->> 'nombre', ''));
    if length(v_n) not between 1 and 200 then raise exception 'A una línea le falta qué es.' using errcode = '22023'; end if;
    if length(coalesce(x ->> 'detalle', '')) > 500 then raise exception 'La explicación de «%» es demasiado larga.', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'cantidad', '') !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' or (x ->> 'cantidad')::numeric = 0 then raise exception 'Revisa la cantidad de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'precio_cent', '') !~ '^[0-9]{1,8}$' then raise exception 'Pon el precio de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'descuento', '0') !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' or coalesce(x ->> 'descuento', '0')::numeric > 100 then raise exception 'El descuento de «%» va de 0 a 100.', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'iva', '21') not in ('0', '4', '10', '21') then raise exception 'Revisa el IVA de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'periodo', 'vez') not in ('vez', 'mes', 'anio') then raise exception 'Di si «%» es al mes, al año o una vez.', v_n using errcode = '22023'; end if;
    v_l := v_l || jsonb_build_array(jsonb_build_object('nombre', v_n, 'detalle', nullif(btrim(coalesce(x ->> 'detalle', '')), ''), 'cantidad', (x ->> 'cantidad')::numeric, 'precio_cent', (x ->> 'precio_cent')::int,
             'con_iva', coalesce((x ->> 'con_iva')::boolean, false), 'iva', coalesce(x ->> 'iva', '21')::int, 'descuento', coalesce(x ->> 'descuento', '0')::numeric, 'periodo', coalesce(x ->> 'periodo', 'vez'))
           || case when x ->> 'tarifa_id' ~ '^[0-9a-f-]{36}$' then jsonb_build_object('tarifa_id', x ->> 'tarifa_id') else '{}'::jsonb end);
  end loop;
  v_total := public._emb9_total(v_l);
  if v_total not between 50 and 10000000 then raise exception 'El total va de 0,50 € a 100.000 €.' using errcode = '22023'; end if;
  -- Quién puede, de qué ficha y con qué empresa lo mira ella.
  r := public.conta_crm_presupuesto_preparar(p_registro, p_empresa, p_concepto, v_total::int, p_forma);
  update public.conta_crm_presupuesto set lineas = v_l where id = (r ->> 'id')::uuid;
  return r || jsonb_build_object('importe_cent', v_total);
end $function$;

-- ── 7 · Quién llama a qué ──
revoke all on function public._conta_alta_puedo(uuid), public._conta_alta_cuentas(), public._conta_alta_apuntar(uuid, text), public._conta_alta_lineas(uuid, date), public._conta_alta_tareas(uuid), public._conta_alta_tareas_seguir(uuid, boolean),
  public._conta_alta_cuota_poner(uuid), public._conta_alta_empezar(uuid), public._conta_alta_al_presupuesto(), public._conta_alta_viva(uuid), public._conta_alta_suya(uuid),
  public.conta_alta_entrar(text), public.conta_alta_enviar(uuid, jsonb, text, boolean, text, text), public.conta_alta_papel_pedir(uuid, text, text, text, bigint), public.conta_alta_papel_de(uuid, uuid),
  public.conta_alta_papel_subido(uuid, uuid, text, bigint), public.conta_alta_papel_quitar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_alta_entrar(text), public.conta_alta_enviar(uuid, jsonb, text, boolean, text, text), public.conta_alta_papel_pedir(uuid, text, text, text, bigint), public.conta_alta_papel_de(uuid, uuid),
  public.conta_alta_papel_subido(uuid, uuid, text, bigint), public.conta_alta_papel_quitar(uuid, uuid) to service_role;
-- La política del almacén la evalúa quien lee: necesita poder llamarla.
grant execute on function public._conta_alta_cuentas() to authenticated;
revoke all on function public.conta_alta_enlace_de(text) from public;
grant execute on function public.conta_alta_enlace_de(text) to anon, authenticated, service_role;
revoke all on function public.conta_alta_de_cliente(uuid, uuid), public.conta_alta_papel_visto(uuid), public.conta_alta_comprobar(uuid, text, text), public.conta_alta_decidir(uuid, text, jsonb), public.conta_alta_cuota(uuid, boolean), public.conta_alta_enlace_nuevo(uuid) from public, anon;
grant execute on function public.conta_alta_de_cliente(uuid, uuid), public.conta_alta_papel_visto(uuid), public.conta_alta_comprobar(uuid, text, text), public.conta_alta_decidir(uuid, text, jsonb), public.conta_alta_cuota(uuid, boolean), public.conta_alta_enlace_nuevo(uuid) to authenticated, service_role;

-- ── 8 · El almacén privado (la base local no tiene storage) ──
-- Subir: solo el servidor, con una dirección de un solo uso. Leer: solo quien puede revisar identificaciones en la cuenta de la carpeta.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('conta-identificacion', 'conta-identificacion', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']) on conflict (id) do nothing;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_alta_papel_leer') then
    create policy conta_alta_papel_leer on storage.objects for select to authenticated
      using (bucket_id = 'conta-identificacion' and (storage.foldername(name))[1] = any (select a::text from unnest(public._conta_alta_cuentas()) a));
  end if;
end $$;

-- Los permisos de ERP10: las tablas y las funciones nuevas, clasificadas.
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso in ('conta_alta', 'conta_alta_papel') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
