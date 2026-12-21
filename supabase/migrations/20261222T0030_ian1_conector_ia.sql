-- supabase/migrations/20261222T0030_ian1_conector_ia.sql
--
-- IAN1 (Julio, 21/12) · EL CONECTOR DE SUMIED PARA LA IA DE CADA USUARIO (su Claude o su ChatGPT), primera entrega: SOLO LEE.
-- La IA la paga cada cliente con su suscripción. Sumied pone una dirección (…/mcp), pide permiso a la persona y contesta a
-- tres consultas: buscar un cliente, ver su ficha y ver lo que debe. La función del servidor es conta-conector.
--
-- LAS PUERTAS, en orden:
--   1 · El despacho lo tiene ENCENDIDO (conta_conector_ajuste.activo; nace apagado; lo cambia un administrador).
--   2 · La persona dio su permiso (conta_conector_permiso) y nadie lo ha cortado.
--   3 · Sigue activa en el despacho, sin baja ni caducidad (conta_conector_entrar lo mira en CADA petición).
--   4 · No ha pasado el tope del día (conta_conector_tope).
--   5 · Las consultas corren con la sesión de ESA persona: su RLS, sus permisos y el despacho que tiene abierto.
-- La IA nunca recibe la sesión de Sumied: solo una llave que no sirve más que en conta-conector. Aquí se guarda su huella
-- (sha256), nunca la llave.
--
-- Todo lo de conta_conector_* lo llama solo el servidor (service_role), que antes comprueba quién es la persona. Las tres
-- consultas (conta_crm_conector_* y conta_cobro_conector_*) las llama la persona: se llaman así para que la puerta de los
-- permisos (_acc_clasificar) las ponga en Despacho y en Facturación.
--
-- Solo AÑADE: ninguna tabla, función ni fila existente cambia. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T0030_ian1_conector_ia.down.sql

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_conector_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  activo boolean not null default false,
  cambiado_por uuid,
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_conector_ajuste is 'IAN1 · Si el despacho deja conectar la IA de sus usuarios. Sin fila: apagado.';

create table if not exists public.conta_conector_cliente (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  vueltas text[] not null check (cardinality(vueltas) between 1 and 5),
  creado_at timestamptz not null default now()
);
comment on table public.conta_conector_cliente is 'IAN1 · Las aplicaciones de IA que se han dado de alta (registro automático de OAuth) con sus direcciones de vuelta. No es de ninguna cuenta y no da acceso a nada.';

create table if not exists public.conta_conector_permiso (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.conta_conector_cliente(id) on delete cascade,
  creado_at timestamptz not null default now(),
  ultimo_uso_at timestamptz,
  cortado_at timestamptz,
  cortado_por uuid
);
create index if not exists conta_conector_permiso_persona_idx on public.conta_conector_permiso (account_id, user_id) where cortado_at is null;
comment on table public.conta_conector_permiso is 'IAN1 · Cada permiso que una persona ha dado a su IA, en un despacho. Cortado no vuelve: se conecta otra vez.';

create table if not exists public.conta_conector_codigo (
  huella text primary key check (huella ~ '^[0-9a-f]{64}$'),
  permiso_id uuid not null references public.conta_conector_permiso(id) on delete cascade,
  vuelta text not null,
  reto text not null,
  caduca_at timestamptz not null,
  usado_at timestamptz
);
comment on table public.conta_conector_codigo is 'IAN1 · El código de un solo uso que vuelve a la IA tras dar permiso (5 minutos). Solo su huella.';

create table if not exists public.conta_conector_llave (
  huella text primary key check (huella ~ '^[0-9a-f]{64}$'),
  permiso_id uuid not null references public.conta_conector_permiso(id) on delete cascade,
  tipo text not null check (tipo in ('acceso', 'refresco')),
  caduca_at timestamptz not null,
  usada_at timestamptz,
  creada_at timestamptz not null default now()
);
create index if not exists conta_conector_llave_permiso_idx on public.conta_conector_llave (permiso_id);
comment on table public.conta_conector_llave is 'IAN1 · Las llaves de la IA: de acceso (1 hora) y de refresco (60 días, una sola vez). Solo su huella.';

create table if not exists public.conta_conector_peticion (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  permiso_id uuid references public.conta_conector_permiso(id) on delete set null,
  consulta text not null check (consulta ~ '^[a-z_]{2,40}$'),
  party_id uuid references public.party(id) on delete set null,
  ok boolean,
  filas integer,
  creada_at timestamptz not null default now()
);
create index if not exists conta_conector_peticion_dia_idx on public.conta_conector_peticion (account_id, user_id, creada_at desc);
comment on table public.conta_conector_peticion is 'IAN1 · El rastro: quién preguntó, qué consulta, sobre qué cliente y si salió. Sin el texto de la pregunta ni la respuesta.';

do $$
declare t text;
begin
  foreach t in array array['conta_conector_ajuste', 'conta_conector_cliente', 'conta_conector_permiso', 'conta_conector_codigo', 'conta_conector_llave', 'conta_conector_peticion'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- ── 2 · Lo de dentro (solo el servidor) ─────────────────────────────────────────────────────────────────────────────
-- Peticiones por persona y día (hora de Madrid).
create or replace function public.conta_conector_tope() returns integer language sql immutable set search_path = public as $$ select 300 $$;

-- ¿Puede esta persona usar el conector en este despacho? null si sí; si no, por qué.
create or replace function public.conta_conector_porque_no(p_user uuid, p_cuenta uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not exists (select 1 from public.user_profiles up join public.accounts a on a.id = up.account_id
                  where up.user_id = p_user and up.account_id = p_cuenta and up.active and up.suspended_at is null
                    and a.deleted_at is null and a.archived_at is null and coalesce(a.status, 'active') <> 'suspended') then
    return 'Ya no tienes acceso a este despacho en Sumied.';
  end if;
  if exists (select 1 from public.conta_usuario u where u.user_id = p_user and u.account_id = p_cuenta
              and ((u.baja_el is not null and u.baja_el <= v_hoy) or (u.caduca_el is not null and u.caduca_el < v_hoy))) then
    return 'Tu usuario está de baja o ha caducado. Habla con el administrador de tu despacho.';
  end if;
  if not exists (select 1 from public.conta_conector_ajuste j where j.account_id = p_cuenta and j.activo) then
    return 'Tu despacho no tiene encendida la conexión con la IA. La enciende un administrador en Administración › Configuración › Conexión con tu IA.';
  end if;
  return null;
end $$;

create or replace function public.conta_conector_es_admin(p_user uuid, p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_profiles up where up.user_id = p_user and up.account_id = p_cuenta and up.active and up.role = 'admin')
$$;

-- El despacho que la persona tiene abierto (la misma cuenta que _cuenta_activa, preguntada por el servidor).
create or replace function public.conta_conector_cuenta(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', a.id, 'nombre', coalesce(nullif(btrim(a.name), ''), a.legal_name))
    from public.user_profiles up join public.accounts a on a.id = up.account_id
   where up.user_id = p_user and up.active
   order by exists (select 1 from public.user_active_account x where x.user_id = p_user and x.account_id = up.account_id) desc, up.created_at, up.account_id
   limit 1
$$;

-- El nombre y las vueltas de una aplicación dada de alta (la pantalla del permiso lo enseña antes de preguntar).
create or replace function public.conta_conector_app(p_cliente uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nombre', c.nombre, 'vueltas', to_jsonb(c.vueltas)) from public.conta_conector_cliente c where c.id = p_cliente
$$;

-- Lo que enseña la pantalla: encendido o no, mis conexiones y, al administrador, las de todos.
create or replace function public.conta_conector_estado(p_user uuid, p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_admin boolean := public.conta_conector_es_admin(p_user, p_cuenta);
begin
  if not exists (select 1 from public.user_profiles up where up.user_id = p_user and up.account_id = p_cuenta and up.active) then
    raise exception 'Este despacho no es tuyo.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'activo', coalesce((select j.activo from public.conta_conector_ajuste j where j.account_id = p_cuenta), false),
    'es_admin', v_admin, 'tope', public.conta_conector_tope(),
    'conexiones', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'ia', c.nombre, 'mia', p.user_id = p_user,
               'persona', coalesce((select nullif(btrim(up.display_name), '') from public.user_profiles up where up.user_id = p.user_id and up.account_id = p_cuenta limit 1), 'Sin nombre'),
               'creado_at', p.creado_at, 'ultimo_uso_at', p.ultimo_uso_at) order by (p.user_id = p_user) desc, p.creado_at desc)
        from public.conta_conector_permiso p join public.conta_conector_cliente c on c.id = p.cliente_id
       where p.account_id = p_cuenta and p.cortado_at is null and (p.user_id = p_user or v_admin)
         and exists (select 1 from public.conta_conector_llave l where l.permiso_id = p.id and l.tipo = 'refresco' and l.usada_at is null and l.caduca_at > now())), '[]'::jsonb));
end $$;

-- Encender o apagar (un administrador). Apagar corta todas las conexiones del despacho. Devuelve cuántas ha cortado.
create or replace function public.conta_conector_encender(p_user uuid, p_cuenta uuid, p_activo boolean) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_n integer := 0;
begin
  if not public.conta_conector_es_admin(p_user, p_cuenta) then
    raise exception 'Solo un administrador del despacho enciende o apaga la conexión con la IA.' using errcode = '42501';
  end if;
  insert into public.conta_conector_ajuste (account_id, activo, cambiado_por) values (p_cuenta, coalesce(p_activo, false), p_user)
  on conflict (account_id) do update set activo = excluded.activo, cambiado_por = excluded.cambiado_por, cambiado_at = now();
  if not coalesce(p_activo, false) then
    update public.conta_conector_permiso set cortado_at = now(), cortado_por = p_user where account_id = p_cuenta and cortado_at is null;
    get diagnostics v_n = row_count;
  end if;
  return v_n;
end $$;

-- Cortar una conexión: la mía, o la de cualquiera si soy administrador.
create or replace function public.conta_conector_cortar(p_user uuid, p_cuenta uuid, p_permiso uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update public.conta_conector_permiso set cortado_at = now(), cortado_por = p_user
   where id = p_permiso and account_id = p_cuenta and cortado_at is null
     and (user_id = p_user or public.conta_conector_es_admin(p_user, p_cuenta));
  return found;
end $$;

-- El alta de una aplicación de IA. Las direcciones de vuelta ya vienen comprobadas (solo Claude y ChatGPT). Con freno: 300
-- altas en una hora entre todas. Las que en 30 días no han servido para nada se quitan.
create or replace function public.conta_conector_registrar(p_nombre text, p_vueltas text[]) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  delete from public.conta_conector_cliente c where c.creado_at < now() - interval '30 days'
    and not exists (select 1 from public.conta_conector_permiso p where p.cliente_id = c.id);
  if (select count(*) from public.conta_conector_cliente where creado_at > now() - interval '1 hour') >= 300 then
    raise exception 'Demasiadas altas seguidas. Vuelve a intentarlo dentro de una hora.' using errcode = '54000';
  end if;
  insert into public.conta_conector_cliente (nombre, vueltas) values (left(btrim(p_nombre), 80), p_vueltas) returning id into v_id;
  return v_id;
end $$;

-- La persona dice que sí: su permiso y el código de un solo uso.
create or replace function public.conta_conector_autorizar(p_user uuid, p_cuenta uuid, p_cliente uuid, p_vuelta text, p_reto text, p_huella text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_no text := public.conta_conector_porque_no(p_user, p_cuenta);
begin
  if v_no is not null then raise exception '%', v_no using errcode = '42501'; end if;
  if not exists (select 1 from public.conta_conector_cliente c where c.id = p_cliente and p_vuelta = any (c.vueltas)) then
    raise exception 'Esa aplicación no está dada de alta con esa dirección de vuelta.' using errcode = '22023';
  end if;
  if coalesce(p_reto, '') !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Falta la comprobación de la aplicación (PKCE).' using errcode = '22023'; end if;
  insert into public.conta_conector_permiso (account_id, user_id, cliente_id) values (p_cuenta, p_user, p_cliente) returning id into v_id;
  insert into public.conta_conector_codigo (huella, permiso_id, vuelta, reto, caduca_at) values (p_huella, v_id, p_vuelta, p_reto, now() + interval '5 minutes');
  return v_id;
end $$;

-- El código por las dos llaves. Un código usado dos veces corta el permiso (alguien lo ha copiado).
create or replace function public.conta_conector_canjear(p_cliente uuid, p_huella text, p_vuelta text, p_reto text, p_acceso text, p_refresco text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare k public.conta_conector_codigo; p public.conta_conector_permiso;
begin
  select * into k from public.conta_conector_codigo where huella = p_huella for update;
  if k.huella is null then return false; end if;
  select * into p from public.conta_conector_permiso where id = k.permiso_id for update;
  if k.usado_at is not null then
    update public.conta_conector_permiso set cortado_at = coalesce(cortado_at, now()) where id = k.permiso_id;
    return false;
  end if;
  if k.caduca_at <= now() or p.cortado_at is not null or p.cliente_id <> p_cliente or k.vuelta <> p_vuelta or k.reto <> p_reto
     or public.conta_conector_porque_no(p.user_id, p.account_id) is not null then
    return false;
  end if;
  update public.conta_conector_codigo set usado_at = now() where huella = p_huella;
  insert into public.conta_conector_llave (huella, permiso_id, tipo, caduca_at) values
    (p_acceso, p.id, 'acceso', now() + interval '1 hour'), (p_refresco, p.id, 'refresco', now() + interval '60 days');
  return true;
end $$;

-- Renovar: la llave de refresco vale una vez. Si llega otra vez en el primer minuto es un reintento de la IA y se atiende;
-- más tarde es una copia: se corta el permiso.
create or replace function public.conta_conector_renovar(p_cliente uuid, p_huella text, p_acceso text, p_refresco text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare l public.conta_conector_llave; p public.conta_conector_permiso;
begin
  select * into l from public.conta_conector_llave where huella = p_huella and tipo = 'refresco' for update;
  if l.huella is null then return false; end if;
  select * into p from public.conta_conector_permiso where id = l.permiso_id for update;
  if p.cliente_id <> p_cliente or p.cortado_at is not null then return false; end if;
  if l.usada_at is not null and l.usada_at < now() - interval '1 minute' then
    update public.conta_conector_permiso set cortado_at = now() where id = p.id;
    return false;
  end if;
  if l.caduca_at <= now() or public.conta_conector_porque_no(p.user_id, p.account_id) is not null then return false; end if;
  update public.conta_conector_llave set usada_at = coalesce(usada_at, now()) where huella = p_huella;
  -- Las de acceso caducadas ya no sirven: fuera.
  delete from public.conta_conector_llave where permiso_id = p.id and tipo = 'acceso' and caduca_at <= now();
  insert into public.conta_conector_llave (huella, permiso_id, tipo, caduca_at) values
    (p_acceso, p.id, 'acceso', now() + interval '1 hour'), (p_refresco, p.id, 'refresco', now() + interval '60 days');
  return true;
end $$;

-- La IA se desconecta (OAuth revoke): con cualquiera de sus llaves se corta el permiso.
create or replace function public.conta_conector_soltar(p_huella text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update public.conta_conector_permiso p set cortado_at = now() from public.conta_conector_llave l
   where l.huella = p_huella and p.id = l.permiso_id and p.cortado_at is null;
  return found;
end $$;

-- En cada petición: ¿de quién es esta llave? null si no vale (la IA tiene que volver a pedir permiso o renovar).
create or replace function public.conta_conector_entrar(p_huella text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_conector_permiso; v_correo text;
begin
  select x.* into p from public.conta_conector_llave l join public.conta_conector_permiso x on x.id = l.permiso_id
   where l.huella = p_huella and l.tipo = 'acceso' and l.caduca_at > now() and x.cortado_at is null;
  if p.id is null then return null; end if;
  select u.email into v_correo from auth.users u where u.id = p.user_id;
  update public.conta_conector_permiso set ultimo_uso_at = now() where id = p.id and (ultimo_uso_at is null or ultimo_uso_at < now() - interval '1 minute');
  return jsonb_build_object('permiso', p.id, 'cuenta', p.account_id, 'persona', p.user_id, 'correo', v_correo,
    'despacho', (select coalesce(nullif(btrim(a.name), ''), a.legal_name) from public.accounts a where a.id = p.account_id),
    'porque_no', public.conta_conector_porque_no(p.user_id, p.account_id));
end $$;

-- Se apunta ANTES de contestar, y con el tope del día: null si se ha pasado. Una a una por persona, para que no se cuele nadie.
create or replace function public.conta_conector_apuntar(p_permiso uuid, p_consulta text, p_party uuid) returns bigint
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_conector_permiso; v_id bigint;
begin
  select * into p from public.conta_conector_permiso where id = p_permiso and cortado_at is null;
  if p.id is null then raise exception 'Esa conexión está cortada.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conector:' || p.account_id::text || p.user_id::text, 0));
  if (select count(*) from public.conta_conector_peticion x where x.account_id = p.account_id and x.user_id = p.user_id
        and x.creada_at >= (date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid')) >= public.conta_conector_tope() then
    return null;
  end if;
  insert into public.conta_conector_peticion (account_id, user_id, permiso_id, consulta, party_id)
  values (p.account_id, p.user_id, p.id, p_consulta, (select y.id from public.party y where y.id = p_party and y.account_id = p.account_id))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.conta_conector_resultado(p_peticion bigint, p_ok boolean, p_filas integer) returns void
language sql volatile security definer set search_path = public as $$
  update public.conta_conector_peticion set ok = p_ok, filas = p_filas where id = p_peticion
$$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'conta\_conector\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ── 3 · Las tres consultas (la persona, con SU sesión) ──────────────────────────────────────────────────────────────
-- Todas: el despacho pedido tiene que ser el que la persona tiene abierto (en Sumied se trabaja en uno cada vez).

-- Buscar por nombre. Sin NIF, correo ni teléfono. Solo clientes (con ficha en el CRM o con el papel de cliente).
create or replace function public.conta_crm_conector_buscar(p_cuenta uuid, p_texto text) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_palabras text[]; v jsonb; v_total integer;
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN1: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  v_palabras := array(select x from regexp_split_to_table(lower(public.unaccent(left(coalesce(p_texto, ''), 100))), '[^a-z0-9]+') x where x <> '');
  if cardinality(v_palabras) = 0 or length(array_to_string(v_palabras, '')) < 2 then raise exception 'Escribe al menos dos letras del nombre.' using errcode = '22023'; end if;
  with c as (
    select p.id, btrim(p.name) nombre, e.estado,
           (select nullif(btrim(f.fiscal_city), '') from public.customer_fiscal f where f.account_id = p_cuenta and f.party_id = p.id limit 1) ciudad
      from public.party p
      left join public.conta_crm_cliente_estado e on e.account_id = p_cuenta and e.party_id = p.id
     where p.account_id = p_cuenta and p.archived_at is null
       and (e.party_id is not null or exists (select 1 from public.party_role r where r.party_id = p.id and r.account_id = p_cuenta and r.role = 'customer'))
       and not exists (select 1 from unnest(v_palabras) w where strpos(lower(public.unaccent(p.name)), w) = 0)
  ), t as (select c.*, count(*) over () total from c order by (c.estado = 'activo') desc nulls last, c.nombre, c.id limit 20)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'ciudad', t.ciudad, 'estado', t.estado)
                            order by (t.estado = 'activo') desc nulls last, t.nombre, t.id), '[]'), coalesce(max(t.total), 0) into v, v_total from t;
  return jsonb_build_object('clientes', v, 'total', v_total);
end $$;

-- La ficha: el mismo material que ya usa «Resumen IA» (FD17): sin los campos «sensible». El servidor tapa DNI, NIF, IBAN y NAF.
create or replace function public.conta_crm_conector_ficha(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN1: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  return public._conta_crm_ficha_resumen_material(p_cuenta, p_party);
end $$;

-- Lo que debe: lo de conta_impagados (la de «Te deben») de ESE cliente, en cada empresa que le cobra. Las cuentas las hace el
-- motor de siempre en el servidor (_shared/cobros/desgloseCarta.ts).
create or replace function public.conta_cobro_conector_deuda(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_e record; v_i jsonb; v jsonb := '[]'; v_nombre text;
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN1: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  select btrim(p.name) into v_nombre from public.party p where p.id = p_party and p.account_id = p_cuenta;
  if v_nombre is null then raise exception 'IAN1: ese cliente no está en este despacho.' using errcode = 'P0002'; end if;
  for v_e in
    select c.id from public.company c
     where c.account_id = p_cuenta and public._acc_empresa_ok(c.id)
       and (exists (select 1 from public.conta_recibo_control r where r.company_id = c.id and r.party_id = p_party)
            or exists (select 1 from public.conta_deuda_anterior d where d.company_id = c.id and d.party_id = p_party))
     order by c.id
  loop
    v_i := public.conta_impagados(v_e.id, null);
    v := v || jsonb_build_array(jsonb_build_object('company_id', v_e.id, 'empresa', v_i -> 'empresa', 'hoy', v_i -> 'hoy', 'desde', v_i -> 'desde', 'ajustes', v_i -> 'ajustes',
      'cuotas', coalesce((select jsonb_agg(q) from jsonb_array_elements(v_i -> 'cuotas') q where (q ->> 'party_id')::uuid = p_party), '[]'),
      'cobros_sin_cuota', coalesce((select jsonb_agg(s) from jsonb_array_elements(v_i -> 'cobros_sin_cuota') s where (s ->> 'party_id')::uuid = p_party), '[]')));
  end loop;
  return jsonb_build_object('cliente', v_nombre, 'empresas', v);
end $$;

revoke all on function public.conta_crm_conector_buscar(uuid, text), public.conta_crm_conector_ficha(uuid, uuid), public.conta_cobro_conector_deuda(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_conector_buscar(uuid, text), public.conta_crm_conector_ficha(uuid, uuid), public.conta_cobro_conector_deuda(uuid, uuid) to authenticated, service_role;

-- ── 4 · Encaje con los permisos (la puerta de la API), como las demás tandas ────────────────────────────────────────
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is null or to_regprocedure('public._acc_politica_poner(text)') is null then return; end if;
  perform public._acc_clasificar();
  for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso like 'conta\_conector\_%' loop
    perform public._acc_politica_poner(t);
  end loop;
end $$;
