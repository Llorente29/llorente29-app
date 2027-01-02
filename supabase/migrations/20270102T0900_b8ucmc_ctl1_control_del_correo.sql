-- supabase/migrations/20270102T0900_b8ucmc_ctl1_control_del_correo.sql
--
-- CTL1 · QUE NINGÚN DOCUMENTO DEL CORREO SE PIERDA EN SILENCIO (Julio, 02/01/2027). Hasta hoy, un adjunto que no se copiaba a Drive (un ZIP,
-- un Excel, un remitente sin cliente, un correo que ni entraba en el CRM) no quedaba apuntado en ningún sitio. Ahora cada correo con ficheros
-- que llega a un buzón compartido tiene UNA fila con lo que ha pasado con cada adjunto; el control lo cuadra contra Gmail, no contra el CRM.
--
--   · conta_drive_correo: una fila por correo. Estados: mirando, reintentar, completo, falta, otros (nóminas, DNI…) y cerrado (lo decide una persona).
--   · conta_drive_correo_remitente: lo que una persona ha dicho de un remitente: «siempre es de este cliente» o «no manda documentación».
--   · conta_drive_conexion.control_desde: desde cuándo se cuadra. Nulo = desde que se enciende el guardado. Aquí queda en HOY; mirar hacia atrás es
--     otro paso (conta_drive_control_desde).
--   · Lo que lee y decide la pantalla (solo administrador o encargado) y el aviso de cada mañana, con cuántos faltan y por qué.
-- Solo AÑADE: dos tablas, tres columnas vacías, funciones nuevas y un reloj nuevo. No cambia ninguna función. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T0900_b8ucmc_ctl1_control_del_correo.down.sql

set local lock_timeout = '5s';

alter table public.conta_drive_conexion add column if not exists control_desde timestamptz;
alter table public.conta_drive_conexion add column if not exists control_mirado_at timestamptz;
alter table public.conta_drive_conexion add column if not exists control_entero_at timestamptz;
comment on column public.conta_drive_conexion.control_desde is 'CTL1 · Desde cuándo se cuadra cada correo con ficheros del buzón compartido. Nulo: desde guardar_desde.';
comment on column public.conta_drive_conexion.control_mirado_at is 'CTL1 · Última vez que el control cuadró lo reciente contra Gmail sin dejarse nada.';
comment on column public.conta_drive_conexion.control_entero_at is 'CTL1 · Última vez que cuadró todo desde control_desde. Nulo: aún está poniéndose al día.';

create table if not exists public.conta_drive_correo (
  buzon_id uuid not null references public.conta_crm_canal_buzon(id) on delete cascade,
  gmail_id text not null check (gmail_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  account_id uuid not null references public.accounts(id) on delete cascade,
  mensaje_id uuid,
  momento_at timestamptz,
  de text,
  asunto text,
  party_id uuid references public.party(id) on delete set null,
  estado text not null check (estado in ('mirando', 'reintentar', 'completo', 'falta', 'otros', 'cerrado')),
  motivo text,
  adjuntos jsonb not null default '[]'::jsonb,
  carpetas jsonb, -- carpeta_dudosa: las de Drive que se le parecen
  crear_carpeta boolean not null default false, -- una persona ha dicho que ninguna es la suya
  intentos integer not null default 0,
  visto_at timestamptz not null default now(),
  repasado_at timestamptz not null default now(),
  decidido_por text,
  decidido_at timestamptz,
  primary key (buzon_id, gmail_id)
);
comment on table public.conta_drive_correo is
  'CTL1 · Cada correo con ficheros de un buzón compartido y qué ha pasado con cada adjunto. falta: algo no ha llegado a su carpeta (motivo). Lo escribe conta-drive-guardar.';
alter table public.conta_drive_correo enable row level security;
revoke all on public.conta_drive_correo from anon, authenticated;
grant all on public.conta_drive_correo to service_role;
create index if not exists conta_drive_correo_abiertos on public.conta_drive_correo (account_id, estado, momento_at) where estado not in ('completo', 'cerrado');
create index if not exists conta_drive_correo_cuenta on public.conta_drive_correo (account_id, momento_at);

create table if not exists public.conta_drive_correo_remitente (
  account_id uuid not null references public.accounts(id) on delete cascade,
  correo text not null check (correo = lower(correo) and correo ~ '^[^@\s]+@[^@\s]+$'),
  party_id uuid references public.party(id) on delete cascade,
  decidido_por text,
  decidido_at timestamptz not null default now(),
  primary key (account_id, correo)
);
comment on table public.conta_drive_correo_remitente is
  'CTL1 · Lo que una persona ha dicho de un remitente. Con cliente: lo que mande es suyo. Sin cliente: no manda documentación y no se avisa.';
alter table public.conta_drive_correo_remitente enable row level security;
revoke all on public.conta_drive_correo_remitente from anon, authenticated;
grant all on public.conta_drive_correo_remitente to service_role;

-- ── Lo que usa la pasada (solo el servidor) ─────────────────────────────────────────────────────────────────────────────

-- De quién es un correo: lo que dijo una persona, la conversación del CRM, o los clientes con ese correo. Con varios no se elige.
create or replace function public._conta_drive_control_cliente(p_cuenta uuid, p_de text, p_buzon uuid, p_gmail text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v text := public._conta_crm_correo_normal(p_de); r record; v_party uuid; v_ids uuid[]; v_fuera text;
begin
  if v is not null then
    select * into r from public.conta_drive_correo_remitente where account_id = p_cuenta and correo = v;
    if found then
      return jsonb_build_object('party', r.party_id, 'motivo', case when r.party_id is null then 'ignorado' end, 'candidatos', '[]'::jsonb);
    end if;
  end if;
  select public._conta_crm_conversacion_cliente(m.conversacion_id) into v_party from public.conta_crm_canal_mensaje m
   where m.account_id = p_cuenta and m.buzon_id = p_buzon and m.gmail_id = p_gmail and m.direccion = 'entrada' limit 1;
  if v_party is null and v is not null then
    select public._conta_crm_conversacion_cliente(c.id) into v_party from public.conta_crm_canal_conversacion c
     where c.account_id = p_cuenta and c.canal = 'correo' and c.contacto = v limit 1;
  end if;
  if v_party is null and v is not null then
    if public._conta_crm_correo_del_despacho(p_cuenta, v) then
      return jsonb_build_object('party', null, 'motivo', 'despacho', 'candidatos', '[]'::jsonb);
    end if;
    -- Los mismos sitios que _conta_crm_correo_cliente, pero diciendo cuáles son.
    select array_agg(distinct pa.id) into v_ids from (
      select x.party_id from public.conta_crm_registro x where x.account_id = p_cuenta and x.party_id is not null and x.archivado_at is null and public._conta_crm_correo_normal(x.correo) = v
      union select f.party_id from public.conta_crm_fuente f where f.account_id = p_cuenta and f.party_id is not null and f.borrado_externo_at is null and public._conta_crm_correo_en_lista(f.correo, v)
      union select d.party_id from public.conta_crm_cliente_dato d where d.account_id = p_cuenta and public._conta_crm_correo_en_lista(d.datos ->> 'correo', v)
      union select g.party_id from public.conta_gc_cliente g where g.account_id = p_cuenta and g.party_id is not null and public._conta_crm_correo_en_lista(g.correo, v)
      union select gf.party_id from public.conta_gestoria_ficha gf where gf.account_id = p_cuenta and gf.party_id is not null and jsonb_typeof(gf.ficha -> 'correos') = 'array'
             and exists (select 1 from jsonb_array_elements_text(gf.ficha -> 'correos') e where public._conta_crm_correo_normal(e) = v)
    ) q join public.party pa on pa.id = q.party_id and pa.account_id = p_cuenta;
    if cardinality(v_ids) = 1 then v_party := v_ids[1]; end if;
  end if;
  if v_party is not null then return jsonb_build_object('party', v_party, 'motivo', null, 'candidatos', '[]'::jsonb); end if;
  if coalesce(cardinality(v_ids), 0) > 1 then
    return jsonb_build_object('party', null, 'motivo', 'varios_clientes', 'candidatos',
      (select jsonb_agg(jsonb_build_object('company_id', pa.id, 'nif', pa.tax_id, 'nombres', jsonb_build_array(pa.name)) order by pa.name) from public.party pa where pa.id = any (v_ids) and pa.account_id = p_cuenta));
  end if;
  v_fuera := case when v is not null then public._conta_crm_canal_correo_fuera(p_cuenta, v, '{}') end;
  return jsonb_build_object('party', null, 'motivo', case when v_fuera = 'bloqueado' then 'ignorado' when v_fuera is not null then 'automatico' else 'sin_cliente' end, 'candidatos', '[]'::jsonb);
end $$;

-- El nombre comercial de la empresa de un cliente: su carpeta puede llamarse así.
create or replace function public._conta_drive_cliente_comercial(p_cuenta uuid, p_party uuid) returns text
language sql stable security definer set search_path = public as $$
  select c.trade_name from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.account_id = d.account_id
   where d.account_id = p_cuenta and d.party_id = p_party and nullif(btrim(c.trade_name), '') is not null limit 1
$$;

-- ¿Lo va a copiar la pasada de siempre (correo del CRM, con cliente y sin acabar)? Entonces el control espera a que lo haga ella.
create or replace function public._conta_drive_control_en_marcha(p_cuenta uuid, p_buzon uuid, p_gmail text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_crm_canal_mensaje m join public.conta_drive_conexion c on c.account_id = m.account_id
    where m.account_id = p_cuenta and m.buzon_id = p_buzon and m.gmail_id = p_gmail and m.direccion = 'entrada' and m.adjuntos is true
      and m.momento_at >= c.guardar_desde and public._conta_crm_conversacion_cliente(m.conversacion_id) is not null
      and not exists (select 1 from public.conta_drive_mensaje d where d.mensaje_id = m.id and (d.resultado <> 'error' or d.intentos >= 3)))
$$;

-- De estos correos de Gmail, los que aún no tienen fila, con lo que se sabe de ellos.
create or replace function public._conta_drive_control_nuevos(p_cuenta uuid, p_buzon uuid, p_ids text[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('gmail_id', i.id, 'proveedor', pc.resultado,
           'mensaje_id', (select m.id from public.conta_crm_canal_mensaje m where m.account_id = p_cuenta and m.buzon_id = p_buzon and m.gmail_id = i.id limit 1)) order by i.o), '[]'::jsonb)
    from unnest(p_ids) with ordinality i(id, o)
    join public.conta_crm_canal_buzon b on b.id = p_buzon and b.account_id = p_cuenta
    left join public.conta_drive_proveedor_correo pc on pc.buzon_id = p_buzon and pc.gmail_id = i.id
   where not exists (select 1 from public.conta_drive_correo c where c.buzon_id = p_buzon and c.gmail_id = i.id)
     and not public._conta_drive_control_en_marcha(p_cuenta, p_buzon, i.id)
     and not coalesce(pc.resultado = 'error' and pc.intentos < 3, false)
$$;

-- Los que el CRM sabe que traen adjuntos y Gmail no ha devuelto en su búsqueda (fotos dentro del texto).
create or replace function public._conta_drive_control_del_crm(p_cuenta uuid, p_limite integer default 40) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('buzon_id', x.buzon_id, 'gmail_id', x.gmail_id) order by x.momento_at), '[]'::jsonb) from (
    select m.buzon_id, m.gmail_id, m.momento_at from public.conta_crm_canal_mensaje m
      join public.conta_crm_canal_buzon b on b.id = m.buzon_id and b.account_id = m.account_id and b.compartido is true and b.estado = 'conectada'
      join public.conta_drive_conexion c on c.account_id = m.account_id
     where m.account_id = p_cuenta and m.direccion = 'entrada' and m.adjuntos is true and m.gmail_id ~ '^[A-Za-z0-9_-]{1,64}$'
       and m.momento_at >= coalesce(c.control_desde, c.guardar_desde) and m.momento_at < now() - interval '1 hour'
       and not exists (select 1 from public.conta_drive_correo d where d.buzon_id = m.buzon_id and d.gmail_id = m.gmail_id)
     order by m.momento_at desc limit 300) x
   where not public._conta_drive_control_en_marcha(p_cuenta, x.buzon_id, x.gmail_id)
   limit greatest(1, least(coalesce(p_limite, 40), 100))
$$;

create or replace function public._conta_drive_control_apuntar(p jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.conta_drive_correo (buzon_id, gmail_id, account_id, mensaje_id, momento_at, de, asunto, party_id, estado, motivo, adjuntos, carpetas, intentos)
  select b.id, p->>'gmail_id', b.account_id, nullif(p->>'mensaje_id', '')::uuid, (p->>'momento_at')::timestamptz, left(lower(p->>'de'), 320), left(p->>'asunto', 300),
         (select pa.id from public.party pa where pa.id = nullif(p->>'party_id', '')::uuid and pa.account_id = b.account_id),
         p->>'estado', p->>'motivo', coalesce(p->'adjuntos', '[]'::jsonb), p->'carpetas', case when p->>'estado' = 'mirando' then 1 else 0 end
    from public.conta_crm_canal_buzon b where b.id = (p->>'buzon_id')::uuid and b.account_id = (p->>'cuenta')::uuid
  on conflict (buzon_id, gmail_id) do update set
    mensaje_id = coalesce(excluded.mensaje_id, conta_drive_correo.mensaje_id), momento_at = coalesce(excluded.momento_at, conta_drive_correo.momento_at),
    de = coalesce(excluded.de, conta_drive_correo.de), asunto = coalesce(excluded.asunto, conta_drive_correo.asunto),
    party_id = coalesce(excluded.party_id, conta_drive_correo.party_id),
    estado = excluded.estado, motivo = excluded.motivo, carpetas = excluded.carpetas,
    adjuntos = case when p ? 'adjuntos' then excluded.adjuntos else conta_drive_correo.adjuntos end,
    -- Un intento por cada vez que se empieza; al acabar, o al avanzar sin acabar, se ponen a cero.
    intentos = case when excluded.estado <> 'mirando' or p ? 'adjuntos' then 0 else conta_drive_correo.intentos + 1 end,
    visto_at = now()
  where conta_drive_correo.estado <> 'cerrado' or excluded.estado = 'completo'
$$;

-- Lo que toca volver a mirar: lo que pide una persona, lo que se quedó a medias y lo que ya tiene cliente. A los 3 intentos se dice que falla.
create or replace function public._conta_drive_control_reintentar(p_cuenta uuid, p_limite integer default 15) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  update public.conta_drive_correo set estado = 'falta', motivo = 'fallo' where account_id = p_cuenta and estado = 'mirando' and intentos >= 3;
  -- Lo que falló pudo ser Google caído: se vuelve a probar solo, cada 6 horas.
  update public.conta_drive_correo set estado = 'reintentar', intentos = 0 where account_id = p_cuenta and estado = 'falta' and motivo = 'fallo' and visto_at < now() - interval '6 hours';
  -- La carpeta que no estaba clara ya lo está: lo de ese cliente sigue solo.
  update public.conta_drive_correo d set estado = 'reintentar', intentos = 0 where d.account_id = p_cuenta and d.estado = 'falta' and d.motivo = 'carpeta_dudosa'
     and exists (select 1 from public.conta_drive_cliente k where k.account_id = p_cuenta and k.party_id = d.party_id);
  with cola as (
    select c.buzon_id, c.gmail_id from public.conta_drive_correo c
     where c.account_id = p_cuenta and c.estado = 'falta' and c.motivo in ('sin_cliente', 'varios_clientes', 'automatico', 'despacho') order by c.repasado_at limit 60
  ), mirados as materialized (
    select c.buzon_id, c.gmail_id, public._conta_drive_control_cliente(p_cuenta, c.de, c.buzon_id, c.gmail_id) ->> 'party' is not null as ya
      from public.conta_drive_correo c join cola on c.buzon_id = cola.buzon_id and c.gmail_id = cola.gmail_id
  )
  update public.conta_drive_correo c set repasado_at = now(), estado = case when m.ya then 'reintentar' else c.estado end, intentos = case when m.ya then 0 else c.intentos end
    from mirados m where c.buzon_id = m.buzon_id and c.gmail_id = m.gmail_id;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v from (
    select c.buzon_id, c.gmail_id, c.mensaje_id, c.party_id, c.adjuntos, c.crear_carpeta, pc.resultado as proveedor from public.conta_drive_correo c
      join public.conta_crm_canal_buzon b on b.id = c.buzon_id and b.estado = 'conectada'
      left join public.conta_drive_proveedor_correo pc on pc.buzon_id = c.buzon_id and pc.gmail_id = c.gmail_id
     where c.account_id = p_cuenta and c.estado in ('reintentar', 'mirando')
       and not coalesce(pc.resultado = 'error' and pc.intentos < 3, false) -- ese lo está acabando la pasada de proveedores
     order by c.estado = 'mirando', c.visto_at limit greatest(1, least(coalesce(p_limite, 15), 50))) x;
  return v;
end $$;

create or replace function public._conta_drive_control_mirado(p_cuenta uuid, p_entero boolean) returns void
language sql security definer set search_path = public as $$
  update public.conta_drive_conexion set control_mirado_at = now(), control_entero_at = case when p_entero then now() else control_entero_at end where account_id = p_cuenta
$$;

revoke all on function public._conta_drive_cliente_comercial(uuid, uuid), public._conta_drive_control_cliente(uuid, text, uuid, text), public._conta_drive_control_en_marcha(uuid, uuid, text), public._conta_drive_control_nuevos(uuid, uuid, text[]),
  public._conta_drive_control_del_crm(uuid, integer), public._conta_drive_control_apuntar(jsonb), public._conta_drive_control_reintentar(uuid, integer), public._conta_drive_control_mirado(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public._conta_drive_cliente_comercial(uuid, uuid), public._conta_drive_control_cliente(uuid, text, uuid, text), public._conta_drive_control_en_marcha(uuid, uuid, text), public._conta_drive_control_nuevos(uuid, uuid, text[]),
  public._conta_drive_control_del_crm(uuid, integer), public._conta_drive_control_apuntar(jsonb), public._conta_drive_control_reintentar(uuid, integer), public._conta_drive_control_mirado(uuid, boolean)
  to service_role;

-- ── La pantalla (administrador o encargado) ─────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_drive_control_leer(p_cuenta uuid, p_cuantos integer default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c record; v_lista jsonb; v_cuentas jsonb;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  select * into c from public.conta_drive_conexion where account_id = p_cuenta;
  if not found then return jsonb_build_object('hay', false); end if;
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) into v_cuentas from (
    select estado || coalesce(':' || case when estado = 'falta' then motivo end, '') k, count(*) n from public.conta_drive_correo where account_id = p_cuenta group by 1) q;
  select coalesce(jsonb_agg(x order by x.momento_at desc nulls last), '[]'::jsonb) into v_lista from (
    select d.buzon_id as buzon, d.gmail_id, d.momento_at, d.de, d.asunto, d.estado, d.motivo, d.adjuntos, d.carpetas, d.party_id, pa.name as cliente, b.correo as en,
           case when d.motivo = 'varios_clientes' then (select jsonb_agg(jsonb_build_object('id', e->>'company_id', 'nombre', e->'nombres'->>0))
             from jsonb_array_elements(public._conta_drive_control_cliente(p_cuenta, d.de, d.buzon_id, d.gmail_id) -> 'candidatos') e) end as candidatos
      from public.conta_drive_correo d
      join public.conta_crm_canal_buzon b on b.id = d.buzon_id
      left join public.party pa on pa.id = d.party_id and pa.account_id = d.account_id
     where d.account_id = p_cuenta and d.estado in ('falta', 'otros', 'reintentar', 'mirando')
     order by (d.estado = 'falta' and coalesce(d.motivo, '') not in ('automatico', 'despacho')) desc, d.momento_at desc nulls last
     limit greatest(1, least(coalesce(p_cuantos, 300), 1000))) x;
  return jsonb_build_object('hay', true, 'activa', c.activa and c.estado = 'conectada', 'desde', coalesce(c.control_desde, c.guardar_desde), 'mirado_at', c.control_mirado_at,
    'al_dia', c.control_entero_at is not null, 'cuentas', v_cuentas, 'lista', v_lista);
end $$;

-- Buscar un cliente del despacho por nombre o NIF (no los proveedores de las empresas).
create or replace function public.conta_drive_control_clientes(p_cuenta uuid, p_texto text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v text := btrim(coalesce(p_texto, ''));
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  if length(v) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.name, 'nif', x.tax_id) order by x.name) from (
    select pa.id, pa.name, pa.tax_id from public.party pa
     where pa.account_id = p_cuenta and (position(lower(v) in lower(pa.name)) > 0 or position(upper(regexp_replace(v, '[^A-Za-z0-9]', '', 'g')) in upper(coalesce(pa.tax_id, ''))) > 0 and v ~ '\d{3}')
       and (exists (select 1 from public.conta_crm_registro r where r.account_id = p_cuenta and r.party_id = pa.id)
         or exists (select 1 from public.conta_crm_cliente_dato d where d.account_id = p_cuenta and d.party_id = pa.id)
         or exists (select 1 from public.conta_gestoria_ficha g where g.account_id = p_cuenta and g.party_id = pa.id)
         or exists (select 1 from public.conta_drive_cliente k where k.account_id = p_cuenta and k.party_id = pa.id))
     order by pa.name limit 15) x), '[]'::jsonb);
end $$;

-- Lo que decide una persona: reintentar · cliente (es de este cliente; p_siempre: lo de ese remitente, siempre) · cerrar (ya está resuelto) ·
-- carpeta (la de Drive de ese cliente: una de las propuestas o, sin p_carpeta, una nueva) · ignorar (ese remitente no manda documentación). Devuelve cuántos correos cambia.
create or replace function public.conta_drive_control_decidir(p_cuenta uuid, p_buzon uuid, p_gmail text, p_accion text, p_party uuid default null, p_siempre boolean default false,
                                                               p_quien text default null, p_carpeta text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; v_n int := 0;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  select * into d from public.conta_drive_correo where account_id = p_cuenta and buzon_id = p_buzon and gmail_id = p_gmail for update;
  if not found then raise exception 'Ese correo no está en la lista de esta cuenta.' using errcode = 'P0002'; end if;
  if p_accion = 'reintentar' then
    update public.conta_drive_correo set estado = 'reintentar', intentos = 0, visto_at = now() where buzon_id = p_buzon and gmail_id = p_gmail;
    v_n := 1;
  elsif p_accion = 'cliente' then
    if not exists (select 1 from public.party where id = p_party and account_id = p_cuenta) then
      raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002';
    end if;
    update public.conta_drive_correo set party_id = p_party, estado = 'reintentar', intentos = 0, visto_at = now(), decidido_por = left(p_quien, 200), decidido_at = now()
     where buzon_id = p_buzon and gmail_id = p_gmail;
    v_n := 1;
    if p_siempre and d.de ~ '^[^@\s]+@[^@\s]+$' then
      insert into public.conta_drive_correo_remitente (account_id, correo, party_id, decidido_por) values (p_cuenta, d.de, p_party, left(p_quien, 200))
      on conflict (account_id, correo) do update set party_id = excluded.party_id, decidido_por = excluded.decidido_por, decidido_at = now();
      update public.conta_drive_correo set estado = 'reintentar', intentos = 0, visto_at = now()
       where account_id = p_cuenta and de = d.de and estado = 'falta' and party_id is null and motivo in ('sin_cliente', 'varios_clientes', 'automatico', 'despacho');
      get diagnostics v_n = row_count; v_n := v_n + 1;
    end if;
  elsif p_accion = 'carpeta' then
    if d.party_id is null or d.motivo is distinct from 'carpeta_dudosa' then raise exception 'Ese correo no está esperando una carpeta.' using errcode = '22023'; end if;
    if p_carpeta is not null then
      if not exists (select 1 from jsonb_array_elements(coalesce(d.carpetas, '[]'::jsonb)) x where x->>'id' = p_carpeta) then raise exception 'Esa carpeta no es una de las propuestas.' using errcode = '22023'; end if;
      if exists (select 1 from public.conta_drive_cliente where account_id = p_cuenta and folder_id = p_carpeta and party_id <> d.party_id) then
        raise exception 'Esa carpeta ya es de otro cliente.' using errcode = '23505';
      end if;
      perform public._conta_drive_cliente_apuntar(p_cuenta, d.party_id, p_carpeta, (select x->>'nombre' from jsonb_array_elements(d.carpetas) x where x->>'id' = p_carpeta limit 1), 'apuntada', p_quien);
    end if;
    update public.conta_drive_correo set estado = 'reintentar', crear_carpeta = p_carpeta is null, intentos = 0, visto_at = now(), decidido_por = left(p_quien, 200), decidido_at = now()
     where account_id = p_cuenta and party_id = d.party_id and estado = 'falta' and motivo = 'carpeta_dudosa';
    get diagnostics v_n = row_count;
  elsif p_accion = 'cerrar' then
    update public.conta_drive_correo set estado = 'cerrado', decidido_por = left(p_quien, 200), decidido_at = now() where buzon_id = p_buzon and gmail_id = p_gmail;
    v_n := 1;
  elsif p_accion = 'ignorar' then
    if d.de is null or d.de !~ '^[^@\s]+@[^@\s]+$' or d.party_id is not null then
      raise exception 'Solo se puede ignorar a un remitente que no es de ningún cliente.' using errcode = '22023';
    end if;
    insert into public.conta_drive_correo_remitente (account_id, correo, party_id, decidido_por) values (p_cuenta, d.de, null, left(p_quien, 200))
    on conflict (account_id, correo) do update set party_id = null, decidido_por = excluded.decidido_por, decidido_at = now();
    update public.conta_drive_correo set estado = 'cerrado', motivo = 'ignorado', decidido_por = left(p_quien, 200), decidido_at = now()
     where account_id = p_cuenta and de = d.de and party_id is null and estado <> 'completo';
    get diagnostics v_n = row_count;
  else raise exception 'Acción que no vale: %.', p_accion using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'correos', v_n);
end $$;

-- Recuperar lo atrasado: cuadrar desde un día anterior. Solo hacia atrás, y como mucho un año.
create or replace function public.conta_drive_control_desde(p_cuenta uuid, p_desde date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v timestamptz := p_desde::timestamp at time zone 'Europe/Madrid'; v_n int;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  if p_desde is null or v > now() or v < now() - interval '1 year' then raise exception 'Elige un día del último año.' using errcode = '22023'; end if;
  update public.conta_drive_conexion set control_desde = v, control_entero_at = null where account_id = p_cuenta and v < coalesce(control_desde, guardar_desde);
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'cambia', v_n = 1);
end $$;

revoke all on function public.conta_drive_control_leer(uuid, integer), public.conta_drive_control_clientes(uuid, text), public.conta_drive_control_decidir(uuid, uuid, text, text, uuid, boolean, text, text),
  public.conta_drive_control_desde(uuid, date) from public, anon;
grant execute on function public.conta_drive_control_leer(uuid, integer), public.conta_drive_control_clientes(uuid, text), public.conta_drive_control_decidir(uuid, uuid, text, text, uuid, boolean, text, text),
  public.conta_drive_control_desde(uuid, date) to authenticated, service_role;

-- ── El aviso de cada mañana: cuántos faltan y por qué, y si el control se ha parado ────────────────────────────────────────

create or replace function public._conta_drive_control_aviso() returns integer
language plpgsql security definer set search_path = public as $$
declare c record; v_n int := 0; v_total int; v_lineas text; v_parado boolean;
begin
  for c in select * from public.conta_drive_conexion where activa and estado = 'conectada' loop
    select coalesce(sum(n), 0), string_agg('· ' || n || ' · ' || porque, chr(10) order by n desc) into v_total, v_lineas from (
      select case d.motivo when 'sin_cliente' then 'no se sabe de qué cliente es' when 'varios_clientes' then 'el remitente tiene varios clientes: hay que elegir'
               when 'a_revisar' then 'factura de proveedor sin empresa clara' when 'carpeta_dudosa' then 'puede que el cliente ya tenga carpeta con otro nombre: hay que elegir' when 'cliente_apagado' then 'el cliente tiene apagada su carpeta' when 'enlace' then 'manda los documentos con un enlace'
               when 'spam' then 'está en Spam' when 'fallo' then 'ha fallado tres veces' else 'algún fichero no se ha podido copiar' end porque, count(*) n
        from public.conta_drive_correo d
       where d.account_id = c.account_id and d.estado = 'falta' and coalesce(d.motivo, '') not in ('automatico', 'despacho') group by 1) q;
    v_parado := c.control_mirado_at is null or c.control_mirado_at < now() - interval '6 hours';
    if v_total > 0 or v_parado then
      perform public._queue_system_alert('drive_guardar',
        case when v_total > 0 then v_total || case when v_total = 1 then ' correo con documentos que no han llegado a su sitio' else ' correos con documentos que no han llegado a su sitio' end
             else 'El control de los documentos del correo está parado' end,
        case when v_total > 0 then 'Correos del despacho con documentos sin guardar:' || chr(10) || chr(10) || v_lineas || chr(10) || chr(10) else '' end
          || case when v_parado then 'OJO: el control no ha podido cuadrar el correo desde ' || coalesce(to_char(c.control_mirado_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), 'que se encendió')
               || ': puede faltar alguno más en esta lista.' || chr(10) || chr(10) else '' end
          || 'Se ven uno a uno, con su porqué, en Administración › Configuración › Automatización.',
        'drive_control_' || c.account_id, interval '20 hours');
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public._conta_drive_control_aviso() from public, anon, authenticated;
grant execute on function public._conta_drive_control_aviso() to service_role;

-- Se cuadra desde hoy. Lo atrasado, con conta_drive_control_desde.
update public.conta_drive_conexion set control_desde = now() where control_desde is null and guardar_desde < now();

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-control-aviso') then perform cron.unschedule('conta-drive-control-aviso'); end if;
    perform cron.schedule('conta-drive-control-aviso', '30 6 * * *', $cron$select public._conta_drive_control_aviso()$cron$);
  end if;
end $$;
