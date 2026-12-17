-- cambia: public.conta_crm_tareas · prueba: supabase/staging/sql/20261217_tauto_tareas_automaticas_prueba.sql
-- cambia: public.conta_crm_canal_mensaje · prueba: supabase/staging/sql/20261217_tauto_tareas_automaticas_prueba.sql
-- cambia: public.conta_crm_canal_conversacion · prueba: supabase/staging/sql/20261217_tauto_tareas_automaticas_prueba.sql
--   (las dos tablas: solo un disparador nuevo AFTER, que encola y nunca impide que el mensaje entre)
--
-- supabase/migrations/20261217T1945_tauto_tareas_automaticas.sql
--
-- TAUTO · CRM · Tareas que se crean solas al analizar un mensaje del cliente (correo hoy; WhatsApp y llamadas con la
-- misma pieza). Decisión de Julio (17/12): «prefiero crearlas solas y quien la reciba si es un error que la cierre o la
-- reasigne». Diseño: docs/conta/crm/diseno_tareas_automaticas.md.
--
--   · conta_crm_analisis_ajuste: una fila. Desde cuándo se analiza (SIN RETROACTIVO: el momento en que se aplica esta
--     migración; nada anterior se analiza ni se re-analiza), el tope de análisis por cuenta y día y el interruptor.
--   · conta_crm_mensaje_analisis: la cola. Una fila por mensaje ENTRANTE de un cliente conocido (único por mensaje),
--     con su estado (pendiente, procesando, hecho, error), sus intentos (3 como mucho), lo que dijo la IA y lo que se
--     descartó por no validar, con su motivo.
--   · Disparadores: al entrar un mensaje con cliente, y cuando una conversación RECIBE cliente después (sale de «Por
--     clasificar» o se le pone ficha): se encolan sus entradas desde el ajuste. Si algo falla, el mensaje entra igual.
--   · conta_crm_analisis_reclamar / _guardar / _fallo: solo el servidor (la edge conta-crm-mensaje-analizar, Haiku).
--     El correo es TEXTO NO FIABLE: la IA solo propone; la base vuelve a validar cada tarea (motivo y área de lista
--     cerrada, título ≤120, cita ≤300, fechas válidas) y decide a quién va. Lo que no valida queda en la fila con su error.
--   · conta_crm_tarea_automatica(cuenta, mensaje, tarea): crea (o une al hilo) la tarea, con el responsable del cliente
--     para el área (conta_crm_responsable_de, FD10): el del área, si no el general; sin nadie, sin responsable («Sin
--     asignar»). Vencimiento: plazo AEAT (conta_crm_plazo, FD12a) menos 3 días hábiles; si no, la fecha del cliente; si
--     no, 2 días hábiles. Una por hilo y motivo (auto_clave, índice único mientras está abierta). La cerrada «no era
--     tarea» deja la clave como tumba: ese hilo y motivo no la vuelve a crear.
--   · conta_crm_tarea_auto_descartar / conta_crm_tarea_reasignar: los dos botones de quien la recibe (con la sesión).
--   · conta_crm_tareas: la vista nueva «sin_asignar» (CAMBIA EN CALIENTE, misma firma y mismas columnas).
--   · pg_cron «conta-crm-analisis» cada 5 minutos. ORDEN DE SALIDA: el ajuste nace APAGADO (no encola nada). Mientras
--     no se encienda, el reloj solo da un toque {accion:'activar'} a la edge: si aún no existe (antes de la fusión), no
--     pasa nada; cuando la fusión la despliega, contesta llamando a conta_crm_analisis_activar y desde ese momento se
--     encola y se analiza. Así no hay nada encolado ni llamadas útiles antes de que la edge exista.
-- Nada se envía a clientes. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1945_tauto_tareas_automaticas.down.sql


-- ── 1 · El ajuste (una fila) ────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_analisis_ajuste (
  id boolean primary key default true check (id),
  activo boolean not null default false,
  activado_at timestamptz,
  desde_at timestamptz not null default now(),
  tope_dia integer not null default 200 check (tope_dia between 0 and 5000),
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_crm_analisis_ajuste is
  'TAUTO · Una fila. Nace APAGADA (activo false, activado_at nulo): no encola ni llama a nada. Se enciende sola cuando la edge conta-crm-mensaje-analizar ya está desplegada y contesta al primer toque del reloj (conta_crm_analisis_activar): entonces activo = true, activado_at y desde_at = ese momento (sin retroactivo: nada anterior se analiza). Apagarla a mano = activo false con activado_at puesto (el reloj ya no la vuelve a encender). tope_dia: análisis por cuenta y día (Europe/Madrid).';
insert into public.conta_crm_analisis_ajuste (id) values (true) on conflict (id) do nothing;
alter table public.conta_crm_analisis_ajuste enable row level security;
revoke all on public.conta_crm_analisis_ajuste from anon, authenticated;
grant all on public.conta_crm_analisis_ajuste to service_role;


-- ── 2 · La cola ─────────────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_mensaje_analisis (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  mensaje_id uuid not null references public.conta_crm_canal_mensaje(id) on delete cascade,
  conversacion_id uuid not null,
  canal text not null,
  hilo text,
  party_id uuid not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'procesando', 'hecho', 'error')),
  intentos integer not null default 0,
  proximo_at timestamptz not null default now(),
  reclamado_at timestamptz,
  analizado_at timestamptz,
  resultado jsonb,
  descartes jsonb,
  tareas uuid[] not null default '{}'::uuid[],
  modelo text,
  tokens_entrada integer,
  tokens_salida integer,
  error text,
  creado_at timestamptz not null default now()
);
comment on table public.conta_crm_mensaje_analisis is
  'TAUTO · La cola del análisis de cada mensaje entrante de un cliente (correo, WhatsApp; llamadas cuando existan). Un mensaje, una fila. resultado: lo que propuso la IA; descartes: lo que no validó, con su error; tareas: las creadas o unidas.';
create unique index if not exists conta_crm_mensaje_analisis_mensaje_key on public.conta_crm_mensaje_analisis (mensaje_id);
create index if not exists conta_crm_mensaje_analisis_cola_idx on public.conta_crm_mensaje_analisis (proximo_at)
  where estado in ('pendiente', 'procesando');
create index if not exists conta_crm_mensaje_analisis_dia_idx on public.conta_crm_mensaje_analisis (account_id, analizado_at);
alter table public.conta_crm_mensaje_analisis enable row level security;
revoke all on public.conta_crm_mensaje_analisis from anon, authenticated;
grant select on public.conta_crm_mensaje_analisis to authenticated;
grant all on public.conta_crm_mensaje_analisis to service_role;
drop policy if exists conta_crm_mensaje_analisis_leer on public.conta_crm_mensaje_analisis;
create policy conta_crm_mensaje_analisis_leer on public.conta_crm_mensaje_analisis for select to authenticated
  using (public.belongs_to_account(account_id));


-- ── 3 · La tarea: de dónde viene ────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_crm_tarea add column if not exists origen text check (origen is null or origen in ('manual', 'automatica'));
alter table public.conta_crm_tarea add column if not exists origen_mensaje_id uuid;
alter table public.conta_crm_tarea add column if not exists auto_mensajes uuid[];
alter table public.conta_crm_tarea add column if not exists auto_clave text;
alter table public.conta_crm_tarea add column if not exists auto_motivo text
  check (auto_motivo is null or auto_motivo in ('peticion', 'documento_falta', 'plazo'));
alter table public.conta_crm_tarea add column if not exists auto_cita text check (auto_cita is null or length(auto_cita) <= 300);
alter table public.conta_crm_tarea add column if not exists auto_descartada_at timestamptz;
alter table public.conta_crm_tarea add column if not exists auto_descartada_por uuid;
comment on column public.conta_crm_tarea.origen is 'TAUTO · automatica = creada sola al analizar un mensaje; nulo o manual = la creó una persona.';
comment on column public.conta_crm_tarea.auto_clave is
  'TAUTO · conversación:hilo:motivo[:modelo-ejercicio-periodo]. Una abierta por clave; una cerrada «no era tarea» (auto_descartada_at) es tumba.';
create unique index if not exists conta_crm_tarea_auto_clave_abierta on public.conta_crm_tarea (account_id, auto_clave)
  where auto_clave is not null and hecha_at is null and archivado_at is null;
create index if not exists conta_crm_tarea_auto_tumba on public.conta_crm_tarea (account_id, auto_clave)
  where auto_clave is not null and auto_descartada_at is not null;
create index if not exists conta_crm_tarea_sin_asignar on public.conta_crm_tarea (account_id, vence_at)
  where responsable_id is null and hecha_at is null and archivado_at is null;


-- ── 4 · Encolar ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- El cliente de una conversación, siempre dentro de su cuenta (regla 9): el de su ficha del CRM o el que le puso la
-- clasificación del correo (cliente_party_id).
create or replace function public._conta_crm_conversacion_cliente(p_conversacion uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select r.party_id from public.conta_crm_registro r join public.party pa on pa.id = r.party_id and pa.account_id = c.account_id
      where r.id = c.registro_id and r.account_id = c.account_id),
    (select pa.id from public.party pa where pa.id = c.cliente_party_id and pa.account_id = c.account_id))
    from public.conta_crm_canal_conversacion c where c.id = p_conversacion
$$;
revoke all on function public._conta_crm_conversacion_cliente(uuid) from public, anon, authenticated;

create or replace function public._conta_crm_analisis_encolar(p_conversacion uuid, p_mensaje uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare v_aj public.conta_crm_analisis_ajuste; v_party uuid; v_n integer;
begin
  select * into v_aj from public.conta_crm_analisis_ajuste where id;
  if v_aj.id is null or not v_aj.activo then return 0; end if;
  v_party := public._conta_crm_conversacion_cliente(p_conversacion);
  if v_party is null then return 0; end if;
  insert into public.conta_crm_mensaje_analisis (account_id, mensaje_id, conversacion_id, canal, hilo, party_id)
  select m.account_id, m.id, m.conversacion_id, c.canal, m.hilo, v_party
    from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id and c.account_id = m.account_id
   where m.conversacion_id = p_conversacion and (p_mensaje is null or m.id = p_mensaje)
     and m.direccion = 'entrada' and nullif(btrim(coalesce(m.texto, '')), '') is not null
     -- Sin retroactivo: nada anterior al ajuste. Y al recibir cliente después, solo lo de los últimos 14 días.
     and m.momento_at >= v_aj.desde_at
     and (p_mensaje is not null or m.momento_at >= now() - interval '14 days')
  on conflict (mensaje_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public._conta_crm_analisis_encolar(uuid, uuid) from public, anon, authenticated;

create or replace function public._conta_crm_analisis_t_mensaje() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public._conta_crm_analisis_encolar(new.conversacion_id, new.id);
  exception when others then
    raise log 'TAUTO · no se ha podido encolar el mensaje %: %', new.id, sqlerrm;  -- el mensaje entra igual
  end;
  return null;
end $$;
revoke all on function public._conta_crm_analisis_t_mensaje() from public, anon, authenticated;
drop trigger if exists conta_crm_canal_mensaje_tauto_analisis on public.conta_crm_canal_mensaje;
create trigger conta_crm_canal_mensaje_tauto_analisis after insert on public.conta_crm_canal_mensaje
  for each row when (new.direccion = 'entrada') execute function public._conta_crm_analisis_t_mensaje();

create or replace function public._conta_crm_analisis_t_conversacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public._conta_crm_analisis_encolar(new.id, null);
  exception when others then
    raise log 'TAUTO · no se ha podido encolar la conversación %: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_crm_analisis_t_conversacion() from public, anon, authenticated;
drop trigger if exists conta_crm_canal_conversacion_tauto_cliente on public.conta_crm_canal_conversacion;
create trigger conta_crm_canal_conversacion_tauto_cliente after update of cliente_party_id, registro_id on public.conta_crm_canal_conversacion
  for each row when ((old.cliente_party_id is null and new.cliente_party_id is not null)
                  or (old.registro_id is null and new.registro_id is not null))
  execute function public._conta_crm_analisis_t_conversacion();


-- ── 5 · Validar lo que propone la IA (la base no se fía) ─────────────────────────────────────────────────────────────

-- Devuelve null si la tarea vale; si no, el porqué.
create or replace function public._conta_crm_tarea_auto_error(p jsonb) returns text
language plpgsql immutable set search_path = public as $$
declare v_pl jsonb; v_f date;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return 'no es un objeto'; end if;
  if coalesce(p ->> 'motivo', '') not in ('peticion', 'documento_falta', 'plazo') then return 'motivo fuera de lista: ' || coalesce(left(p ->> 'motivo', 40), 'nulo'); end if;
  if coalesce(p ->> 'area', '') not in ('general', 'fiscal', 'contable', 'laboral', 'renta') then return 'área fuera de lista: ' || coalesce(left(p ->> 'area', 40), 'nula'); end if;
  if length(btrim(coalesce(p ->> 'titulo', ''))) not between 3 and 120 then return 'título vacío o de más de 120'; end if;
  if length(coalesce(p ->> 'cita', '')) > 300 then return 'cita de más de 300'; end if;
  if length(coalesce(p ->> 'detalle', '')) > 1000 then return 'detalle de más de 1000'; end if;
  v_pl := p -> 'plazo';
  if v_pl is not null and jsonb_typeof(v_pl) <> 'null' then
    if jsonb_typeof(v_pl) <> 'object' then return 'plazo no es un objeto'; end if;
    if coalesce(v_pl ->> 'modelo', '') !~ '^[0-9]{3}$' then return 'plazo: modelo no válido'; end if;
    if coalesce(v_pl ->> 'cadencia', '') not in ('monthly', 'quarterly', 'annual') then return 'plazo: cadencia no válida'; end if;
    if coalesce(v_pl ->> 'ejercicio', '') !~ '^20[0-9]{2}$' then return 'plazo: ejercicio no válido'; end if;
    if coalesce(v_pl ->> 'periodo', '') !~ '^(0[1-9]|1[0-2]|[1-4]T|0A)$' then return 'plazo: periodo no válido'; end if;
  end if;
  if nullif(p ->> 'fecha_cliente', '') is not null then
    if (p ->> 'fecha_cliente') !~ '^\d{4}-\d{2}-\d{2}$' then return 'fecha del cliente no válida'; end if;
    begin v_f := (p ->> 'fecha_cliente')::date; exception when others then return 'fecha del cliente no válida'; end;
    if v_f < (now() at time zone 'Europe/Madrid')::date - 1 or v_f > (now() at time zone 'Europe/Madrid')::date + 730 then
      return 'fecha del cliente fuera de rango';
    end if;
  end if;
  return null;
end $$;

-- n días hábiles (lunes a viernes, sin festivos nacionales cargados) desde un día; n negativo, hacia atrás.
create or replace function public._conta_crm_habiles(p_dia date, p_n integer) returns date
language plpgsql stable set search_path = public as $$
declare d date := p_dia; k integer := abs(p_n); paso integer := case when p_n < 0 then -1 else 1 end;
begin
  while k > 0 loop
    d := d + paso;
    if extract(isodow from d) < 6 and not exists (select 1 from public.tax_holiday h where h.day = d and h.scope = 'ES') then
      k := k - 1;
    end if;
  end loop;
  return d;
end $$;


-- ── 6 · Crear (o unir) la tarea ─────────────────────────────────────────────────────────────────────────────────────

-- Solo el servidor. Devuelve {resultado: creada|unida|tumba|invalida, tarea_id, responsable_id, fuente, error}.
create or replace function public.conta_crm_tarea_automatica(p_cuenta uuid, p_mensaje uuid, p_tarea jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.conta_crm_canal_mensaje; c public.conta_crm_canal_conversacion;
  v_err text; v_party uuid; v_clave text; v_id uuid; v_resp record; v_pl jsonb; v_plazo record;
  v_vence date; v_aviso_plazo text; v_detalle text; v_area text; v_registro uuid; v_cliente text;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor crea tareas automáticas.' using errcode = '42501'; end if;
  select * into m from public.conta_crm_canal_mensaje where id = p_mensaje;
  if m.id is null or m.account_id is distinct from p_cuenta then
    raise exception 'Ese mensaje no es de esta cuenta.' using errcode = '42501';
  end if;
  select * into c from public.conta_crm_canal_conversacion where id = m.conversacion_id and account_id = p_cuenta;
  v_err := public._conta_crm_tarea_auto_error(p_tarea);
  if v_err is not null then return jsonb_build_object('resultado', 'invalida', 'error', v_err); end if;
  v_party := public._conta_crm_conversacion_cliente(c.id);
  if v_party is null then return jsonb_build_object('resultado', 'invalida', 'error', 'la conversación no tiene cliente'); end if;
  v_area := p_tarea ->> 'area';
  v_pl := nullif(p_tarea -> 'plazo', 'null'::jsonb);

  v_clave := c.id::text || ':' || coalesce(m.hilo, '') || ':' || (p_tarea ->> 'motivo')
          || coalesce(':' || (v_pl ->> 'modelo') || '-' || (v_pl ->> 'ejercicio') || '-' || (v_pl ->> 'periodo'), '');

  -- La tumba: alguien dijo que no era tarea.
  if exists (select 1 from public.conta_crm_tarea t where t.account_id = p_cuenta and t.auto_clave = v_clave and t.auto_descartada_at is not null) then
    return jsonb_build_object('resultado', 'tumba');
  end if;
  -- Ya hay una abierta del hilo con ese motivo: se une el mensaje como origen.
  update public.conta_crm_tarea t set auto_mensajes = array_append(coalesce(t.auto_mensajes, '{}'), p_mensaje)
   where t.account_id = p_cuenta and t.auto_clave = v_clave and t.hecha_at is null and t.archivado_at is null
     and not (p_mensaje = any (coalesce(t.auto_mensajes, '{}')))
  returning t.id into v_id;
  if v_id is null then
    select t.id into v_id from public.conta_crm_tarea t
     where t.account_id = p_cuenta and t.auto_clave = v_clave and t.hecha_at is null and t.archivado_at is null;
  end if;
  if v_id is not null then return jsonb_build_object('resultado', 'unida', 'tarea_id', v_id); end if;

  -- A quién: solo la base lo decide (FD10).
  select * into v_resp from public.conta_crm_responsable_de(p_cuenta, v_party, v_area);

  -- Cuándo vence.
  if v_pl is not null then
    select * into v_plazo from public.conta_crm_plazo(v_pl ->> 'modelo', v_pl ->> 'cadencia', (v_pl ->> 'ejercicio')::int, v_pl ->> 'periodo');
    if v_plazo.presentacion is not null then
      v_vence := greatest(public._conta_crm_habiles(v_plazo.presentacion, -3), (now() at time zone 'Europe/Madrid')::date);
      if v_plazo.estado <> 'confirmado' then
        v_aviso_plazo := 'Plazo del ' || (v_pl ->> 'modelo') || ' calculado (' || to_char(v_plazo.presentacion, 'DD/MM/YYYY') || '), sin confirmar en la sede.';
      end if;
    else
      v_aviso_plazo := 'Plazo del ' || (v_pl ->> 'modelo') || ' por confirmar: ' || coalesce(v_plazo.regla, 'sin regla') || '.';
    end if;
  end if;
  if v_vence is null and nullif(p_tarea ->> 'fecha_cliente', '') is not null then v_vence := (p_tarea ->> 'fecha_cliente')::date; end if;
  if v_vence is null then v_vence := public._conta_crm_habiles((now() at time zone 'Europe/Madrid')::date, 2); end if;

  select pa.name into v_cliente from public.party pa where pa.id = v_party and pa.account_id = p_cuenta;
  v_detalle := concat_ws(E'\n\n',
    nullif(btrim(p_tarea ->> 'detalle'), ''),
    'Creada sola a partir de un ' || case c.canal when 'correo' then 'correo' when 'whatsapp' then 'WhatsApp' else 'mensaje' end
      || ' de ' || coalesce(v_cliente, 'el cliente') || ' del ' || to_char(m.momento_at at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI') || '.',
    v_aviso_plazo,
    case when v_resp.user_id is null then 'Sin responsable: ' || coalesce(v_resp.aviso, 'nadie lleva a este cliente.') else v_resp.aviso end);
  v_registro := (select r.id from public.conta_crm_registro r where r.id = c.registro_id and r.account_id = p_cuenta);

  begin
    insert into public.conta_crm_tarea (account_id, registro_id, party_id, conversacion_id, titulo, detalle, vence_at, responsable_id,
                                        etiquetas, origen, origen_mensaje_id, auto_mensajes, auto_clave, auto_motivo, auto_cita)
    values (p_cuenta, v_registro, v_party, c.id, btrim(p_tarea ->> 'titulo'), v_detalle,
            (v_vence + time '18:00') at time zone 'Europe/Madrid', v_resp.user_id,
            array['creada sola'], 'automatica', p_mensaje, array[p_mensaje], v_clave, p_tarea ->> 'motivo',
            nullif(left(btrim(coalesce(p_tarea ->> 'cita', '')), 300), ''))
    returning id into v_id;
  exception when unique_violation then
    -- Otra vuelta la creó a la vez: se une.
    update public.conta_crm_tarea t set auto_mensajes = array_append(coalesce(t.auto_mensajes, '{}'), p_mensaje)
     where t.account_id = p_cuenta and t.auto_clave = v_clave and t.hecha_at is null and t.archivado_at is null
    returning t.id into v_id;
    return jsonb_build_object('resultado', 'unida', 'tarea_id', v_id);
  end;
  return jsonb_build_object('resultado', 'creada', 'tarea_id', v_id, 'responsable_id', v_resp.user_id, 'fuente', v_resp.fuente);
end $$;
revoke all on function public.conta_crm_tarea_automatica(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_automatica(uuid, uuid, jsonb) to service_role;


-- ── 7 · La cola, para la edge ───────────────────────────────────────────────────────────────────────────────────────

-- Reclama hasta p_lote grupos (un grupo = los pendientes de un mismo hilo de una conversación) y devuelve, de cada uno,
-- lo que necesita la IA: los mensajes nuevos, el hilo reciente (entradas y salidas, también las posteriores) y las tareas
-- abiertas de la conversación. WhatsApp espera a 10 minutos sin mensajes nuevos. Respeta el tope por cuenta y día.
create or replace function public.conta_crm_analisis_reclamar(p_lote integer default 20) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_aj public.conta_crm_analisis_ajuste; g record; v_out jsonb := '[]'::jsonb; v_ids uuid[]; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_usados jsonb := '{}'::jsonb; v_n integer;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  select * into v_aj from public.conta_crm_analisis_ajuste where id;
  if v_aj.id is null or not v_aj.activo then return v_out; end if;
  for g in
    select a.account_id, a.conversacion_id, a.canal, coalesce(a.hilo, '') hilo, min(a.creado_at) primero
      from public.conta_crm_mensaje_analisis a
     where ((a.estado = 'pendiente' and a.proximo_at <= now())
            or (a.estado = 'procesando' and a.reclamado_at < now() - interval '10 minutes' and a.intentos < 3))
       and (a.canal <> 'whatsapp' or not exists (
             select 1 from public.conta_crm_canal_mensaje x where x.conversacion_id = a.conversacion_id and x.direccion = 'entrada'
                and x.momento_at > now() - interval '10 minutes'))
     group by a.account_id, a.conversacion_id, a.canal, coalesce(a.hilo, '')
     order by min(a.creado_at)
     limit greatest(1, least(p_lote, 100)) * 3
  loop
    exit when jsonb_array_length(v_out) >= greatest(1, least(p_lote, 100));
    if not v_usados ? g.account_id::text then
      select count(*) into v_n from public.conta_crm_mensaje_analisis a
       where a.account_id = g.account_id and (a.analizado_at at time zone 'Europe/Madrid')::date = v_hoy;
      v_usados := v_usados || jsonb_build_object(g.account_id::text, v_n);
    end if;
    continue when (v_usados ->> g.account_id::text)::int >= v_aj.tope_dia;
    with u as (
      update public.conta_crm_mensaje_analisis a set estado = 'procesando', reclamado_at = now(), intentos = a.intentos + 1
       where a.account_id = g.account_id and a.conversacion_id = g.conversacion_id and coalesce(a.hilo, '') = g.hilo
         and ((a.estado = 'pendiente' and a.proximo_at <= now())
              or (a.estado = 'procesando' and a.reclamado_at < now() - interval '10 minutes' and a.intentos < 3))
      returning a.id, a.mensaje_id)
    select array_agg(u.id order by m.momento_at) into v_ids from u join public.conta_crm_canal_mensaje m on m.id = u.mensaje_id;
    continue when v_ids is null;
    v_usados := v_usados || jsonb_build_object(g.account_id::text, (v_usados ->> g.account_id::text)::int + cardinality(v_ids));
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'cuenta', g.account_id, 'ids', to_jsonb(v_ids), 'canal', g.canal, 'conversacion_id', g.conversacion_id,
      'cliente', (select pa.name from public.party pa join public.conta_crm_mensaje_analisis a on a.party_id = pa.id
                   where a.id = v_ids[1] and pa.account_id = g.account_id),
      'nuevos', (select coalesce(jsonb_agg(jsonb_build_object('mensaje_id', m.id, 'momento', m.momento_at, 'asunto', m.asunto,
                                                              'texto', left(m.texto, 6000)) order by m.momento_at), '[]')
                   from public.conta_crm_mensaje_analisis a join public.conta_crm_canal_mensaje m on m.id = a.mensaje_id
                  where a.id = any (v_ids)),
      'hilo', (select coalesce(jsonb_agg(jsonb_build_object('direccion', h.direccion, 'momento', h.momento_at, 'asunto', h.asunto,
                                                            'texto', left(h.texto, 1500)) order by h.momento_at), '[]')
                 from (select x.* from public.conta_crm_canal_mensaje x
                        where x.conversacion_id = g.conversacion_id and x.account_id = g.account_id
                          and (g.canal = 'whatsapp' or coalesce(x.hilo, '') = g.hilo)
                          and not exists (select 1 from public.conta_crm_mensaje_analisis a where a.id = any (v_ids) and a.mensaje_id = x.id)
                          and x.momento_at > now() - interval '30 days'
                        order by x.momento_at desc limit 12) h),
      'abiertas', (select coalesce(jsonb_agg(jsonb_build_object('titulo', t.titulo, 'motivo', t.auto_motivo)), '[]')
                     from public.conta_crm_tarea t
                    where t.account_id = g.account_id and t.conversacion_id = g.conversacion_id
                      and t.hecha_at is null and t.archivado_at is null)));
  end loop;
  return v_out;
end $$;
revoke all on function public.conta_crm_analisis_reclamar(integer) from public, anon, authenticated;
grant execute on function public.conta_crm_analisis_reclamar(integer) to service_role;

-- Guarda lo que dijo la IA para un grupo y crea (o une) sus tareas, validando cada una otra vez.
create or replace function public.conta_crm_analisis_guardar(p_ids uuid[], p_resultado jsonb, p_descartes jsonb default '[]'::jsonb,
                                                            p_modelo text default null, p_tokens_entrada integer default null,
                                                            p_tokens_salida integer default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_mensaje uuid; t jsonb; r jsonb; v_desc jsonb := coalesce(p_descartes, '[]'::jsonb); v_tareas uuid[] := '{}';
  v_cuenta_n integer := 0; v_creadas integer := 0; v_unidas integer := 0; v_tumbas integer := 0;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  select count(distinct a.account_id), min(a.account_id::text)::uuid into v_cuenta_n, v_cuenta
    from public.conta_crm_mensaje_analisis a where a.id = any (p_ids) and a.estado = 'procesando';
  if v_cuenta_n <> 1 then raise exception 'Ese lote no está reclamado o mezcla cuentas.' using errcode = '22023'; end if;
  -- El mensaje de referencia: el último del grupo.
  select a.mensaje_id into v_mensaje from public.conta_crm_mensaje_analisis a join public.conta_crm_canal_mensaje m on m.id = a.mensaje_id
   where a.id = any (p_ids) order by m.momento_at desc limit 1;
  if jsonb_typeof(p_resultado -> 'tareas') = 'array' then
    for t in select * from jsonb_array_elements(p_resultado -> 'tareas') limit 5 loop
      r := public.conta_crm_tarea_automatica(v_cuenta, v_mensaje, t);
      case r ->> 'resultado'
        when 'creada' then v_creadas := v_creadas + 1; v_tareas := v_tareas || (r ->> 'tarea_id')::uuid;
        when 'unida' then v_unidas := v_unidas + 1; v_tareas := v_tareas || (r ->> 'tarea_id')::uuid;
        when 'tumba' then v_tumbas := v_tumbas + 1;
        else v_desc := v_desc || jsonb_build_array(jsonb_build_object('tarea', t, 'error', r ->> 'error'));
      end case;
    end loop;
  end if;
  update public.conta_crm_mensaje_analisis a set estado = 'hecho', analizado_at = now(), resultado = p_resultado,
         descartes = nullif(v_desc, '[]'::jsonb), tareas = v_tareas, modelo = p_modelo,
         tokens_entrada = p_tokens_entrada, tokens_salida = p_tokens_salida, error = null
   where a.id = any (p_ids) and a.account_id = v_cuenta;
  return jsonb_build_object('creadas', v_creadas, 'unidas', v_unidas, 'tumbas', v_tumbas, 'descartadas', jsonb_array_length(v_desc));
end $$;
revoke all on function public.conta_crm_analisis_guardar(uuid[], jsonb, jsonb, text, integer, integer) from public, anon, authenticated;
grant execute on function public.conta_crm_analisis_guardar(uuid[], jsonb, jsonb, text, integer, integer) to service_role;

-- La IA falló (o no contestó algo legible): otro intento más tarde; al tercero, error y queda escrito.
create or replace function public.conta_crm_analisis_fallo(p_ids uuid[], p_error text) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  update public.conta_crm_mensaje_analisis a
     set estado = case when a.intentos >= 3 then 'error' else 'pendiente' end,
         analizado_at = case when a.intentos >= 3 then now() else a.analizado_at end,
         proximo_at = now() + a.intentos * interval '10 minutes', error = left(coalesce(p_error, 'sin detalle'), 1000)
   where a.id = any (p_ids) and a.estado = 'procesando';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.conta_crm_analisis_fallo(uuid[], text) from public, anon, authenticated;
grant execute on function public.conta_crm_analisis_fallo(uuid[], text) to service_role;


-- ── 8 · Los dos botones de quien la recibe (con su sesión: la RLS de la tarea manda) ───────────────────────────────

create or replace function public.conta_crm_tarea_auto_descartar(p_tarea uuid) returns text
language plpgsql security invoker set search_path = public as $$
declare v_t record;
begin
  select id, origen, titulo into v_t from public.conta_crm_tarea where id = p_tarea;
  if v_t.id is null then raise exception 'No encuentro esa tarea.' using errcode = 'P0002'; end if;
  if v_t.origen is distinct from 'automatica' then raise exception 'Solo se cierra así una tarea creada sola.' using errcode = '22023'; end if;
  if not public._conta_crm_tarea_permiso(p_tarea, true) then raise exception 'No puedes cambiar esta tarea.' using errcode = '42501'; end if;
  update public.conta_crm_tarea set estado = 'cancelada', auto_descartada_at = now(), auto_descartada_por = auth.uid() where id = p_tarea;
  if not found then raise exception 'No puedes cambiar esta tarea.' using errcode = '42501'; end if;
  return 'Cerrada: «' || v_t.titulo || '» no era tarea. No se volverá a crear para este hilo.';
end $$;
revoke all on function public.conta_crm_tarea_auto_descartar(uuid) from public, anon;
grant execute on function public.conta_crm_tarea_auto_descartar(uuid) to authenticated;

create or replace function public.conta_crm_tarea_reasignar(p_tarea uuid, p_user uuid) returns text
language plpgsql security invoker set search_path = public as $$
declare v_t record; v_nombre text;
begin
  select id, account_id, titulo, responsable_id into v_t from public.conta_crm_tarea where id = p_tarea;
  if v_t.id is null then raise exception 'No encuentro esa tarea.' using errcode = 'P0002'; end if;
  if not public._conta_crm_tarea_permiso(p_tarea, true) then raise exception 'No puedes cambiar esta tarea.' using errcode = '42501'; end if;
  if p_user is not null and not public._conta_crm_usuario_activo(v_t.account_id, p_user) then
    raise exception 'Esa persona no está activa en la cuenta.' using errcode = '22023';
  end if;
  if p_user is not distinct from v_t.responsable_id then
    return 'Ya era de ' || coalesce(public._conta_crm_persona_nombre(v_t.account_id, p_user), 'nadie') || '. No cambia nada.';
  end if;
  update public.conta_crm_tarea set responsable_id = p_user where id = p_tarea;
  if not found then raise exception 'No puedes cambiar esta tarea.' using errcode = '42501'; end if;
  if p_user is null then return 'Sin asignar: «' || v_t.titulo || '» queda en la bandeja de tareas sin responsable.'; end if;
  v_nombre := public._conta_crm_persona_nombre(v_t.account_id, p_user);
  return 'Reasignada a ' || v_nombre || '. Le ha llegado el aviso de «' || v_t.titulo || '».';
end $$;
revoke all on function public.conta_crm_tarea_reasignar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_tarea_reasignar(uuid, uuid) to authenticated;


-- ── 9 · La vista «Sin asignar» de las tareas (CAMBIA EN CALIENTE conta_crm_tareas: misma firma, mismas columnas; solo
--        suma la vista). Regla 7: es una pantalla que se abre a propósito, no oculta filas: todas las abiertas sin responsable.
--        Se respalda antes: la vuelta atrás la restaura tal cual.
select public._respaldar_funcion('public.conta_crm_tareas(uuid,text,jsonb,integer)', '20261217T1945_tauto_tareas_automaticas');
create or replace function public.conta_crm_tareas(p_cuenta uuid, p_vista text default 'hago', p_filtro jsonb default '{}'::jsonb,
                                                   p_limite integer default 500)
returns table (id uuid, titulo text, estado text, prioridad smallint, vence_at timestamptz, empieza_at timestamptz,
               responsable_id uuid, creada_por uuid, registro_id uuid, registro_titulo text, conversacion_id uuid, padre_id uuid,
               etiquetas text[], pide_aprobacion boolean, repetir jsonb, orden double precision, creado_at timestamptz,
               hecha_at timestamptz, esperando_motivo text, esperando_hasta timestamptz, mi_papel text,
               puntos_total integer, puntos_hechos integer, subtareas_total integer, subtareas_hechas integer,
               bloqueada boolean, archivos integer, sin_leer integer, minutos integer, estimado_min integer)
-- force_custom_plan: con el plan genérico (a partir de la 6.ª llamada en una sesión) la consulta, que cambia según la
-- vista, pasaba de 0,3 s a más de 40 s con 100.000 tareas.
language plpgsql stable security invoker set search_path = public set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare
  v_yo uuid := auth.uid();
  v_hechas boolean := coalesce((p_filtro ->> 'hechas')::boolean, false);
  v_estados text[] := (select array_agg(e) from jsonb_array_elements_text(p_filtro -> 'estados') e);
  v_texto text := nullif(btrim(p_filtro ->> 'texto'), '');
begin
  return query
  with mias as (select m.tarea_id, m.papel from public._conta_crm_mis_papeles(p_cuenta) m),
  t as (
    select t.*, public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) est,
           case when t.responsable_id = v_yo then 'responsable' when m.papel is not null then m.papel
                when t.creada_por = v_yo then 'encargo' else null end papel
      from public.conta_crm_tarea t left join mias m on m.tarea_id = t.id
     where t.account_id = p_cuenta
       and case p_vista
             when 'hago' then t.responsable_id = v_yo
             when 'ayudo' then m.papel = 'colaborador'
             when 'encargue' then t.creada_por = v_yo and t.responsable_id is distinct from v_yo
             when 'observo' then m.papel = 'observador'
             when 'ficha' then t.registro_id = (p_filtro ->> 'registro_id')::uuid
             when 'conversacion' then t.conversacion_id = (p_filtro ->> 'conversacion_id')::uuid
             when 'subtareas' then t.padre_id = (p_filtro ->> 'padre_id')::uuid
             when 'sin_asignar' then t.responsable_id is null
             else true end
       and (p_vista in ('subtareas') or v_hechas or (t.hecha_at is null and t.archivado_at is null)
            or t.hecha_at > now() - interval '1 day')
       and (v_estados is null or public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) = any (v_estados))
       and (p_filtro ->> 'desde' is null or coalesce(t.vence_at, t.empieza_at) >= (p_filtro ->> 'desde')::timestamptz)
       and (p_filtro ->> 'hasta' is null or coalesce(t.empieza_at, t.vence_at) < (p_filtro ->> 'hasta')::timestamptz)
       and (p_filtro ->> 'responsable_id' is null or t.responsable_id = (p_filtro ->> 'responsable_id')::uuid)
       and (p_filtro ->> 'etiqueta' is null or (p_filtro ->> 'etiqueta') = any (t.etiquetas))
       and (v_texto is null or t.titulo ilike '%' || v_texto || '%')
     order by (t.hecha_at is not null or t.archivado_at is not null), t.vence_at nulls last, t.prioridad desc, t.creado_at desc
     limit greatest(1, least(p_limite, 2000)))
  select t.id, t.titulo, t.est, t.prioridad, t.vence_at, t.empieza_at, t.responsable_id, t.creada_por, t.registro_id,
         r.titulo, t.conversacion_id, t.padre_id, t.etiquetas, t.pide_aprobacion, t.repetir, t.orden, t.creado_at, t.hecha_at,
         t.esperando_motivo, t.esperando_hasta, t.papel,
         coalesce(pu.n, 0), coalesce(pu.h, 0), coalesce(st.n, 0), coalesce(st.h, 0),
         exists (select 1 from public.conta_crm_tarea_dependencia d join public.conta_crm_tarea o on o.id = d.depende_de
                  where d.tarea_id = t.id and o.hecha_at is null and o.archivado_at is null),
         (select count(*)::int from public.conta_crm_archivo a where a.objeto = 'tarea' and a.objeto_id = t.id and a.borrado_at is null),
         (select count(*)::int from public.conta_crm_comentario c
           where c.objeto = 'tarea' and c.objeto_id = t.id and c.tipo = 'mensaje' and c.borrado_at is null and c.autor_id is distinct from v_yo
             and c.creado_at > coalesce((select l.leido_at from public.conta_crm_lectura l where l.user_id = v_yo and l.objeto = 'tarea' and l.objeto_id = t.id), '-infinity')),
         (select coalesce(sum(coalesce(x.minutos, round(extract(epoch from now() - x.inicio_at) / 60)::int)), 0)::int
            from public.conta_crm_tarea_tiempo x where x.tarea_id = t.id),
         t.estimado_min
    from t
    left join public.conta_crm_registro r on r.id = t.registro_id
    left join lateral (select count(*)::int n, count(*) filter (where p.hecho_at is not null)::int h
                         from public.conta_crm_tarea_punto p where p.tarea_id = t.id) pu on true
    left join lateral (select count(*)::int n, count(*) filter (where s.hecha_at is not null)::int h
                         from public.conta_crm_tarea s where s.padre_id = t.id and s.archivado_at is null) st on true;
end $$;



-- ── 10 · El reloj: cada 5 minutos, si hay algo listo, se despierta a la edge ───────────────────────────────────────

create or replace function public.conta_crm_analisis_minuto() returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer := 0; v_secreto text; v_aj public.conta_crm_analisis_ajuste; v_accion text;
begin
  select * into v_aj from public.conta_crm_analisis_ajuste where id;
  if v_aj.id is null then return 0; end if;
  if v_aj.activado_at is null then
    -- Aún sin encender: solo un toque a la edge para que se encienda si ya está desplegada (si no existe, nada pasa).
    v_accion := 'activar';
  elsif not v_aj.activo then
    return 0;  -- apagada a mano
  else
    select count(*) into v_n from public.conta_crm_mensaje_analisis a
     where (a.estado = 'pendiente' and a.proximo_at <= now())
        or (a.estado = 'procesando' and a.reclamado_at < now() - interval '10 minutes' and a.intentos < 3);
    if v_n = 0 then return 0; end if;
    v_accion := 'analizar';
  end if;
  begin
    select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
    if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return v_n; end if;
    perform net.http_post(url := public._project_url() || '/functions/v1/conta-crm-mensaje-analizar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
      body := jsonb_build_object('accion', v_accion), timeout_milliseconds := 120000);
  exception when others then
    raise log 'TAUTO · no se ha podido despertar conta-crm-mensaje-analizar: %', sqlerrm;
  end;
  return v_n;
end $$;

-- La enciende la edge cuando el reloj la toca por primera vez (prueba de que ya está desplegada). Solo una vez: si
-- alguien la apaga después (activo false con activado_at puesto), no se vuelve a encender sola.
create or replace function public.conta_crm_analisis_activar() returns text
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  update public.conta_crm_analisis_ajuste set activo = true, activado_at = now(), desde_at = now(), cambiado_at = now()
   where id and activado_at is null;
  get diagnostics v_n = row_count;
  return case when v_n = 1 then 'Encendida: se analiza desde ahora.' else 'Ya estaba encendida (o apagada a mano): no cambia nada.' end;
end $$;
revoke all on function public.conta_crm_analisis_activar() from public, anon, authenticated;
grant execute on function public.conta_crm_analisis_activar() to service_role;
revoke all on function public.conta_crm_analisis_minuto() from public, anon, authenticated;
grant execute on function public.conta_crm_analisis_minuto() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-analisis') then perform cron.unschedule('conta-crm-analisis'); end if;
    perform cron.schedule('conta-crm-analisis', '*/5 * * * *', $cron$select public.conta_crm_analisis_minuto()$cron$);
  end if;
end $$;
