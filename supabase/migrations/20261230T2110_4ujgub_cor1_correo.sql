-- supabase/migrations/20261230T2110_4ujgub_cor1_correo.sql
--
-- COR1 · Las notificaciones que el despacho reenvía a sus clientes desde contacto@, recogidas de ese buzón (Julio, 30/12: «entres en contacto@ por
-- api y busques las notificaciones… y si es posible lo hagas constantemente hasta que esté el registro de la dehu… que no envie nada a nadie»).
-- cambia: public.conta_cyn_notificacion · prueba: supabase/staging/sql/20261230_cor1_correo_prueba.sql
-- cambia: public._conta_cyn_estado_ver(text,timestamptz,text) · prueba: supabase/staging/sql/20261230_cor1_correo_prueba.sql
-- cambia: public.conta_cyn_buzon(uuid,boolean) · prueba: supabase/staging/sql/20261230_cor1_correo_prueba.sql
-- cambia: public.conta_cyn_poner_plazo(uuid,date,text,date) · prueba: supabase/staging/sql/20261230_cor1_correo_prueba.sql
-- cambia: public.conta_cyn_avisar_plazos() · prueba: supabase/staging/sql/20261230_cor1_correo_prueba.sql
-- cambia: public._conta_crm_avisar(uuid,uuid,text,text,uuid,uuid) · prueba: supabase/staging/sql/20261230_cor1_correo_prueba.sql
--
--   1. conta_cyn_correo: qué buzón se recoge (solo contacto@, compartido y ya conectado al CRM), si está encendido y cómo fue la última pasada.
--      conta_cyn_correo_mirado: cada correo con PDF ya mirado, para no leerlo dos veces. Del que no es una notificación no se guarda nada más.
--   2. Lo que usa la función conta-cyn-correo (solo el servidor): toca, mirados, mirado, apuntar y pasada. El mismo documento entra una vez.
--   3. Entran como «Falta el plazo», con lo leído en el documento propuesto (propuesta): el plazo lo pone siempre una persona.
--   4. CALLADAS: una de estas no genera ningún aviso, ni al entrar, ni al asignarla, ni antes de vencer, ni su tarea al pasarse. Nada a clientes.
--   5. conta_cyn_correo_despertar, cada 10 minutos. Se enciende en los despachos con contacto@ conectado (lo pide Julio); se apaga en «Avisos del buzón».
--
-- Solo lee el buzón: no marca, no mueve y no contesta. Nada en el camino del pedido. Ninguna clave en la base.
-- Vuelta atrás: supabase/vuelta-atras/20261230T2110_4ujgub_cor1_correo.down.sql

select public._respaldar_funcion('public._conta_cyn_estado_ver(text, timestamptz, text)', '20261230T2110_4ujgub_cor1_correo');
select public._respaldar_funcion('public.conta_cyn_buzon(uuid, boolean)', '20261230T2110_4ujgub_cor1_correo');
select public._respaldar_funcion('public.conta_cyn_poner_plazo(uuid, date, text, date)', '20261230T2110_4ujgub_cor1_correo');
select public._respaldar_funcion('public.conta_cyn_avisar_plazos()', '20261230T2110_4ujgub_cor1_correo');
select public._respaldar_funcion('public._conta_crm_avisar(uuid, uuid, text, text, uuid, uuid)', '20261230T2110_4ujgub_cor1_correo');

-- ── 1 · Tablas ───────────────────────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_cyn_notificacion drop constraint if exists conta_cyn_notificacion_origen_check;
alter table public.conta_cyn_notificacion add constraint conta_cyn_notificacion_origen_check check (origen in ('manual', 'agente', 'msnotifica', 'correo'));
alter table public.conta_cyn_notificacion add column if not exists propuesta jsonb;
comment on column public.conta_cyn_notificacion.propuesta is
  'COR1 · Lo leído en el documento, sin comprobar: {"abierta": día en que se notificó, "hasta": hasta cuándo se contesta, "plazo": como lo dice}. La persona lo confirma al poner el plazo.';

create table if not exists public.conta_cyn_correo (
  buzon_id      uuid primary key references public.conta_crm_canal_buzon(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  activa        boolean not null default false,
  cambiado_at   timestamptz not null default now(),
  cambiado_por  uuid,
  pasada_at     timestamptz,
  fallo         text check (fallo is null or length(fallo) <= 300)
);
comment on table public.conta_cyn_correo is 'COR1 · De qué buzón compartido del CRM recoge Sumied las notificaciones oficiales que el despacho reenvía a sus clientes.';
create table if not exists public.conta_cyn_correo_mirado (
  buzon_id    uuid not null references public.conta_cyn_correo(buzon_id) on delete cascade,
  gmail_id    text not null check (length(gmail_id) <= 60),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  resultado   text not null check (resultado in ('traida', 'repetida', 'no_es', 'error')),
  -- Solo del que no se ha podido leer, para que una persona lo encuentre.
  asunto      text check (asunto is null or length(asunto) <= 300),
  enviado_at  timestamptz,
  intentos    integer not null default 1,
  mirado_at   timestamptz not null default now(),
  primary key (buzon_id, gmail_id)
);
comment on table public.conta_cyn_correo_mirado is 'COR1 · Los correos con PDF ya mirados. «error» se reintenta hasta tres veces.';
alter table public.conta_cyn_correo enable row level security;
alter table public.conta_cyn_correo_mirado enable row level security;
revoke all on public.conta_cyn_correo, public.conta_cyn_correo_mirado from anon, authenticated;
grant all on public.conta_cyn_correo, public.conta_cyn_correo_mirado to service_role;

-- ── 2 · Calladas ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- Va delante de lo demás en cada escritura: el resto de esa llamada (la notificación y su tarea) no apunta avisos.
create or replace function public._conta_cyn_correo_callada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('conta_crm.sin_avisos', '1', true), set_config('conta_cyn.callada', '1', true);
  return new;
end $$;
drop trigger if exists conta_cyn_a_callada on public.conta_cyn_notificacion;
create trigger conta_cyn_a_callada before insert or update on public.conta_cyn_notificacion for each row when (new.origen = 'correo') execute function public._conta_cyn_correo_callada();

-- El aviso «te ha encargado…» de las tareas (BTAR, 20261222T0045), con una línea más.
CREATE OR REPLACE FUNCTION public._conta_crm_avisar(p_cuenta uuid, p_user uuid, p_texto text, p_objeto text, p_objeto_id uuid, p_registro uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sup uuid;
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  -- BTAR · Lo que se trae ya hecho de Bitrix24 (conta_crm_tarea_traer) no avisa a nadie: no es nuevo para el equipo.
  if auth.uid() is null and current_setting('conta_crm.trayendo', true) = 'si' then return; end if;
  -- COR1 · Ni lo que nace de una notificación recogida del correo (la tarea de contestarla).
  if current_setting('conta_cyn.callada', true) = '1' then return; end if;
  insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
  values (p_cuenta, p_user, p_registro, left(p_texto, 1000), p_objeto, p_objeto_id);
  -- CRM19 · Si está ausente y tiene suplente, el suplente también se entera (si falla, el aviso de la persona queda).
  begin
    v_sup := public._conta_crm_suplente_de(p_cuenta, p_user);
    if v_sup is not null and v_sup is distinct from auth.uid() then
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
      values (p_cuenta, v_sup, p_registro, left('Cubres a ' || public._conta_crm_canal_firma_de(p_cuenta, p_user) || ': ' || p_texto, 1000), p_objeto, p_objeto_id);
    end if;
  exception when others then null;
  end;
end $function$;

-- «por_revisar»: ya la ha recogido alguien (MsNotifica o el despacho, que la reenvió); falta que una persona diga el plazo.
create or replace function public._conta_cyn_estado_ver(p_estado text, p_abrir_hasta timestamptz, p_origen text) returns text
language sql stable set search_path = public as $$
  select case when p_estado = 'sin_abrir' and p_origen in ('msnotifica', 'correo') then 'por_revisar' else public._conta_cyn_estado(p_estado, p_abrir_hasta) end
$$;

create or replace function public.conta_cyn_buzon(p_cuenta uuid, p_todo boolean default false) returns jsonb
language sql stable security invoker set search_path = public as $$
  with n as (
    select x.*, public._conta_cyn_estado_ver(x.estado, x.abrir_hasta, x.origen) ver,
           (x.estado in ('sin_abrir', 'abierta') or p_todo or x.puesta_at >= now() - interval '90 days') sale
      from public.conta_cyn_notificacion x where x.account_id = p_cuenta)
  select jsonb_build_object(
    'anteriores', (select count(*) from n where not sale),
    'filas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', n.id, 'party_id', n.party_id, 'cliente', p.name, 'nif', p.tax_id, 'notificado', n.notificado, 'organismo', n.organismo, 'via', n.via,
        'tipo', n.tipo, 'asunto', n.asunto, 'detalle', n.detalle, 'referencia', n.referencia, 'puesta_at', n.puesta_at, 'abrir_hasta', n.abrir_hasta,
        'estado', n.ver, 'estado_origen', n.estado_origen, 'abierta_at', n.abierta_at,
        'abierta_por', case when n.abierta_por is not null then public._conta_crm_persona_nombre(n.account_id, n.abierta_por) end,
        'plazo_hasta', n.plazo_hasta, 'contestada_at', n.contestada_at, 'responsable_id', n.responsable_id,
        'responsable', case when n.responsable_id is not null then public._conta_crm_persona_nombre(n.account_id, n.responsable_id) end,
        'propuesta', n.propuesta, 'tarea_id', n.tarea_id, 'origen', n.origen, 'creado_at', n.creado_at,
        'documentos', (select count(*) from public.conta_crm_archivo a where a.objeto = 'notificacion' and a.objeto_id = n.id and a.borrado_at is null))
        order by n.puesta_at desc, n.id)
      from n left join public.party p on p.id = n.party_id and p.account_id = p_cuenta where n.sale), '[]'))
$$;

create or replace function public.conta_cyn_poner_plazo(p_notificacion uuid, p_plazo_hasta date, p_plazo_origen text, p_abierta_el date default null) returns text
language plpgsql security invoker set search_path = public as $$
declare
  n public.conta_cyn_notificacion := public._conta_cyn_es_mia(p_notificacion);
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_abierta date := coalesce(p_abierta_el, (n.abierta_at at time zone 'Europe/Madrid')::date, v_hoy);
  v_margen int := coalesce((select margen_dias from public.conta_cyn_ajuste where account_id = n.account_id), 3);
  v_resp uuid := coalesce(n.responsable_id, auth.uid()); v_tarea uuid := n.tarea_id; v_vence timestamptz; v_cliente text;
begin
  if n.estado not in ('sin_abrir', 'abierta') then raise exception 'Esta notificación está %: recupérala antes de ponerle plazo.', n.estado using errcode = '22023'; end if;
  if n.party_id is null then raise exception 'Di primero de qué cliente es.' using errcode = '22023'; end if;
  if p_plazo_origen not in ('leido', 'tabla', 'persona') then raise exception 'Origen del plazo desconocido: %', p_plazo_origen using errcode = '22023'; end if;
  if v_abierta > v_hoy then raise exception 'El día en que se abrió no puede ser posterior a hoy.' using errcode = '22023'; end if;
  if p_plazo_hasta < v_abierta then raise exception 'El plazo no puede acabar antes del día en que se abrió.' using errcode = '22023'; end if;

  update public.conta_cyn_notificacion
     set estado = 'abierta', plazo_hasta = p_plazo_hasta, plazo_origen = case when p_plazo_hasta is not null then p_plazo_origen end, responsable_id = v_resp,
         abierta_at = case when v_abierta = (abierta_at at time zone 'Europe/Madrid')::date then abierta_at
                           when v_abierta = v_hoy then now() else (v_abierta + time '12:00') at time zone 'Europe/Madrid' end,
         abierta_por = coalesce(abierta_por, auth.uid())
   where id = n.id;

  if p_plazo_hasta is null then
    if v_tarea is not null then update public.conta_crm_tarea set estado = 'cancelada' where id = v_tarea and hecha_at is null and archivado_at is null; end if;
    update public.conta_cyn_notificacion set tarea_id = null where id = n.id;
    return 'Abierta y sin plazo para contestar: no lleva tarea.';
  end if;
  v_vence := ((greatest(p_plazo_hasta - v_margen, v_hoy))::timestamp + time '18:00') at time zone 'Europe/Madrid';
  update public.conta_crm_tarea set vence_at = v_vence, vencida_avisada_at = null where id = v_tarea and hecha_at is null and archivado_at is null;
  if not found then
    select name into v_cliente from public.party where id = n.party_id;
    v_tarea := public.conta_crm_tarea_crear(n.account_id, jsonb_build_object(
      'titulo', left('Contestar · ' || n.asunto || coalesce(' · ' || v_cliente, ''), 200),
      'detalle', 'Notificación de ' || n.organismo || '. El documento y el plazo están en Notificaciones: hay que contestar antes del '
                 || to_char(p_plazo_hasta, 'DD/MM/YYYY') || '.',
      'vence_at', v_vence, 'responsable_id', v_resp, 'prioridad', 3, 'etiquetas', jsonb_build_array('notificación')));
    update public.conta_crm_tarea set party_id = n.party_id where id = v_tarea;
    update public.conta_cyn_notificacion set tarea_id = v_tarea where id = n.id;
  end if;
  -- COR1 · Las del correo no avisan a nadie: tampoco su tarea al vencer.
  if n.origen = 'correo' then update public.conta_crm_tarea set vencida_avisada_at = now() where id = v_tarea; end if;
  return 'Plazo para contestar: hasta el ' || to_char(p_plazo_hasta, 'DD/MM/YYYY') || '. La tarea es de '
         || coalesce(public._conta_crm_persona_nombre(n.account_id, v_resp), 'quien la lleva') || ' y vence el ' || to_char(v_vence at time zone 'Europe/Madrid', 'DD/MM/YYYY') || '.';
end $$;

create or replace function public.conta_cyn_avisar_plazos() returns integer
language plpgsql security definer set search_path = public as $$
declare n record; u uuid; v_a uuid[]; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_quedan int; v_umbral int; v_clave text; v_que text; v_cuando text; v_n int := 0;
begin
  if auth.uid() is not null then raise exception 'Los avisos de plazo los da el servidor.' using errcode = '42501'; end if;
  for n in
    select x.*, p.name cliente, coalesce(a.plazo_aviso_dias, '{5,2,1}') dias, coalesce(a.correo_un_dia, true) correo, a.responsable_id reserva,
           public._conta_cyn_estado_ver(x.estado, 'infinity', x.origen) ver,
           case when x.estado = 'abierta' then x.plazo_hasta else (x.abrir_hasta at time zone 'Europe/Madrid')::date end fecha
      from public.conta_cyn_notificacion x
      left join public.conta_cyn_ajuste a on a.account_id = x.account_id
      left join public.party p on p.id = x.party_id
     where x.estado in ('sin_abrir', 'abierta') and x.origen <> 'correo'
  loop
    begin
      v_que := n.organismo || ' · ' || n.asunto || ' · ' || coalesce(n.cliente, n.notificado, 'cliente por identificar');
      if n.ver = 'por_revisar' then
        -- Ya recogida y sin plazo puesto: puede estar corriendo. Cada día hábil, hasta que alguien lo ponga.
        continue when extract(isodow from v_hoy) > 5;
        v_quedan := null; v_clave := 'revisar:' || v_hoy; v_cuando := 'Pon el plazo: ya está recogida y puede estar corriendo. ';
      else
        continue when n.fecha is null;
        v_quedan := n.fecha - v_hoy;
        select min(d) into v_umbral from unnest(n.dias || 0) d where v_quedan >= 0 and v_quedan <= d;
        continue when v_quedan >= 0 and v_umbral is null;
        v_clave := n.ver || ':' || n.fecha || ':' || coalesce(v_umbral::text, 'pasado');
        v_cuando := case when v_quedan < 0 and n.ver = 'abierta' then 'Venció el plazo para contestar (' || to_char(n.fecha, 'DD/MM') || '). '
                         when v_quedan < 0 then 'Pasó el plazo para abrirla (' || to_char(n.fecha, 'DD/MM') || '): se da por notificada. '
                         else case when v_quedan = 0 then 'Hoy acaba' when v_quedan = 1 then 'Mañana acaba' else 'Quedan ' || v_quedan || ' días de' end
                              || case when v_quedan > 1 then 'l plazo para ' else ' el plazo para ' end
                              || case when n.ver = 'abierta' then 'contestar' else 'abrirla' end || '. ' end;
      end if;
      insert into public.conta_cyn_notificacion_aviso (notificacion_id, clave, account_id) values (n.id, v_clave, n.account_id) on conflict do nothing;
      continue when not found;
      v_a := case when public._conta_crm_usuario_activo(n.account_id, n.responsable_id) then array[n.responsable_id]
                  when public._conta_crm_usuario_activo(n.account_id, n.reserva) then array[n.reserva]
                  else (select array_agg(p.user_id) from public.user_profiles p where p.account_id = n.account_id and p.role = 'admin' and p.active and p.suspended_at is null) end;
      foreach u in array coalesce(v_a, '{}') loop
        perform public._conta_cyn_avisar_a(n.account_id, u, n.id, v_cuando || v_que,
          case when n.correo and v_quedan between 0 and 1 then case v_quedan when 0 then 'Hoy' else 'Mañana' end || ' acaba el plazo de una notificación de ' || n.organismo || '.' end);
        v_n := v_n + 1;
      end loop;
    exception when others then
      -- Una que falle no deja sin aviso a las demás.
      raise warning 'NOT1 · aviso de plazo de %: %', n.id, sqlerrm;
    end;
  end loop;
  return v_n;
end $$;

-- ── 3 · Lo que usa conta-cyn-correo ──────────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_cyn_correo_toca() returns table (account_id uuid, buzon_id uuid)
language sql stable security definer set search_path = public as $$
  select c.account_id, c.buzon_id
    from public.conta_cyn_correo c
    join public.conta_crm_canal_buzon b on b.id = c.buzon_id and b.account_id = c.account_id and b.compartido is true and b.estado = 'conectada' and b.correo ilike 'contacto@%'
   where c.activa
   order by c.pasada_at nulls first
$$;

-- De estos correos, los que ya no hay que mirar.
create or replace function public.conta_cyn_correo_mirados(p_buzon uuid, p_ids text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(gmail_id), '{}') from public.conta_cyn_correo_mirado where buzon_id = p_buzon and gmail_id = any (p_ids) and (resultado <> 'error' or intentos >= 3)
$$;

-- Devuelve cuántos intentos lleva. El intento se apunta antes de bajar nada, como «error»: un correo que tumba la pasada no la para para siempre.
create or replace function public.conta_cyn_correo_mirado(p_buzon uuid, p_gmail text, p_resultado text, p_asunto text default null, p_enviado timestamptz default null) returns integer
language sql security definer set search_path = public as $$
  insert into public.conta_cyn_correo_mirado as m (buzon_id, gmail_id, account_id, resultado, asunto, enviado_at)
  select c.buzon_id, p_gmail, c.account_id, p_resultado, case when p_resultado = 'error' then left(p_asunto, 300) end, p_enviado
    from public.conta_cyn_correo c where c.buzon_id = p_buzon
  on conflict (buzon_id, gmail_id) do update set resultado = excluded.resultado, asunto = excluded.asunto, enviado_at = coalesce(excluded.enviado_at, m.enviado_at),
    intentos = m.intentos + case when excluded.resultado = 'error' then 1 else 0 end, mirado_at = now()
  returning intentos
$$;

create or replace function public.conta_cyn_correo_pasada(p_buzon uuid, p_fallo text default null) returns void
language sql security definer set search_path = public as $$
  update public.conta_cyn_correo set pasada_at = now(), fallo = left(p_fallo, 300) where buzon_id = p_buzon
$$;

-- p_huella: la del PDF. p_dato: {organismo, tipo, asunto, referencia, nif, nombre, puesta, notificada, hasta, plazo, resumen, correo_asunto, correo_at, leido, recibido}.
-- Las fechas, AAAA-MM-DD ya comprobadas por la función. p_archivos: [{ruta, nombre, tipo_mime, bytes}], ya subidos a conta-crm.
create or replace function public.conta_cyn_correo_apuntar(p_cuenta uuid, p_buzon uuid, p_huella text, p_dato jsonb, p_archivos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_party uuid; v_por text := 'NIF'; v_ref text := 'correo:' || p_huella; v_via text; v_tipo text := coalesce(p_dato ->> 'tipo', 'otra');
  v_correo timestamptz := least(coalesce((p_dato ->> 'correo_at')::timestamptz, now()), now()); v_puesta timestamptz;
  v_org text := coalesce(left(nullif(btrim(p_dato ->> 'organismo'), ''), 200), 'Organismo sin decir');
  v_num text := left(nullif(btrim(p_dato ->> 'referencia'), ''), 120); v_notificada date := (p_dato ->> 'notificada')::date;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor apunta lo que recoge del correo.' using errcode = '42501'; end if;
  if not exists (select 1 from public.conta_cyn_correo where buzon_id = p_buzon and account_id = p_cuenta) then
    raise exception 'Ese buzón no es de esta cuenta.' using errcode = '42501';
  end if;
  if exists (select 1 from jsonb_array_elements(p_archivos) a where coalesce(a ->> 'ruta', '') not like p_cuenta::text || '/%') then
    raise exception 'La ruta de un documento no es de esta cuenta.' using errcode = '42501';
  end if;

  if nullif(btrim(p_dato ->> 'nif'), '') is not null then v_party := public._conta_msnotifica_cliente(p_cuenta, array[p_dato ->> 'nif']); end if;
  if v_party is null and nullif(btrim(p_dato ->> 'nombre'), '') is not null then
    v_party := public._conta_msnotifica_cliente_nombre(p_cuenta, p_dato ->> 'nombre'); v_por := 'nombre';
  end if;
  -- La que alguien ha mandado a contacto@ (no la que reenvió el despacho) solo entra si es de un cliente reconocido.
  if v_party is null and coalesce((p_dato ->> 'recibido')::boolean, false) then return jsonb_build_object('resultado', 'no_es'); end if;
  -- El mismo documento, o el mismo acto en otro PDF (misma referencia, tipo, cliente y día).
  select n.id into v_id from public.conta_cyn_notificacion n
   where n.account_id = p_cuenta and n.origen = 'correo'
     and (n.origen_ref = v_ref or (v_party is not null and v_num is not null and v_notificada is not null and n.party_id = v_party and n.referencia = v_num and n.tipo = v_tipo
                                   and (n.propuesta ->> 'abierta')::date = v_notificada))
   order by n.creado_at limit 1;
  if v_id is not null then return jsonb_build_object('resultado', 'repetida', 'notificacion_id', v_id); end if;

  v_via := case when v_org ~* '(seguridad social|tgss|inss)' then 'seg_social' else 'otra' end;
  v_puesta := least(coalesce((coalesce((p_dato ->> 'puesta')::date, v_notificada) + time '09:00') at time zone 'Europe/Madrid', v_correo), v_correo);
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, tipo, asunto, detalle, referencia, puesta_at, abrir_hasta, responsable_id, origen, origen_ref, notificado, propuesta)
  values (p_cuenta, v_party, v_org, v_via, v_tipo, coalesce(left(nullif(btrim(p_dato ->> 'asunto'), ''), 300), 'Notificación sin asunto'),
          left(replace(concat_ws(E'\n\n',
            'Recogida del correo de contacto@ del ' || to_char(v_correo at time zone 'Europe/Madrid', 'DD/MM/YYYY') || coalesce(', «' || left(nullif(btrim(p_dato ->> 'correo_asunto'), ''), 200) || '»', '') || '.',
            case when coalesce((p_dato ->> 'leido')::boolean, true) then null else 'Sumied no ha podido leer el documento: los datos salen del asunto del correo.' end,
            case when v_party is null then 'Sumied no ha podido saber de qué cliente es: míralo en el documento.'
                 else 'Cliente encontrado por su ' || v_por || ': compruébalo con el documento.' end,
            'Plazo que dice el documento: ' || nullif(btrim(p_dato ->> 'plazo'), ''),
            nullif(btrim(p_dato ->> 'resumen'), '')), '-----BEGIN', ''), 1000),
          v_num, v_puesta, v_puesta + interval '10 days', public._conta_cyn_responsable(p_cuenta, v_party, v_via), 'correo', v_ref,
          left(nullif(btrim(p_dato ->> 'nombre'), ''), 200),
          nullif(jsonb_strip_nulls(jsonb_build_object('abierta', v_notificada, 'hasta', (p_dato ->> 'hasta')::date, 'plazo', left(nullif(btrim(p_dato ->> 'plazo'), ''), 300))), '{}'::jsonb))
  returning id into v_id;
  perform public._conta_msnotifica_colgar(p_cuenta, v_id, p_archivos);
  return jsonb_build_object('resultado', 'traida', 'notificacion_id', v_id, 'con_cliente', v_party is not null);
end $$;

-- ── 4 · La pantalla: cómo va, encender y apagar ──────────────────────────────────────────────────────────────────────

create or replace function public.conta_cyn_correo_estado(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then raise exception 'Esta cuenta no es tuya.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'puede', coalesce(public._conta_crm_admin_de(p_cuenta), false),
    'conectado', exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.compartido is true and b.estado = 'conectada' and b.correo ilike 'contacto@%'),
    'activa', exists (select 1 from public.conta_cyn_correo c where c.account_id = p_cuenta and c.activa),
    'pasada_at', (select max(pasada_at) from public.conta_cyn_correo where account_id = p_cuenta),
    'fallo', (select max(fallo) from public.conta_cyn_correo where account_id = p_cuenta and activa),
    'traidas', (select count(*) from public.conta_cyn_notificacion where account_id = p_cuenta and origen = 'correo'),
    'mirados', (select count(*) from public.conta_cyn_correo_mirado where account_id = p_cuenta),
    'sin_leer', coalesce((select jsonb_agg(jsonb_build_object('asunto', m.asunto, 'enviado_at', m.enviado_at) order by m.enviado_at desc)
                            from public.conta_cyn_correo_mirado m where m.account_id = p_cuenta and m.resultado = 'error' and m.intentos >= 3), '[]'));
end $$;

create or replace function public.conta_cyn_correo_encender(p_cuenta uuid, p_activa boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then raise exception 'Solo quien administra los ajustes del despacho cambia la recogida del correo.' using errcode = '42501'; end if;
  insert into public.conta_cyn_correo as c (buzon_id, account_id, activa, cambiado_por)
  select b.id, b.account_id, true, auth.uid() from public.conta_crm_canal_buzon b
   where p_activa and b.account_id = p_cuenta and b.compartido is true and b.estado = 'conectada' and b.correo ilike 'contacto@%'
  on conflict (buzon_id) do update set activa = true, cambiado_at = now(), cambiado_por = auth.uid();
  if p_activa and not found then raise exception 'contacto@ no está conectado al CRM: conéctalo primero en sus ajustes.' using errcode = '22023'; end if;
  if not p_activa then update public.conta_cyn_correo set activa = false, cambiado_at = now(), cambiado_por = auth.uid() where account_id = p_cuenta; end if;
  return p_activa;
end $$;

create or replace function public.conta_cyn_correo_despertar() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_cyn_correo_toca()) then return false; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-cyn-correo.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-cyn-correo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
  return true;
end $$;

revoke all on function public.conta_cyn_correo_estado(uuid), public.conta_cyn_correo_encender(uuid, boolean) from public, anon;
grant execute on function public.conta_cyn_correo_estado(uuid), public.conta_cyn_correo_encender(uuid, boolean) to authenticated;
revoke all on function public._conta_cyn_correo_callada(), public.conta_cyn_correo_toca(), public.conta_cyn_correo_mirados(uuid, text[]), public.conta_cyn_correo_mirado(uuid, text, text, text, timestamptz),
  public.conta_cyn_correo_pasada(uuid, text), public.conta_cyn_correo_apuntar(uuid, uuid, text, jsonb, jsonb), public.conta_cyn_correo_despertar() from public, anon, authenticated;
grant execute on function public.conta_cyn_correo_toca(), public.conta_cyn_correo_mirados(uuid, text[]), public.conta_cyn_correo_mirado(uuid, text, text, text, timestamptz),
  public.conta_cyn_correo_pasada(uuid, text), public.conta_cyn_correo_apuntar(uuid, uuid, text, jsonb, jsonb), public.conta_cyn_correo_despertar() to service_role;

-- ── 5 · Encendida donde contacto@ ya está conectado, y su reloj ──────────────────────────────────────────────────────

insert into public.conta_cyn_correo (buzon_id, account_id, activa)
select b.id, b.account_id, true from public.conta_crm_canal_buzon b
 where b.compartido is true and b.estado = 'conectada' and b.correo ilike 'contacto@%' and public.cuenta_puede_salir(b.account_id)
on conflict (buzon_id) do nothing;

do $$ begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-cyn-correo') then perform cron.unschedule('conta-cyn-correo'); end if;
      perform cron.schedule('conta-cyn-correo', '3-59/10 * * * *', $cron$select public.conta_cyn_correo_despertar()$cron$);
    else raise notice 'COR1: falta cron_secret en el Vault. No se crea el cron.';
    end if;
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
