-- supabase/migrations/20261225T1400_c47bxi_ren14_papeles_del_cliente.sql
--
-- REN14 · EL ENLACE DEL CLIENTE (Julio, 25/12: «hay que terminar totalmente renta»): contesta unas preguntas y sube sus papeles sin cuenta ni contraseña.
--   1. conta_renta_enlace: un enlace por renta. Una llave de 32 letras, que caduca a los 30 días. Para entrar hacen falta la llave y los cuatro
--      últimos caracteres del DNI del declarante; a los cinco fallos seguidos se bloquea y el despacho tiene que hacer otro. Hacer otro anula el anterior.
--   2. conta_renta_respuesta: lo contestado, aparte de la renta. No entra en ella solo: una persona del despacho lo revisa.
--   3. conta_renta_papel: cada papel subido. El fichero va al almacén privado «conta-renta»; lo lee solo quien lleva Renta.
--   4. Lo que hace el cliente son funciones que solo puede llamar el servidor (la función de borde conta-renta-papeles): ni anon ni authenticated.
--   5. Lo que hace el despacho pide llevar Renta (conta_renta_puedo).
-- Solo añade. Lo que cambia de conta_renta_quitar va aparte, en 20261225T1405_c47bxi_ren14_no_se_quita_lo_contestado.sql.
-- En la ficha del CRM solo se apunta que ha contestado y cuántos papeles hay: ni una respuesta ni el nombre de un fichero.
-- No manda nada a ningún cliente: el enlace lo copia una persona. No toca cobros ni facturas. No cambia ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1400_c47bxi_ren14_papeles_del_cliente.down.sql

-- ── 1 · Las tablas ──
create table if not exists public.conta_renta_enlace (
  id uuid primary key default gen_random_uuid(),
  -- Sin apuntar a accounts: la cuenta ya la ata la declaración.
  account_id uuid not null,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  creado_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  caduca_at timestamptz not null default now() + interval '30 days',
  anulado_at timestamptz,
  fallos integer not null default 0,
  bloqueado_at timestamptz,
  abierto_at timestamptz
);
create unique index if not exists conta_renta_enlace_vivo on public.conta_renta_enlace (declaracion_id) where anulado_at is null;
create index if not exists conta_renta_enlace_declaracion_idx on public.conta_renta_enlace (declaracion_id);
comment on table public.conta_renta_enlace is 'REN14 · El enlace con el que un cliente contesta y sube los papeles de su renta. Caduca, se anula y se bloquea a los cinco fallos.';

create table if not exists public.conta_renta_respuesta (
  declaracion_id uuid primary key references public.conta_renta_declaracion(id) on delete cascade,
  account_id uuid not null,
  borrador jsonb not null default '{}'::jsonb check (jsonb_typeof(borrador) = 'object'),
  guardado_at timestamptz not null default now(),
  respuestas jsonb check (jsonb_typeof(respuestas) = 'object'),
  enviado_at timestamptz,
  revisado_at timestamptz,
  revisado_por uuid
);
comment on table public.conta_renta_respuesta is 'REN14 · Lo que el cliente contesta sobre su renta. Va aparte: no entra en ella hasta que alguien del despacho lo revisa.';

create table if not exists public.conta_renta_papel (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  pregunta text not null check (pregunta ~ '^[a-z_]{2,40}$'),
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
create index if not exists conta_renta_papel_declaracion_idx on public.conta_renta_papel (declaracion_id);
comment on table public.conta_renta_papel is 'REN14 · Un papel que el cliente sube para su renta. subido_at nulo: ha pedido subirlo y no ha llegado.';

-- Nadie las lee directamente (llevan enlaces y datos fiscales): solo por sus funciones.
alter table public.conta_renta_enlace enable row level security;
alter table public.conta_renta_respuesta enable row level security;
alter table public.conta_renta_papel enable row level security;
revoke all on public.conta_renta_enlace, public.conta_renta_respuesta, public.conta_renta_papel from public, anon, authenticated;
grant all on public.conta_renta_enlace, public.conta_renta_respuesta, public.conta_renta_papel to service_role;

-- ── 2 · El cliente (solo el servidor) ──
-- Quita los signos y se queda con los cuatro últimos: lo que se le pide al entrar.
create or replace function public._conta_renta_clave(p_nif text) returns text
language sql immutable set search_path = public as $$
  select case when length(x) >= 7 then right(x, 4) end from (select upper(regexp_replace(coalesce(p_nif, ''), '[^0-9A-Za-z]', '', 'g')) x) y
$$;

-- La puerta. No lanza errores con una clave mala: si lo hiciera, el fallo no se guardaría y se podría probar sin fin.
create or replace function public.conta_renta_enlace_entrar(p_token text, p_clave text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  e public.conta_renta_enlace; d public.conta_renta_declaracion; v_clave text; v_marca jsonb; v_cierre text; v_nombre text;
begin
  select * into e from public.conta_renta_enlace where token = p_token for update;
  if e.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select jsonb_build_object('despacho', coalesce(nullif(btrim(c.trade_name), ''), nullif(btrim(c.legal_name), ''), a.name), 'color', a.despacho_color_principal) into v_marca
    from public.accounts a left join public.company c on c.id = a.despacho_empresa_id and c.account_id = a.id where a.id = e.account_id;
  if e.anulado_at is not null or e.caduca_at <= now() then return v_marca || jsonb_build_object('estado', 'caducado'); end if;
  if e.bloqueado_at is not null then return v_marca || jsonb_build_object('estado', 'bloqueado'); end if;
  select * into d from public.conta_renta_declaracion where id = e.declaracion_id;
  select s.cierre into v_cierre from public.conta_crm_registro r join public.conta_crm_paso s on s.id = r.paso_id where r.id = d.crm_registro_id;
  if d.estado in ('presentada', 'rectificada') or v_cierre is not null then return v_marca || jsonb_build_object('estado', 'cerrado'); end if;
  if nullif(btrim(p_clave), '') is null then return v_marca || jsonb_build_object('estado', 'pide_clave'); end if;
  select public._conta_renta_clave(p.tax_id), nullif(btrim(p.name), '') into v_clave, v_nombre from public.party p where p.id = d.titular_party_id and p.account_id = d.account_id;
  if v_clave is null or v_clave is distinct from upper(regexp_replace(p_clave, '[^0-9A-Za-z]', '', 'g')) then
    update public.conta_renta_enlace set fallos = fallos + 1, bloqueado_at = case when fallos + 1 >= 5 then now() end where id = e.id returning * into e;
    return v_marca || jsonb_build_object('estado', case when e.bloqueado_at is null then 'clave_mal' else 'bloqueado' end, 'quedan', greatest(5 - e.fallos, 0));
  end if;
  update public.conta_renta_enlace set fallos = 0, abierto_at = coalesce(abierto_at, now()) where id = e.id and (fallos > 0 or abierto_at is null);
  return v_marca || jsonb_build_object('estado', 'dentro', 'enlace', e.id, 'nombre', v_nombre, 'ejercicio', d.ejercicio, 'caduca_at', e.caduca_at)
    || coalesce((select jsonb_build_object('respuestas', q.borrador, 'enviado_at', q.enviado_at) from public.conta_renta_respuesta q where q.declaracion_id = d.id), jsonb_build_object('respuestas', '{}'::jsonb, 'enviado_at', null))
    || jsonb_build_object('papeles', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'pregunta', p.pregunta, 'nombre', p.nombre, 'bytes', p.bytes, 'visto', p.visto_at is not null) order by p.creado_at, p.id), '[]'::jsonb)
         from public.conta_renta_papel p where p.declaracion_id = d.id and p.subido_at is not null and p.quitado_at is null));
end $$;

-- El enlace, vivo todavía. Lo miran las demás, que van detrás de «entrar».
create or replace function public._conta_renta_enlace_vivo(p_enlace uuid) returns public.conta_renta_enlace
language plpgsql stable security definer set search_path = public as $$
declare e public.conta_renta_enlace;
begin
  select * into e from public.conta_renta_enlace where id = p_enlace and anulado_at is null and bloqueado_at is null and caduca_at > now();
  if e.id is null then raise exception 'Este enlace ya no vale. Pide otro a tu asesoría.' using errcode = '22023'; end if;
  return e;
end $$;

-- Guarda lo escrito; con p_enviar, se lo da al despacho y avisa a quien lleva la renta.
create or replace function public.conta_renta_enlace_guardar(p_enlace uuid, p_respuestas jsonb, p_enviar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare e public.conta_renta_enlace; q public.conta_renta_respuesta; g public.conta_crm_registro; n integer; v_quien uuid; v_avisar boolean; v_texto text; v_perdidos jsonb;
begin
  e := public._conta_renta_enlace_vivo(p_enlace);
  if jsonb_typeof(p_respuestas) is distinct from 'object' or length(p_respuestas::text) > 20000 then raise exception 'Lo que has escrito es demasiado largo.' using errcode = '22023'; end if;
  insert into public.conta_renta_respuesta (declaracion_id, account_id) values (e.declaracion_id, e.account_id) on conflict (declaracion_id) do nothing;
  select * into q from public.conta_renta_respuesta where declaracion_id = e.declaracion_id for update;
  if p_enviar is not true then
    update public.conta_renta_respuesta set borrador = p_respuestas, guardado_at = now() where declaracion_id = e.declaracion_id;
    return jsonb_build_object('enviado_at', q.enviado_at);
  end if;
  -- Quien le da varias veces seguidas a «Enviar» no llena de avisos a nadie.
  v_avisar := q.enviado_at is null or q.revisado_at is not null or q.enviado_at < now() - interval '1 hour';
  update public.conta_renta_respuesta set borrador = p_respuestas, guardado_at = now(), respuestas = p_respuestas, enviado_at = now(), revisado_at = null, revisado_por = null
   where declaracion_id = e.declaracion_id returning * into q;
  if v_avisar then
    select r.* into g from public.conta_crm_registro r join public.conta_renta_declaracion d on d.crm_registro_id = r.id where d.id = e.declaracion_id;
    if g.id is not null then
      select count(*) into n from public.conta_renta_papel p where p.declaracion_id = e.declaracion_id and p.subido_at is not null and p.quitado_at is null;
      v_texto := 'ha contestado las preguntas de su renta' || case n when 0 then ', sin subir ningún documento' when 1 then ' y ha subido 1 documento' else format(' y ha subido %s documentos', n) end || '.';
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (e.account_id, g.id, 'sistema', jsonb_build_object('texto', 'El cliente ' || v_texto), 'renta');
      v_quien := coalesce(g.responsable_id, e.creado_por);
      if v_quien is not null then perform public._conta_crm_avisar(e.account_id, v_quien, g.titulo || ': ' || v_texto, 'registro', g.id, g.id); end if;
    end if;
  end if;
  -- Los que pidió subir y no se confirmaron en dos horas: fuera, y el servidor borra el fichero si llegó a dejarlo.
  with x as (update public.conta_renta_papel p set quitado_at = now() where p.declaracion_id = e.declaracion_id and p.subido_at is null and p.quitado_at is null and p.creado_at < now() - interval '2 hours' returning p.ruta)
  select coalesce(jsonb_agg(x.ruta), '[]'::jsonb) into v_perdidos from x;
  return jsonb_build_object('enviado_at', q.enviado_at, 'perdidos', v_perdidos);
end $$;

-- Pide sitio para un papel: apunta la fila y dice dónde va. Hasta que llega (…_subido) no lo ve nadie.
create or replace function public.conta_renta_papel_pedir(p_enlace uuid, p_pregunta text, p_nombre text, p_tipo text, p_bytes bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare e public.conta_renta_enlace; v_id uuid := gen_random_uuid(); v_ruta text; v_n integer; v_bytes bigint;
begin
  e := public._conta_renta_enlace_vivo(p_enlace);
  perform pg_advisory_xact_lock(hashtextextended('ren14:' || e.declaracion_id::text, 0));
  -- Los que ha pedido y no han llegado cuentan una hora: con eso no se llena el almacén pidiendo sitio.
  select count(*), coalesce(sum(p.bytes), 0) into v_n, v_bytes from public.conta_renta_papel p
   where p.declaracion_id = e.declaracion_id and p.quitado_at is null and (p.subido_at is not null or p.creado_at > now() - interval '1 hour');
  if v_n >= 60 or v_bytes + p_bytes > 314572800 then raise exception 'Ya has subido muchos documentos. Si falta alguno, díselo a tu asesoría.' using errcode = '53400'; end if;
  v_ruta := e.account_id || '/' || e.declaracion_id || '/' || v_id;
  insert into public.conta_renta_papel (id, account_id, declaracion_id, pregunta, nombre, tipo, bytes, ruta) values (v_id, e.account_id, e.declaracion_id, p_pregunta, left(p_nombre, 120), p_tipo, p_bytes, v_ruta);
  return jsonb_build_object('id', v_id, 'ruta', v_ruta);
end $$;

-- El fichero de un papel de este enlace. Null si no es suyo.
create or replace function public.conta_renta_papel_de(p_enlace uuid, p_papel uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.conta_renta_enlace;
begin
  e := public._conta_renta_enlace_vivo(p_enlace);
  return (select jsonb_build_object('id', p.id, 'ruta', p.ruta, 'tipo', p.tipo, 'subido', p.subido_at is not null) from public.conta_renta_papel p
           where p.id = p_papel and p.declaracion_id = e.declaracion_id and p.quitado_at is null);
end $$;

create or replace function public.conta_renta_papel_subido(p_enlace uuid, p_papel uuid, p_tipo text, p_bytes bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare e public.conta_renta_enlace; n integer;
begin
  e := public._conta_renta_enlace_vivo(p_enlace);
  update public.conta_renta_papel set subido_at = coalesce(subido_at, now()), tipo = p_tipo, bytes = p_bytes where id = p_papel and declaracion_id = e.declaracion_id and quitado_at is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Ese documento ya no está. Súbelo otra vez.' using errcode = 'P0002'; end if;
end $$;

-- El cliente quita uno que ha subido mal. El que el despacho ya ha abierto se queda.
create or replace function public.conta_renta_papel_quitar(p_enlace uuid, p_papel uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare e public.conta_renta_enlace; p public.conta_renta_papel;
begin
  e := public._conta_renta_enlace_vivo(p_enlace);
  select * into p from public.conta_renta_papel x where x.id = p_papel and x.declaracion_id = e.declaracion_id and x.quitado_at is null for update;
  if p.id is null then return null; end if;
  if p.visto_at is not null then raise exception 'Tu asesoría ya ha abierto ese documento. Si no vale, díselo y sube el bueno.' using errcode = '22023'; end if;
  update public.conta_renta_papel set quitado_at = now() where id = p.id;
  return p.ruta;
end $$;

-- ── 3 · El despacho ──
create or replace function public._conta_renta_suya(p_declaracion uuid) returns public.conta_renta_declaracion
language plpgsql stable security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  return d;
end $$;

-- El enlace de una renta. El mismo mientras valga; con p_otro, uno nuevo, y el de antes deja de abrir.
create or replace function public.conta_renta_enlace_crear(p_declaracion uuid, p_otro boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; e public.conta_renta_enlace; v_cierre text;
begin
  d := public._conta_renta_suya(p_declaracion);
  perform 1 from public.conta_renta_declaracion where id = d.id for update;
  if d.estado in ('presentada', 'rectificada') then raise exception 'RENTA · ya está presentada: no hay nada que pedir.' using errcode = '22023'; end if;
  perform public._conta_renta_montar(d.id);
  select * into d from public.conta_renta_declaracion where id = d.id;
  select s.cierre into v_cierre from public.conta_crm_registro r join public.conta_crm_paso s on s.id = r.paso_id where r.id = d.crm_registro_id;
  if v_cierre is not null then raise exception 'RENTA · esta renta está cerrada. Devuélvela a un paso abierto para pedir la documentación.' using errcode = '22023'; end if;
  if (select public._conta_renta_clave(p.tax_id) from public.party p where p.id = d.titular_party_id and p.account_id = d.account_id) is null then
    raise exception 'RENTA · falta su DNI en la ficha de cliente: se le pide para abrir el enlace.' using errcode = '22023';
  end if;
  select * into e from public.conta_renta_enlace x where x.declaracion_id = d.id and x.anulado_at is null;
  if e.id is not null and (p_otro is true or e.caduca_at <= now() or e.bloqueado_at is not null) then
    update public.conta_renta_enlace set anulado_at = now() where id = e.id; e := null;
  end if;
  if e.id is null then insert into public.conta_renta_enlace (account_id, declaracion_id) values (d.account_id, d.id) returning * into e; end if;
  return jsonb_build_object('token', e.token, 'caduca_at', e.caduca_at);
end $$;

create or replace function public.conta_renta_enlace_anular(p_declaracion uuid) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; n integer;
begin
  d := public._conta_renta_suya(p_declaracion);
  update public.conta_renta_enlace set anulado_at = now() where declaracion_id = d.id and anulado_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Lo de una renta: su enlace, lo contestado y los papeles.
create or replace function public.conta_renta_enlace_ver(p_declaracion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  d := public._conta_renta_suya(p_declaracion);
  return jsonb_build_object(
    'enlace', (select jsonb_build_object('token', e.token, 'creado_at', e.creado_at, 'caduca_at', e.caduca_at, 'abierto_at', e.abierto_at, 'bloqueado_at', e.bloqueado_at, 'caducado', e.caduca_at <= now())
                 from public.conta_renta_enlace e where e.declaracion_id = d.id and e.anulado_at is null),
    'respuesta', (select jsonb_build_object('respuestas', q.respuestas, 'enviado_at', q.enviado_at, 'guardado_at', q.guardado_at, 'revisado_at', q.revisado_at, 'revisado_por', q.revisado_por) from public.conta_renta_respuesta q where q.declaracion_id = d.id),
    'papeles', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'pregunta', p.pregunta, 'nombre', p.nombre, 'tipo', p.tipo, 'bytes', p.bytes, 'ruta', p.ruta, 'subido_at', p.subido_at, 'visto_at', p.visto_at) order by p.subido_at, p.id), '[]'::jsonb)
                  from public.conta_renta_papel p where p.declaracion_id = d.id and p.subido_at is not null and p.quitado_at is null));
end $$;

-- De todas las de un ejercicio, lo justo para la mesa: a quién se le ha hecho enlace, quién lo ha abierto y quién ha contestado.
create or replace function public.conta_renta_enlaces(p_cuenta uuid, p_ejercicio integer)
returns table (declaracion_id uuid, caduca_at timestamptz, abierto_at timestamptz, bloqueado boolean, enviado_at timestamptz, revisado_at timestamptz, papeles integer, sin_ver integer)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query
    select d.id, e.caduca_at, e.abierto_at, coalesce(e.bloqueado_at is not null, false), q.enviado_at, q.revisado_at, coalesce(p.n, 0), coalesce(p.sin_ver, 0)
      from public.conta_renta_declaracion d
      left join public.conta_renta_enlace e on e.declaracion_id = d.id and e.anulado_at is null
      left join public.conta_renta_respuesta q on q.declaracion_id = d.id
      left join lateral (select count(*)::integer n, (count(*) filter (where x.visto_at is null))::integer sin_ver from public.conta_renta_papel x where x.declaracion_id = d.id and x.subido_at is not null and x.quitado_at is null) p on true
     where d.account_id = p_cuenta and d.ejercicio = p_ejercicio and (e.id is not null or q.declaracion_id is not null or p.n > 0);
end $$;

-- Lo contestado, dado por revisado (o al revés). p_enviado: lo que tenía delante quien lo revisa; si el cliente ha mandado otra cosa después, no vale.
create or replace function public.conta_renta_respuesta_revisar(p_declaracion uuid, p_enviado timestamptz, p_si boolean default true) returns void
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; n integer;
begin
  d := public._conta_renta_suya(p_declaracion);
  update public.conta_renta_respuesta set revisado_at = case when p_si then now() end, revisado_por = case when p_si then auth.uid() end where declaracion_id = d.id and enviado_at = p_enviado;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'RENTA · el cliente acaba de mandar otra cosa. Vuelve a mirarlo.' using errcode = '40001'; end if;
end $$;

create or replace function public.conta_renta_papel_visto(p_papel uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_renta_papel;
begin
  select * into p from public.conta_renta_papel where id = p_papel;
  if p.id is null or not public.conta_renta_puedo(p.account_id) then raise exception 'RENTA · ese papel no está o no es de este despacho.' using errcode = '42501'; end if;
  update public.conta_renta_papel set visto_at = now(), visto_por = auth.uid() where id = p.id and visto_at is null and quitado_at is null;
end $$;

-- ── 4 · Quién llama a qué ──
revoke all on function public._conta_renta_clave(text), public._conta_renta_enlace_vivo(uuid), public._conta_renta_suya(uuid), public.conta_renta_enlace_entrar(text, text), public.conta_renta_enlace_guardar(uuid, jsonb, boolean),
  public.conta_renta_papel_pedir(uuid, text, text, text, bigint), public.conta_renta_papel_de(uuid, uuid), public.conta_renta_papel_subido(uuid, uuid, text, bigint), public.conta_renta_papel_quitar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_renta_enlace_entrar(text, text), public.conta_renta_enlace_guardar(uuid, jsonb, boolean), public.conta_renta_papel_pedir(uuid, text, text, text, bigint),
  public.conta_renta_papel_de(uuid, uuid), public.conta_renta_papel_subido(uuid, uuid, text, bigint), public.conta_renta_papel_quitar(uuid, uuid) to service_role;
revoke all on function public.conta_renta_enlace_crear(uuid, boolean), public.conta_renta_enlace_anular(uuid), public.conta_renta_enlace_ver(uuid), public.conta_renta_enlaces(uuid, integer),
  public.conta_renta_respuesta_revisar(uuid, timestamptz, boolean), public.conta_renta_papel_visto(uuid) from public, anon;
grant execute on function public.conta_renta_enlace_crear(uuid, boolean), public.conta_renta_enlace_anular(uuid), public.conta_renta_enlace_ver(uuid), public.conta_renta_enlaces(uuid, integer),
  public.conta_renta_respuesta_revisar(uuid, timestamptz, boolean), public.conta_renta_papel_visto(uuid) to authenticated, service_role;

-- ── 5 · El almacén privado (la base local no tiene storage) ──
-- Subir: solo el servidor, con una dirección de un solo uso. Leer: solo quien lleva Renta en la cuenta de la carpeta.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('conta-renta', 'conta-renta', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']) on conflict (id) do nothing;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_renta_papel_leer') then
    create policy conta_renta_papel_leer on storage.objects for select to authenticated
      using (bucket_id = 'conta-renta' and (storage.foldername(name))[1] = any (select a::text from unnest(public._conta_renta_cuentas()) a));
  end if;
end $$;

-- Los permisos de ERP10: las tablas y las funciones nuevas, clasificadas.
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso in ('conta_renta_enlace', 'conta_renta_respuesta', 'conta_renta_papel') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
