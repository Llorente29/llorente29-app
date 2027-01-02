-- supabase/migrations/20270102T1000_b8ucmc_waf1_ficheros_de_whatsapp.sql
--
-- WAF1 · LOS FICHEROS QUE LLEGAN POR WHATSAPP, A LA CARPETA DEL CLIENTE (Julio, 02/01/2027: «garantizamos que la documentación llega a su sitio»).
-- Los clientes escriben al WhatsApp del despacho, que atiende Bitrix24. Sumied copiaba de ahí solo el texto: una foto o un PDF sin texto ni se
-- apuntaba. Ahora cada mensaje de un cliente con ficheros tiene UNA fila con lo que ha pasado con cada uno, como los correos (CTL1).
--   · La copia de Bitrix24 (conta-crm-bitrix-copia, solo lee) deja aquí cada mensaje con ficheros, desde el día en que se cuadra el correo.
--   · conta-drive-guardar los baja (solo lee) y los copia a la carpeta del cliente. Lo que no puede, queda en «falta» con su porqué.
--   · conta_drive_whatsapp_contacto: lo que una persona ha dicho de un teléfono: «siempre es de este cliente» o «no manda documentación».
-- Solo AÑADE: dos tablas, funciones nuevas y un reloj nuevo. No cambia ninguna función. En Bitrix24 no se escribe nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1000_b8ucmc_waf1_ficheros_de_whatsapp.down.sql

set local lock_timeout = '5s';

create table if not exists public.conta_drive_whatsapp (
  account_id uuid not null references public.accounts(id) on delete cascade,
  ref text not null check (ref ~ '^bitrix:[0-9]{1,20}$'),
  contacto text, -- el teléfono, normalizado; nulo si no se sabe
  nombre text,
  registro_id uuid,
  momento_at timestamptz not null,
  archivos jsonb not null check (jsonb_typeof(archivos) = 'array'),
  party_id uuid references public.party(id) on delete set null,
  estado text not null default 'reintentar' check (estado in ('mirando', 'reintentar', 'completo', 'falta', 'otros', 'cerrado')),
  motivo text,
  adjuntos jsonb not null default '[]'::jsonb,
  carpetas jsonb,
  crear_carpeta boolean not null default false,
  intentos integer not null default 0,
  visto_at timestamptz not null default now(),
  repasado_at timestamptz not null default now(),
  decidido_por text,
  decidido_at timestamptz,
  primary key (account_id, ref)
);
comment on table public.conta_drive_whatsapp is
  'WAF1 · Cada mensaje de WhatsApp de un cliente con ficheros y qué ha pasado con cada uno. Mismos estados y motivos que conta_drive_correo. archivos: los de Bitrix24 (id, nombre, bytes).';
alter table public.conta_drive_whatsapp enable row level security;
revoke all on public.conta_drive_whatsapp from anon, authenticated;
grant all on public.conta_drive_whatsapp to service_role;
create index if not exists conta_drive_whatsapp_abiertos on public.conta_drive_whatsapp (account_id, estado, momento_at) where estado not in ('completo', 'cerrado');

create table if not exists public.conta_drive_whatsapp_contacto (
  account_id uuid not null references public.accounts(id) on delete cascade,
  contacto text not null,
  party_id uuid references public.party(id) on delete cascade,
  decidido_por text,
  decidido_at timestamptz not null default now(),
  primary key (account_id, contacto)
);
comment on table public.conta_drive_whatsapp_contacto is
  'WAF1 · Lo que una persona ha dicho de un teléfono. Con cliente: lo que mande es suyo. Sin cliente: no manda documentación y no se avisa.';
alter table public.conta_drive_whatsapp_contacto enable row level security;
revoke all on public.conta_drive_whatsapp_contacto from anon, authenticated;
grant all on public.conta_drive_whatsapp_contacto to service_role;

-- ── Lo que usan las funciones del servidor ───────────────────────────────────

-- Desde cuándo se guardan: lo mismo que el correo. Nulo: el guardado en Drive está apagado o sin conectar.
create or replace function public._conta_drive_whatsapp_desde(p_cuenta uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce(control_desde, guardar_desde) from public.conta_drive_conexion where account_id = p_cuenta and activa and estado = 'conectada'
$$;

-- Los mensajes con ficheros de una conversación de Bitrix24. Uno ya apuntado no se toca. Devuelve cuántos son nuevos.
create or replace function public._conta_drive_whatsapp_llegan(p_cuenta uuid, p_chat jsonb, p_mensajes jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_desde timestamptz := public._conta_drive_whatsapp_desde(p_cuenta); v_reg uuid; v_tel text; v_n int;
begin
  if v_desde is null then return 0; end if;
  if nullif(p_chat->>'ficha', '') is not null then
    select id, telefono into v_reg, v_tel from public.conta_crm_registro where account_id = p_cuenta and externo_crm = 'bitrix24' and externo_id = p_chat->>'ficha' limit 1;
  end if;
  v_tel := public._conta_crm_tel(coalesce(nullif(p_chat->>'contacto', ''), v_tel));
  insert into public.conta_drive_whatsapp (account_id, ref, contacto, nombre, registro_id, momento_at, archivos)
  select p_cuenta, 'bitrix:' || (m->>'id'), v_tel, left(nullif(btrim(p_chat->>'nombre'), ''), 200), v_reg, (m->>'momento')::timestamptz, m->'ficheros'
    from jsonb_array_elements(p_mensajes) m
   where m->>'id' ~ '^[0-9]{1,20}$' and (m->>'momento')::timestamptz >= v_desde and jsonb_array_length(m->'ficheros') > 0
  on conflict (account_id, ref) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- De quién es: lo que dijo una persona, su ficha o los clientes con ese teléfono. Con varios no se elige.
create or replace function public._conta_drive_whatsapp_cliente(p_cuenta uuid, p_contacto text, p_registro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r record; v_party uuid; v_ids uuid[];
begin
  if p_contacto is not null then
    select * into r from public.conta_drive_whatsapp_contacto where account_id = p_cuenta and contacto = p_contacto;
    if found then
      return jsonb_build_object('party', r.party_id, 'motivo', case when r.party_id is null then 'ignorado' end, 'candidatos', '[]'::jsonb);
    end if;
  end if;
  select pa.id into v_party from public.conta_crm_registro g join public.party pa on pa.id = g.party_id and pa.account_id = g.account_id
   where g.id = p_registro and g.account_id = p_cuenta;
  if v_party is null and p_contacto is not null then
    select array_agg(distinct pa.id) into v_ids from (
      select g.party_id from public.conta_crm_registro g where g.account_id = p_cuenta and g.telefono = p_contacto and g.party_id is not null and g.archivado_at is null
      union select d.party_id from public.conta_crm_cliente_dato d where d.account_id = p_cuenta and d.datos ->> 'telefono' = p_contacto
      union select c.cliente_party_id from public.conta_crm_canal_conversacion c
             where c.account_id = p_cuenta and c.canal = 'whatsapp' and c.contacto = ltrim(p_contacto, '+') and c.cliente_party_id is not null
    ) q join public.party pa on pa.id = q.party_id and pa.account_id = p_cuenta;
    if cardinality(v_ids) = 1 then v_party := v_ids[1]; end if;
  end if;
  if v_party is not null then return jsonb_build_object('party', v_party, 'motivo', null, 'candidatos', '[]'::jsonb); end if;
  if coalesce(cardinality(v_ids), 0) > 1 then
    return jsonb_build_object('party', null, 'motivo', 'varios_clientes', 'candidatos',
      (select jsonb_agg(jsonb_build_object('id', pa.id, 'nombre', pa.name) order by pa.name) from public.party pa where pa.id = any (v_ids) and pa.account_id = p_cuenta));
  end if;
  return jsonb_build_object('party', null, 'motivo', 'sin_cliente', 'candidatos', '[]'::jsonb);
end $$;

-- Lo que toca copiar ahora, con su cliente. Lo que ya tiene cliente o carpeta vuelve solo; lo que falló, cada 6 horas.
create or replace function public._conta_drive_whatsapp_toca(p_cuenta uuid, p_limite integer default 15) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  update public.conta_drive_whatsapp set estado = 'falta', motivo = 'fallo' where account_id = p_cuenta and estado = 'mirando' and intentos >= 3;
  update public.conta_drive_whatsapp set estado = 'reintentar', intentos = 0 where account_id = p_cuenta and estado = 'falta' and motivo = 'fallo' and visto_at < now() - interval '6 hours';
  update public.conta_drive_whatsapp d set estado = 'reintentar', intentos = 0 where d.account_id = p_cuenta and d.estado = 'falta' and d.motivo = 'carpeta_dudosa'
     and exists (select 1 from public.conta_drive_cliente k where k.account_id = p_cuenta and k.party_id = d.party_id);
  with cola as (
    select ref from public.conta_drive_whatsapp where account_id = p_cuenta and estado = 'falta' and motivo in ('sin_cliente', 'varios_clientes') order by repasado_at limit 60
  ), mirados as materialized (
    select c.ref, public._conta_drive_whatsapp_cliente(p_cuenta, c.contacto, c.registro_id) ->> 'party' is not null as ya
      from public.conta_drive_whatsapp c join cola on cola.ref = c.ref where c.account_id = p_cuenta
  )
  update public.conta_drive_whatsapp c set repasado_at = now(), estado = case when m.ya then 'reintentar' else c.estado end, intentos = case when m.ya then 0 else c.intentos end
    from mirados m where c.account_id = p_cuenta and c.ref = m.ref;
  select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('quien', public._conta_drive_whatsapp_cliente(p_cuenta, x.contacto, x.registro_id))), '[]'::jsonb) into v from (
    select ref, contacto, registro_id, momento_at, archivos, party_id, adjuntos, crear_carpeta from public.conta_drive_whatsapp
     where account_id = p_cuenta and estado in ('reintentar', 'mirando')
     order by estado = 'mirando', visto_at, momento_at desc limit greatest(1, least(coalesce(p_limite, 15), 50))) x;
  return v;
end $$;

create or replace function public._conta_drive_whatsapp_apuntar(p jsonb) returns void
language sql security definer set search_path = public as $$
  update public.conta_drive_whatsapp d set
    party_id = coalesce((select pa.id from public.party pa where pa.id = nullif(p->>'party_id', '')::uuid and pa.account_id = d.account_id), d.party_id),
    estado = p->>'estado', motivo = p->>'motivo', carpetas = p->'carpetas',
    adjuntos = case when p ? 'adjuntos' then p->'adjuntos' else d.adjuntos end,
    intentos = case when p->>'estado' <> 'mirando' or p ? 'adjuntos' then 0 else d.intentos + 1 end,
    visto_at = now()
  where d.account_id = (p->>'cuenta')::uuid and d.ref = p->>'ref' and (d.estado <> 'cerrado' or p->>'estado' = 'completo')
$$;

revoke all on function public._conta_drive_whatsapp_desde(uuid), public._conta_drive_whatsapp_llegan(uuid, jsonb, jsonb), public._conta_drive_whatsapp_cliente(uuid, text, uuid),
  public._conta_drive_whatsapp_toca(uuid, integer), public._conta_drive_whatsapp_apuntar(jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_whatsapp_desde(uuid), public._conta_drive_whatsapp_llegan(uuid, jsonb, jsonb), public._conta_drive_whatsapp_cliente(uuid, text, uuid),
  public._conta_drive_whatsapp_toca(uuid, integer), public._conta_drive_whatsapp_apuntar(jsonb) to service_role;

-- ── La pantalla (administrador o encargado) ──────────────────────────────────

-- La misma forma que conta_drive_control_leer: las filas van a la misma lista, con «buzon» nulo y la ref en «gmail_id».
create or replace function public.conta_drive_whatsapp_leer(p_cuenta uuid, p_cuantos integer default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_lista jsonb; v_cuentas jsonb;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) into v_cuentas from (
    select estado || coalesce(':' || case when estado = 'falta' then motivo end, '') k, count(*) n from public.conta_drive_whatsapp where account_id = p_cuenta group by 1) q;
  select coalesce(jsonb_agg(x order by x.momento_at desc), '[]'::jsonb) into v_lista from (
    select null::uuid as buzon, d.ref as gmail_id, d.momento_at, coalesce(d.contacto, d.nombre) as de, d.nombre as asunto, d.estado, d.motivo, d.adjuntos, d.carpetas, d.party_id, pa.name as cliente, 'WhatsApp' as en,
           case when d.motivo = 'varios_clientes' then public._conta_drive_whatsapp_cliente(p_cuenta, d.contacto, d.registro_id) -> 'candidatos' end as candidatos
      from public.conta_drive_whatsapp d left join public.party pa on pa.id = d.party_id and pa.account_id = d.account_id
     where d.account_id = p_cuenta and d.estado in ('falta', 'otros', 'reintentar', 'mirando')
     order by (d.estado = 'falta') desc, d.momento_at desc limit greatest(1, least(coalesce(p_cuantos, 300), 1000))) x;
  return jsonb_build_object('cuentas', v_cuentas, 'lista', v_lista);
end $$;

-- Lo que decide una persona, como en conta_drive_control_decidir. Devuelve cuántos mensajes cambia.
create or replace function public.conta_drive_whatsapp_decidir(p_cuenta uuid, p_ref text, p_accion text, p_party uuid default null, p_siempre boolean default false,
                                                                p_quien text default null, p_carpeta text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; v_n int := 0;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  select * into d from public.conta_drive_whatsapp where account_id = p_cuenta and ref = p_ref for update;
  if not found then raise exception 'Ese mensaje no está en la lista de esta cuenta.' using errcode = 'P0002'; end if;
  if p_accion = 'reintentar' then
    update public.conta_drive_whatsapp set estado = 'reintentar', intentos = 0, visto_at = now() where account_id = p_cuenta and ref = p_ref;
    v_n := 1;
  elsif p_accion = 'cliente' then
    if not exists (select 1 from public.party where id = p_party and account_id = p_cuenta) then
      raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002';
    end if;
    update public.conta_drive_whatsapp set party_id = p_party, estado = 'reintentar', intentos = 0, visto_at = now(), decidido_por = left(p_quien, 200), decidido_at = now()
     where account_id = p_cuenta and ref = p_ref;
    v_n := 1;
    if p_siempre and d.contacto is not null then
      insert into public.conta_drive_whatsapp_contacto (account_id, contacto, party_id, decidido_por) values (p_cuenta, d.contacto, p_party, left(p_quien, 200))
      on conflict (account_id, contacto) do update set party_id = excluded.party_id, decidido_por = excluded.decidido_por, decidido_at = now();
      update public.conta_drive_whatsapp set estado = 'reintentar', intentos = 0, visto_at = now()
       where account_id = p_cuenta and contacto = d.contacto and estado = 'falta' and party_id is null and motivo in ('sin_cliente', 'varios_clientes');
      get diagnostics v_n = row_count; v_n := v_n + 1;
    end if;
  elsif p_accion = 'carpeta' then
    if d.party_id is null or d.motivo is distinct from 'carpeta_dudosa' then raise exception 'Ese mensaje no está esperando una carpeta.' using errcode = '22023'; end if;
    if p_carpeta is not null then
      if not exists (select 1 from jsonb_array_elements(coalesce(d.carpetas, '[]'::jsonb)) x where x->>'id' = p_carpeta) then raise exception 'Esa carpeta no es una de las propuestas.' using errcode = '22023'; end if;
      if exists (select 1 from public.conta_drive_cliente where account_id = p_cuenta and folder_id = p_carpeta and party_id <> d.party_id) then
        raise exception 'Esa carpeta ya es de otro cliente.' using errcode = '23505';
      end if;
      perform public._conta_drive_cliente_apuntar(p_cuenta, d.party_id, p_carpeta, (select x->>'nombre' from jsonb_array_elements(d.carpetas) x where x->>'id' = p_carpeta limit 1), 'apuntada', p_quien);
    end if;
    update public.conta_drive_whatsapp set estado = 'reintentar', crear_carpeta = p_carpeta is null, intentos = 0, visto_at = now(), decidido_por = left(p_quien, 200), decidido_at = now()
     where account_id = p_cuenta and party_id = d.party_id and estado = 'falta' and motivo = 'carpeta_dudosa';
    get diagnostics v_n = row_count;
  elsif p_accion = 'cerrar' then
    update public.conta_drive_whatsapp set estado = 'cerrado', decidido_por = left(p_quien, 200), decidido_at = now() where account_id = p_cuenta and ref = p_ref;
    v_n := 1;
  elsif p_accion = 'ignorar' then
    if d.contacto is null or d.party_id is not null then
      raise exception 'Solo se puede ignorar un teléfono que no es de ningún cliente.' using errcode = '22023';
    end if;
    insert into public.conta_drive_whatsapp_contacto (account_id, contacto, party_id, decidido_por) values (p_cuenta, d.contacto, null, left(p_quien, 200))
    on conflict (account_id, contacto) do update set party_id = null, decidido_por = excluded.decidido_por, decidido_at = now();
    update public.conta_drive_whatsapp set estado = 'cerrado', motivo = 'ignorado', decidido_por = left(p_quien, 200), decidido_at = now()
     where account_id = p_cuenta and contacto = d.contacto and party_id is null and estado <> 'completo';
    get diagnostics v_n = row_count;
  else raise exception 'Acción que no vale: %.', p_accion using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'correos', v_n);
end $$;

revoke all on function public.conta_drive_whatsapp_leer(uuid, integer), public.conta_drive_whatsapp_decidir(uuid, text, text, uuid, boolean, text, text) from public, anon;
grant execute on function public.conta_drive_whatsapp_leer(uuid, integer), public.conta_drive_whatsapp_decidir(uuid, text, text, uuid, boolean, text, text) to authenticated, service_role;

-- ── El aviso de cada mañana ──────────────────────────────────────────────────

-- Cuántos faltan y por qué. Y si la copia de Bitrix24 no corre, falla o no puede leer las conversaciones, que puede faltar alguno más.
create or replace function public._conta_drive_whatsapp_aviso() returns integer
language plpgsql security definer set search_path = public as $$
declare c record; v_n int := 0; v_total int; v_lineas text; v_parada boolean;
begin
  for c in select k.account_id, b.ultima_pasada_at, b.ultimo_error, b.ultima_pasada from public.conta_drive_conexion k join public.conta_crm_bitrix_copia b on b.account_id = k.account_id and b.encendida
            where k.activa and k.estado = 'conectada' loop
    select coalesce(sum(n), 0), string_agg('· ' || n || ' · ' || porque, chr(10) order by n desc) into v_total, v_lineas from (
      select case d.motivo when 'sin_cliente' then 'no se sabe de qué cliente es ese teléfono' when 'varios_clientes' then 'el teléfono es de varios clientes: hay que elegir'
               when 'carpeta_dudosa' then 'puede que el cliente ya tenga carpeta con otro nombre: hay que elegir' when 'cliente_apagado' then 'el cliente tiene apagada su carpeta'
               when 'fallo' then 'ha fallado tres veces' else 'algún fichero no se ha podido copiar' end porque, count(*) n
        from public.conta_drive_whatsapp d where d.account_id = c.account_id and d.estado = 'falta' group by 1) q;
    v_parada := c.ultima_pasada_at is null or c.ultima_pasada_at < now() - interval '6 hours' or c.ultimo_error is not null or c.ultima_pasada ->> 'avisos' like '%conversaciones de WhatsApp%';
    if v_total > 0 or v_parada then
      perform public._queue_system_alert('drive_guardar',
        case when v_total = 1 then '1 mensaje de WhatsApp con documentos que no han llegado a su sitio'
             when v_total > 1 then v_total || ' mensajes de WhatsApp con documentos que no han llegado a su sitio'
             else 'La copia de los documentos de WhatsApp está parada' end,
        case when v_total > 0 then v_lineas || chr(10) || chr(10) else '' end
          || case when v_parada then 'OJO: la última copia de Bitrix24 (' || coalesce(to_char(c.ultima_pasada_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), 'ninguna todavía')
               || ') no ha podido leer las conversaciones: puede faltar alguno más en esta lista.' || chr(10) || chr(10) else '' end
          || 'Se ven uno a uno, con su porqué, en Administración › Configuración › Automatización.',
        'drive_whatsapp_' || c.account_id, interval '20 hours');
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public._conta_drive_whatsapp_aviso() from public, anon, authenticated;
grant execute on function public._conta_drive_whatsapp_aviso() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-whatsapp-aviso') then perform cron.unschedule('conta-drive-whatsapp-aviso'); end if;
    perform cron.schedule('conta-drive-whatsapp-aviso', '35 6 * * *', $cron$select public._conta_drive_whatsapp_aviso()$cron$);
  end if;
end $$;
