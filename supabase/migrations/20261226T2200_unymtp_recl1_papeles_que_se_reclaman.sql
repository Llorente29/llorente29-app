-- supabase/migrations/20261226T2200_unymtp_recl1_papeles_que_se_reclaman.sql
--
-- RECL1 · LOS PAPELES QUE FALTAN SE RECLAMAN SOLOS, APAGADO (Julio, 26/12: «quiero todo lo que sirva a un despacho»; punto 5 de la comparación con los
-- CRM líderes). Se apoya en las peticiones de documentos de FD14 (conta_crm_documento_peticion) y en el patrón de los recordatorios de Renta (REN17).
--   1. conta_crm_papeles_ajuste: por cuenta, encendido o no, a los cuántos días y cuántas veces. NACE APAGADO: sin fila, apagado. Lo enciende un
--      administrador del CRM desde Nexo › Documentos pedidos, donde antes ve a quién le llegaría.
--   2. conta_crm_papel_suelto: lo que se pide y no está en la lista de requeridos del despacho («la factura de la luz de marzo»).
--   3. conta_crm_papeles_reclamo: de cada petición, la llave del enlace para subirlos, desde cuándo se cuenta y si se ha parado a mano.
--   4. conta_crm_papeles_recordatorio: cada correo que sale, con su número. Nunca dos veces el mismo, y nunca dos el mismo día al mismo cliente.
--   5. Para solo cuando llega todo, cuando el cliente contesta (en el mismo hilo o con un adjunto: lo mira una persona), cuando un correo falla, cuando
--      se acaban las veces o cuando alguien lo para. Laborables, de 10 a 13.
--   6. El cliente sube lo que falta desde el enlace del correo (mis-documentos.html), sin cuenta. Solo puede llamar el servidor (la función de borde
--      conta-crm-papeles). La página dice qué falta; no enseña ningún documento.
-- Va delante de 20261226T2205_unymtp_recl1_la_tarea_espera.sql. Aplicar esto no manda nada. Solo añade. No cambia ninguna fila. No toca cobros ni facturas.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2200_unymtp_recl1_papeles_que_se_reclaman.down.sql

-- ── 1 · Las tablas ──
create table if not exists public.conta_crm_papeles_ajuste (
  account_id uuid primary key,
  encendido boolean not null default false,
  a_los_dias integer not null default 5 check (a_los_dias between 2 and 60),
  cada_dias integer not null default 7 check (cada_dias between 2 and 60),
  veces integer not null default 3 check (veces between 1 and 5),
  -- La dirección de Sumied con la que se hace el enlace.
  base text not null check (base ~ '^https?://[^/[:space:]]+$'),
  cambiado_por uuid default auth.uid(),
  cambiado_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_crm_papeles_ajuste is 'RECL1 · Los recordatorios de documentos pedidos de una cuenta. Sin fila, apagados.';

create table if not exists public.conta_crm_papel_suelto (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  peticion_id uuid not null references public.conta_crm_documento_peticion(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 2 and 200),
  orden integer not null default 0,
  recibido_at timestamptz,
  recibido_por uuid,
  archivo_id uuid references public.conta_crm_archivo(id) on delete set null
);
create index if not exists conta_crm_papel_suelto_peticion_idx on public.conta_crm_papel_suelto (peticion_id);
create index if not exists conta_crm_papel_suelto_archivo_idx on public.conta_crm_papel_suelto (archivo_id);
comment on table public.conta_crm_papel_suelto is 'RECL1 · Lo que se le pide a un cliente y no está en la lista de documentos del despacho. recibido_por nulo: lo subió él desde su enlace.';

create table if not exists public.conta_crm_papeles_reclamo (
  peticion_id uuid primary key references public.conta_crm_documento_peticion(id) on delete cascade,
  account_id uuid not null,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  -- Desde cuándo se cuentan los días y las veces. Al volver a reclamar, se empieza de nuevo. Nulo: desde que se pidió.
  desde timestamptz,
  parado_at timestamptz,
  parado_por uuid,
  abierto_at timestamptz
);
comment on table public.conta_crm_papeles_reclamo is 'RECL1 · Cómo se reclama una petición: su enlace, desde cuándo y si se ha parado a mano. Sin fila: se reclama, y el enlace nace con el primer correo.';

create table if not exists public.conta_crm_papeles_recordatorio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  peticion_id uuid not null references public.conta_crm_documento_peticion(id) on delete cascade,
  numero integer not null check (numero between 1 and 100),
  para text not null,
  mensaje_id uuid references public.conta_crm_canal_mensaje(id) on delete set null,
  fallo text,
  creado_at timestamptz not null default clock_timestamp(),
  unique (peticion_id, numero)
);
create index if not exists conta_crm_papeles_recordatorio_cuenta_idx on public.conta_crm_papeles_recordatorio (account_id, creado_at desc);
create index if not exists conta_crm_papeles_recordatorio_mensaje_idx on public.conta_crm_papeles_recordatorio (mensaje_id);
comment on table public.conta_crm_papeles_recordatorio is 'RECL1 · Cada recordatorio de papeles que ha salido, o por qué no pudo.';

alter table public.conta_crm_papeles_ajuste enable row level security;
alter table public.conta_crm_papel_suelto enable row level security;
alter table public.conta_crm_papeles_reclamo enable row level security;
alter table public.conta_crm_papeles_recordatorio enable row level security;
revoke all on public.conta_crm_papeles_ajuste, public.conta_crm_papel_suelto, public.conta_crm_papeles_reclamo, public.conta_crm_papeles_recordatorio from public, anon, authenticated;
grant all on public.conta_crm_papeles_ajuste, public.conta_crm_papel_suelto, public.conta_crm_papeles_reclamo, public.conta_crm_papeles_recordatorio to service_role;

-- ── 2 · Qué falta y cómo va cada petición ──

-- Lo que aún no ha llegado de una petición: los requeridos que no tiene (o le han caducado) y lo suelto sin recibir.
create or replace function public._conta_crm_papeles_faltan(p_peticion uuid) returns table (clave uuid, nombre text, suelto boolean, orden integer)
language sql stable security definer set search_path = public as $$
  select r.id, r.nombre, false, r.orden::integer
    from public.conta_crm_documento_peticion p join public.conta_crm_documento_requerido r on r.id = any (p.requeridos) and r.account_id = p.account_id and r.activo
   where p.id = p_peticion and not exists (select 1 from public._conta_crm_doc_estado(p.account_id, p.party_id) e where e.requerido_id = r.id and e.estado = 'tiene')
  union all
  select s.id, s.nombre, true, 1000 + s.orden from public.conta_crm_papel_suelto s where s.peticion_id = p_peticion and s.recibido_at is null
$$;

-- Las peticiones abiertas, con cuántos correos llevan y qué les pasa. Sin decidir si los recordatorios están encendidos. Con los días y las veces de la
-- cuenta o, para ver qué pasaría con otros, los que se le den. estado: esperando, contestado, parado, fallido o agotado.
create or replace function public._conta_crm_papeles_lista(p_cuenta uuid, p_ahora timestamptz default now(), p_a_los integer default null, p_cada integer default null, p_veces integer default null)
returns table (peticion_id uuid, party_id uuid, registro_id uuid, nombre text, para text, creada_at timestamptz, desde timestamptz, van integer, total integer, veces integer, ultimo_at timestamptz,
               estado text, contesto_at timestamptz, conversacion_id uuid, toca_at timestamptz)
language sql stable security definer set search_path = public as $$
  with a as (select coalesce(p_a_los, max(j.a_los_dias), 5) a_los, coalesce(p_cada, max(j.cada_dias), 7) cada, coalesce(p_veces, max(j.veces), 3) veces from public.conta_crm_papeles_ajuste j where j.account_id = p_cuenta),
  p as (select x.*, coalesce(nullif(btrim(pa.name), ''), 'Cliente sin nombre') cliente, coalesce(z.desde, x.creada_at) cuenta_desde, z.parado_at
          from public.conta_crm_documento_peticion x join public.party pa on pa.id = x.party_id and pa.account_id = x.account_id
          left join public.conta_crm_papeles_reclamo z on z.peticion_id = x.id
         where x.account_id = p_cuenta and x.cerrada_at is null),
  n as (select p.*, h.van, h.total, h.ultimo, h.mal, c.contesto, c.conv from p
          cross join lateral (select count(*) filter (where r.creado_at >= p.cuenta_desde)::integer van, count(*)::integer total, max(r.creado_at) ultimo,
                                     coalesce((array_agg(r.fallo is not null or coalesce(m.estado = 'fallido', false) order by r.numero desc) filter (where r.creado_at >= p.cuenta_desde))[1], false) mal
                                from public.conta_crm_papeles_recordatorio r left join public.conta_crm_canal_mensaje m on m.id = r.mensaje_id where r.peticion_id = p.id) h
          -- Ha contestado: algo suyo que ha entrado después, en el hilo de lo que se le mandó o con un adjunto. Si de lo mandado aún no se sabe el hilo,
          -- vale cualquier correo suyo: mejor parar de más que insistir a quien ya ha contestado.
          left join lateral (select m.momento_at contesto, m.conversacion_id conv
                               from public.conta_crm_canal_conversacion v join public.conta_crm_canal_mensaje m on m.conversacion_id = v.id and m.direccion = 'entrada' and m.momento_at > p.cuenta_desde
                              where v.account_id = p.account_id and (v.registro_id = p.registro_id or (v.canal = 'correo' and v.contacto = lower(btrim(p.para))))
                                and (m.adjuntos is true or (v.canal = 'whatsapp' and m.tipo not in ('texto', 'text', 'reaction', 'reaccion'))
                                     or (v.canal = 'correo' and coalesce(m.hilo in (select o.hilo from public.conta_crm_canal_mensaje o where o.hilo is not null
                                                                                       and (o.id = p.mensaje_id or o.id in (select r.mensaje_id from public.conta_crm_papeles_recordatorio r where r.peticion_id = p.id))), false))
                                     or (v.canal = 'correo' and not exists (select 1 from public.conta_crm_canal_mensaje o where o.id = p.mensaje_id and o.hilo is not null)))
                              order by m.momento_at desc limit 1) c on true)
  select n.id, n.party_id, n.registro_id, n.cliente, n.para, n.creada_at, n.cuenta_desde, n.van, n.total, a.veces, n.ultimo, e.estado, n.contesto, n.conv,
         case when e.estado = 'esperando' and n.van < a.veces then case when n.van = 0 then n.cuenta_desde + make_interval(days => a.a_los) else n.ultimo + make_interval(days => a.cada) end end
    from n cross join a cross join lateral (select case when n.contesto is not null then 'contestado' when n.parado_at is not null then 'parado' when n.mal then 'fallido'
                                                        when n.van >= a.veces and n.ultimo + make_interval(days => a.cada) <= p_ahora then 'agotado' else 'esperando' end estado) e
$$;

-- ¿Se está ocupando Sumied de reclamar esta petición? Mientras sí, la tarea para reclamarla a mano espera (20261226T2205).
create or replace function public._conta_crm_papeles_se_reclama(p_cuenta uuid, p_peticion uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.conta_crm_papeles_ajuste j where j.account_id = p_cuenta and j.encendido)
     or not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.estado = 'conectada') then return false; end if;
  return exists (select 1 from public._conta_crm_papeles_lista(p_cuenta) l where l.peticion_id = p_peticion and l.estado = 'esperando');
end $$;

create or replace function public._conta_crm_papeles_despacho(p_cuenta uuid) returns table (nombre text, color text)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(co.trade_name), ''), nullif(btrim(co.legal_name), ''), a.name), co.color
    from public.accounts a left join public.company co on co.id = a.despacho_empresa_id and co.account_id = a.id where a.id = p_cuenta
$$;

-- El correo, en un solo sitio: lo que se ve en la pantalla es lo que sale.
create or replace function public._conta_crm_papeles_texto(p_cuenta uuid, p_faltan text[], p_url text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'asunto', case when cardinality(p_faltan) = 1 then left('Te recordamos que nos falta: ' || p_faltan[1], 200) else format('Te recordamos que nos faltan %s documentos', cardinality(p_faltan)) end,
    'texto', format(E'Hola:\n\nSeguimos esperando %s:\n\n%s\n\nPuedes subirlo desde el móvil o el ordenador, sin contraseña:\n\n%s\n\nSi lo prefieres, contesta a este correo con ello adjunto. Si no lo tienes o ya nos lo has mandado, dínoslo y dejamos de recordártelo.\n\n%s',
      case when cardinality(p_faltan) = 1 then 'esto' else 'estos documentos' end, (select string_agg('· ' || f, E'\n' order by i) from unnest(p_faltan) with ordinality u(f, i)), p_url,
      (select d.nombre from public._conta_crm_papeles_despacho(p_cuenta) d)))
$$;

create or replace function public._conta_crm_papeles_enlace(p_peticion uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare v text;
begin
  insert into public.conta_crm_papeles_reclamo (peticion_id, account_id) select p.id, p.account_id from public.conta_crm_documento_peticion p where p.id = p_peticion on conflict (peticion_id) do nothing;
  select z.token into v from public.conta_crm_papeles_reclamo z where z.peticion_id = p_peticion;
  return v;
end $$;

-- La petición, si es de una cuenta de quien la toca.
create or replace function public._conta_crm_papeles_suya(p_peticion uuid) returns public.conta_crm_documento_peticion
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_crm_documento_peticion;
begin
  select * into p from public.conta_crm_documento_peticion where id = p_peticion for update;
  if p.id is null or (auth.uid() is not null and not coalesce(p.account_id = any (public.current_user_account_ids()::uuid[]), false)) then
    raise exception 'Esa petición no es de tu cuenta.' using errcode = '42501';
  end if;
  perform public._conta_crm_doc_puede_escribir(p.account_id);
  if p.cerrada_at is not null then raise exception 'Esa petición ya está cerrada.' using errcode = '22023'; end if;
  return p;
end $$;

-- Cierra una petición sin que haya llegado todo, y su tarea si la hay, diciendo por qué.
create or replace function public._conta_crm_papeles_cerrar(p_peticion uuid, p_motivo text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_crm_documento_peticion;
begin
  update public.conta_crm_documento_peticion set cerrada_at = clock_timestamp(), cerrada_motivo = p_motivo where id = p_peticion and cerrada_at is null returning * into p;
  if p.tarea_id is not null and exists (select 1 from public.conta_crm_tarea t where t.id = p.tarea_id and t.account_id = p.account_id and t.hecha_at is null and t.archivado_at is null) then
    update public.conta_crm_tarea set estado = 'hecha' where id = p.tarea_id and account_id = p.account_id;
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto) values (p.account_id, 'tarea', p.tarea_id, 'sistema', null, p_motivo);
  end if;
end $$;

-- ── 3 · Pedir ──

-- Como conta_crm_documentos_pedir, con lo suelto y el enlace para subirlos: donde el texto diga {enlace}, va el suyo.
create or replace function public.conta_crm_papeles_pedir(p_cuenta uuid, p_party uuid, p_requeridos uuid[], p_sueltos text[], p_asunto text, p_texto text, p_recordar date, p_reclamar boolean, p_base text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_dest record; v_msg uuid; v_id uuid; v_n integer; v_req uuid[]; v_suel text[]; v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  perform public._conta_crm_doc_cliente_ok(p_cuenta, p_party);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  select coalesce(array_agg(distinct q), '{}') into v_req from unnest(coalesce(p_requeridos, '{}')) q where q is not null;
  select coalesce(array_agg(x.t order by x.i), '{}') into v_suel from (select distinct on (lower(btrim(s))) left(btrim(s), 200) t, i from unnest(coalesce(p_sueltos, '{}')) with ordinality u(s, i) where length(btrim(s)) >= 2 order by lower(btrim(s)), i) x;
  v_n := cardinality(v_req) + cardinality(v_suel);
  if v_n = 0 then raise exception 'Elige al menos un documento que pedir.' using errcode = '22023'; end if;
  if v_n > 50 then raise exception 'Son demasiados de una vez: como mucho, 50.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_req) q where not exists (select 1 from public.conta_crm_documento_requerido r where r.id = q and r.account_id = p_cuenta and r.activo)) then
    raise exception 'Alguno de los documentos no es de este despacho.' using errcode = '42501';
  end if;
  if p_recordar is null or p_recordar < public._conta_crm_hoy() then raise exception 'El recordatorio tiene que ser hoy o más adelante.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_texto, '')), '') is null then raise exception 'Falta el texto del correo.' using errcode = '22023'; end if;
  if coalesce(p_base, '') !~ '^https?://[^/[:space:]]+$' then raise exception 'Falta la dirección de Sumied para el enlace.' using errcode = '22023'; end if;
  select * into v_dest from public._conta_crm_doc_destino(p_cuenta, p_party);
  if v_dest.registro_id is null then raise exception 'Este cliente no tiene correo en su ficha: no sabemos a quién pedírselo.' using errcode = 'P0002'; end if;
  v_msg := public._conta_crm_mandar_correo(v_dest.registro_id, nullif(btrim(coalesce(p_asunto, '')), ''), replace(p_texto, '{enlace}', p_base || '/mis-documentos.html#' || v_token));
  insert into public.conta_crm_documento_peticion (account_id, party_id, registro_id, requeridos, para, asunto, mensaje_id, recordar_el)
  values (p_cuenta, p_party, v_dest.registro_id, v_req, v_dest.para, nullif(btrim(coalesce(p_asunto, '')), ''), v_msg, p_recordar) returning id into v_id;
  insert into public.conta_crm_papel_suelto (account_id, peticion_id, nombre, orden) select p_cuenta, v_id, t, i from unnest(v_suel) with ordinality u(t, i);
  insert into public.conta_crm_papeles_reclamo (peticion_id, account_id, token, parado_at, parado_por) values (v_id, p_cuenta, v_token, case when p_reclamar is false then now() end, case when p_reclamar is false then auth.uid() end);
  -- Si lo que aún faltaba de otra petición suya va entero en esta, manda la nueva, y no se le reclama dos veces lo mismo.
  perform public._conta_crm_papeles_cerrar(x.id, 'Cerrada: se ha vuelto a pedir.') from public.conta_crm_documento_peticion x
   where x.account_id = p_cuenta and x.party_id = p_party and x.cerrada_at is null and x.id <> v_id
     and not exists (select 1 from public._conta_crm_papeles_faltan(x.id) f where not (f.clave = any (v_req) or (f.suelto and f.nombre = any (v_suel))));
  return jsonb_build_object('id', v_id, 'para', v_dest.para, 'pedidos', v_n,
    'texto', 'Pedido' || case when v_n = 1 then ' 1 documento' else 's ' || v_n || ' documentos' end || ' a ' || v_dest.para || '.'
             || case when p_reclamar is not false and public._conta_crm_papeles_se_reclama(p_cuenta, v_id) then ' Sumied se lo recordará hasta que llegue.' else ' Si falta algo el ' || to_char(p_recordar, 'DD/MM/YYYY') || ', tendrás una tarea.' end);
end $$;

-- ── 4 · La pantalla del despacho ──

-- Lo justo para el diálogo de pedir.
create or replace function public.conta_crm_papeles_como(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare j public.conta_crm_papeles_ajuste;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then raise exception 'Esta cuenta no es tuya.' using errcode = '42501'; end if;
  select * into j from public.conta_crm_papeles_ajuste where account_id = p_cuenta;
  return jsonb_build_object('encendido', coalesce(j.encendido, false), 'a_los_dias', coalesce(j.a_los_dias, 5), 'cada_dias', coalesce(j.cada_dias, 7), 'veces', coalesce(j.veces, 3), 'cambiado_at', j.cambiado_at,
    'puedo_encender', public._conta_crm_es_admin(p_cuenta), 'hay_correo', exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.estado = 'conectada'));
end $$;

create or replace function public.conta_crm_papeles_pendientes(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb := public.conta_crm_papeles_como(p_cuenta);
begin
  return v || jsonb_build_object(
    'peticiones', (select coalesce(jsonb_agg(jsonb_build_object('id', l.peticion_id, 'party_id', l.party_id, 'nombre', l.nombre, 'para', l.para, 'creada_at', l.creada_at, 'van', l.van, 'veces', l.veces, 'ultimo_at', l.ultimo_at,
                              'estado', l.estado, 'contesto_at', l.contesto_at, 'conversacion_id', l.conversacion_id, 'toca_at', l.toca_at,
                              'pedidos', cardinality(p.requeridos) + (select count(*) from public.conta_crm_papel_suelto s where s.peticion_id = p.id),
                              'faltan', (select coalesce(jsonb_agg(jsonb_build_object('clave', f.clave, 'nombre', f.nombre, 'suelto', f.suelto) order by f.orden, f.nombre), '[]'::jsonb) from public._conta_crm_papeles_faltan(p.id) f)) order by l.creada_at), '[]'::jsonb)
                     from public._conta_crm_papeles_lista(p_cuenta) l join public.conta_crm_documento_peticion p on p.id = l.peticion_id),
    'hechos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'party_id', x.party_id, 'nombre', x.nombre, 'numero', x.numero, 'para', x.para, 'at', x.creado_at, 'estado', x.estado, 'fallo', x.fallo) order by x.creado_at desc), '[]'::jsonb)
                 from (select h.*, p.party_id, coalesce(pa.name, 'Cliente sin nombre') nombre, case when h.fallo is not null then 'fallido' else coalesce(m.estado, 'enviado') end estado
                         from public.conta_crm_papeles_recordatorio h join public.conta_crm_documento_peticion p on p.id = h.peticion_id left join public.party pa on pa.id = p.party_id and pa.account_id = p.account_id
                         left join public.conta_crm_canal_mensaje m on m.id = h.mensaje_id where h.account_id = p_cuenta order by h.creado_at desc limit 200) x),
    'texto', public._conta_crm_papeles_texto(p_cuenta, array['(lo que falte)'], '(su enlace)'));
end $$;

-- A cuántos clientes les tocaría ya, con esos días y esas veces.
create or replace function public._conta_crm_papeles_les_toca(p_cuenta uuid, p_a_los integer, p_cada integer, p_veces integer) returns integer
language sql stable security definer set search_path = public as $$
  select count(distinct l.party_id)::integer from public._conta_crm_papeles_lista(p_cuenta, now(), p_a_los, p_cada, p_veces) l
   where l.toca_at <= now() and exists (select 1 from public._conta_crm_papeles_faltan(l.peticion_id))
$$;
create or replace function public.conta_crm_papeles_cuantos(p_cuenta uuid, p_a_los integer, p_cada integer, p_veces integer) returns integer
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then raise exception 'Esta cuenta no es tuya.' using errcode = '42501'; end if;
  return public._conta_crm_papeles_les_toca(p_cuenta, p_a_los, p_cada, p_veces);
end $$;

-- p_cuantos: a cuántos les tocaría ya, según lo que tiene delante quien los enciende. Si ha cambiado, se le enseña otra vez.
create or replace function public.conta_crm_papeles_poner(p_cuenta uuid, p_encendido boolean, p_a_los integer, p_cada integer, p_veces integer, p_base text, p_cuantos integer default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_encendido boolean; n integer;
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Los recordatorios los cambia un administrador de Nexo.' using errcode = '42501'; end if;
  if p_encendido is null or p_a_los is null or p_cada is null or p_veces is null or p_a_los not between 2 and 60 or p_cada not between 2 and 60 or p_veces not between 1 and 5 then
    raise exception 'Los días van de 2 a 60 y las veces, de 1 a 5.' using errcode = '22023';
  end if;
  if coalesce(p_base, '') !~ '^https?://[^/[:space:]]+$' then raise exception 'Falta la dirección de Sumied para el enlace.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('recl1:' || p_cuenta::text, 0));
  select j.encendido into v_encendido from public.conta_crm_papeles_ajuste j where j.account_id = p_cuenta;
  if p_encendido and not coalesce(v_encendido, false) and not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.estado = 'conectada') then
    raise exception 'No hay ningún correo conectado a Nexo por el que mandarlos.' using errcode = '22023';
  end if;
  if p_encendido then
    n := public._conta_crm_papeles_les_toca(p_cuenta, p_a_los, p_cada, p_veces);
    if p_cuantos is distinct from n then raise exception 'Ahora les tocaría a %. Míralo y vuelve a guardarlo.', case n when 1 then '1 cliente' else n || ' clientes' end using errcode = '40001'; end if;
  end if;
  insert into public.conta_crm_papeles_ajuste (account_id, encendido, a_los_dias, cada_dias, veces, base) values (p_cuenta, p_encendido, p_a_los, p_cada, p_veces, p_base)
  on conflict (account_id) do update set encendido = excluded.encendido, a_los_dias = excluded.a_los_dias, cada_dias = excluded.cada_dias, veces = excluded.veces, base = excluded.base, cambiado_por = auth.uid(), cambiado_at = clock_timestamp();
end $$;

-- Parar de reclamar una petición, o volver a empezar: los días y las veces se cuentan desde ahora, y lo que hubiera contestado queda por visto.
create or replace function public.conta_crm_papeles_reclamar(p_peticion uuid, p_si boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_crm_documento_peticion := public._conta_crm_papeles_suya(p_peticion);
begin
  perform public._conta_crm_papeles_enlace(p.id);
  if p_si then update public.conta_crm_papeles_reclamo set desde = clock_timestamp(), parado_at = null, parado_por = null where peticion_id = p.id;
  else update public.conta_crm_papeles_reclamo set parado_at = clock_timestamp(), parado_por = auth.uid() where peticion_id = p.id; end if;
end $$;

-- Lo suelto, recibido a mano (llegó por otro sitio). Los requeridos se dan por recibidos al guardar el documento en la ficha. Dice si con eso ya está todo.
create or replace function public.conta_crm_papeles_recibido(p_suelto uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_crm_documento_peticion; s public.conta_crm_papel_suelto;
begin
  select * into s from public.conta_crm_papel_suelto where id = p_suelto;
  p := public._conta_crm_papeles_suya(s.peticion_id);
  update public.conta_crm_papel_suelto set recibido_at = clock_timestamp(), recibido_por = auth.uid() where id = s.id and recibido_at is null;
  perform public._conta_crm_doc_cerrar_peticiones(p.account_id, p.party_id);
  return exists (select 1 from public.conta_crm_documento_peticion x where x.id = p.id and x.cerrada_at is not null);
end $$;

-- Dejar de pedirlo: ya no hace falta. Cierra también la tarea de reclamarlo, si la había.
create or replace function public.conta_crm_papeles_dejar(p_peticion uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._conta_crm_papeles_cerrar((public._conta_crm_papeles_suya(p_peticion)).id, 'Cerrada: se ha dejado de pedir.');
end $$;

-- ── 5 · El reloj ── Diez por pasada y cuenta; con la cuenta apagada no hace nada.
create or replace function public.conta_crm_papeles_pasada(p_ahora timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare j public.conta_crm_papeles_ajuste; l record; v_id uuid; v_msg uuid; v_fallo text; v_claims text; v_texto jsonb; v_faltan text[]; v_total integer := 0; v_local timestamp := p_ahora at time zone 'Europe/Madrid'; v_hoy date := v_local::date;
begin
  if auth.uid() is not null then raise exception 'Esto lo hace el reloj.' using errcode = '42501'; end if;
  -- Un laborable: ni fin de semana ni festivo nacional.
  if extract(hour from v_local) not between 10 and 12 or public._conta_crm_habiles(v_hoy - 1, 1) <> v_hoy then return 0; end if;
  for j in select * from public.conta_crm_papeles_ajuste where encendido for update skip locked loop
    -- Sin correo conectado no se gasta ningún intento: salen cuando lo haya.
    continue when not exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = j.account_id and b.estado = 'conectada');
    for l in
      -- Una por cliente: la que lleva más tiempo esperando. Y nunca dos correos en el mismo día.
      select * from (select distinct on (x.party_id) x.* from public._conta_crm_papeles_lista(j.account_id, p_ahora) x
                      where x.toca_at <= p_ahora and exists (select 1 from public._conta_crm_papeles_faltan(x.peticion_id))
                        and not exists (select 1 from public.conta_crm_papeles_recordatorio r join public.conta_crm_documento_peticion o on o.id = r.peticion_id
                                         where o.account_id = j.account_id and o.party_id = x.party_id and (r.creado_at at time zone 'Europe/Madrid')::date = v_hoy)
                      order by x.party_id, x.toca_at, x.peticion_id) y order by y.toca_at, y.peticion_id limit 10 loop
      insert into public.conta_crm_papeles_recordatorio (account_id, peticion_id, numero, para, creado_at) values (j.account_id, l.peticion_id, l.total + 1, l.para, p_ahora)
      on conflict (peticion_id, numero) do nothing returning id into v_id;
      continue when v_id is null;
      v_claims := current_setting('request.jwt.claims', true); v_fallo := null; v_msg := null;
      begin
        perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
        select array_agg(f.nombre order by f.orden, f.nombre) into v_faltan from public._conta_crm_papeles_faltan(l.peticion_id) f;
        v_texto := public._conta_crm_papeles_texto(j.account_id, v_faltan, j.base || '/mis-documentos.html#' || public._conta_crm_papeles_enlace(l.peticion_id));
        v_msg := public.conta_crm_mandar_mensaje(l.registro_id, 'correo', jsonb_build_object('asunto', v_texto ->> 'asunto'), v_texto ->> 'texto');
        if (select lower(btrim(c.contacto)) from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id where m.id = v_msg) is distinct from lower(btrim(l.para)) then
          raise exception 'Su correo ha cambiado desde que se le pidió.' using errcode = '22023';
        end if;
        -- Como los envíos: no da por contestado a quien está esperando respuesta.
        update public.conta_crm_canal_mensaje set origen = 'envio' where id = v_msg;
      exception when others then get stacked diagnostics v_fallo = message_text; v_msg := null; end;
      perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
      update public.conta_crm_papeles_recordatorio set mensaje_id = v_msg, fallo = left(v_fallo, 300) where id = v_id;
      if v_fallo is null then v_total := v_total + 1; end if;
    end loop;
  end loop;
  return v_total;
end $$;

-- ── 6 · El enlace del cliente ── Solo el servidor (la función de borde conta-crm-papeles).

-- Qué ve quien abre el enlace: el despacho, y qué falta por su nombre. «carpeta» no sale del servidor: es donde van sus ficheros.
create or replace function public.conta_crm_papeles_entrar(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_crm_documento_peticion; v jsonb;
begin
  select x.* into p from public.conta_crm_papeles_reclamo z join public.conta_crm_documento_peticion x on x.id = z.peticion_id where z.token = p_token;
  if p.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select jsonb_build_object('despacho', d.nombre, 'color', d.color) into v from public._conta_crm_papeles_despacho(p.account_id) d;
  if p.cerrada_at is not null then return v || jsonb_build_object('estado', case when exists (select 1 from public._conta_crm_papeles_faltan(p.id)) then 'cerrado' else 'completo' end); end if;
  if p.creada_at < now() - interval '180 days' then return v || jsonb_build_object('estado', 'caducado'); end if;
  update public.conta_crm_papeles_reclamo set abierto_at = coalesce(abierto_at, now()) where peticion_id = p.id;
  return v || jsonb_build_object('estado', 'dentro', 'carpeta', p.account_id || '/cliente/' || p.party_id || '/papeles-' || p.id,
    'faltan', (select coalesce(jsonb_agg(jsonb_build_object('clave', f.clave, 'nombre', f.nombre) order by f.orden, f.nombre), '[]'::jsonb) from public._conta_crm_papeles_faltan(p.id) f));
end $$;

-- Lo que ha subido, ya comprobado por la función de borde: [{clave, ficheros: [{ruta, nombre, tipo, bytes}]}]. El primero de cada uno es el documento; los
-- demás (la otra cara, más páginas) quedan a su lado en la ficha. Cierra la petición si ya está todo y avisa a quien lo pidió.
create or replace function public.conta_crm_papeles_recibir(p_token text, p_envios jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p public.conta_crm_documento_peticion; e jsonb; f jsonb; q record; i integer; v_r jsonb; v_n integer := 0; v_carpeta text; v_quien uuid; v_nombre text;
begin
  select x.* into p from public.conta_crm_papeles_reclamo z join public.conta_crm_documento_peticion x on x.id = z.peticion_id where z.token = p_token for update of x;
  if p.id is null or p.cerrada_at is not null or p.creada_at < now() - interval '180 days' then raise exception 'Este enlace ya no vale. Pide otro a tu asesoría.' using errcode = '22023'; end if;
  if jsonb_typeof(p_envios) is distinct from 'array' or jsonb_array_length(p_envios) not between 1 and 50 then raise exception 'No hay nada que enviar.' using errcode = '22023'; end if;
  v_carpeta := p.account_id || '/cliente/' || p.party_id || '/papeles-' || p.id || '/';
  for e in select * from jsonb_array_elements(p_envios) loop
    select * into q from public._conta_crm_papeles_faltan(p.id) x where x.clave::text = e ->> 'clave';
    if q.clave is null then raise exception 'Uno de los documentos ya lo teníamos. Vuelve a abrir el enlace.' using errcode = '22023'; end if;
    if jsonb_typeof(e -> 'ficheros') is distinct from 'array' or jsonb_array_length(e -> 'ficheros') not between 1 and 20 then raise exception 'Falta el fichero de «%».', q.nombre using errcode = '22023'; end if;
    i := 0;
    for f in select * from jsonb_array_elements(e -> 'ficheros') loop
      if coalesce(f ->> 'ruta', '') not like v_carpeta || '%' or exists (select 1 from public.conta_crm_archivo a where a.account_id = p.account_id and a.ruta = f ->> 'ruta') then
        raise exception 'Ese fichero no se puede guardar. Súbelo otra vez.' using errcode = '22023';
      end if;
      i := i + 1;
      v_r := public.conta_crm_documento_guardar(p.account_id, p.party_id, f ->> 'ruta', left(coalesce(nullif(btrim(f ->> 'nombre'), ''), q.nombre), 200), f ->> 'tipo', (f ->> 'bytes')::bigint,
        case when i = 1 and not q.suelto then q.clave end, null, 'subido', null);
      if i = 1 and q.suelto then update public.conta_crm_papel_suelto set recibido_at = clock_timestamp(), archivo_id = (v_r ->> 'id')::uuid where id = q.clave; end if;
      v_n := v_n + 1;
    end loop;
  end loop;
  perform public._conta_crm_doc_cerrar_peticiones(p.account_id, p.party_id);
  select pa.name into v_nombre from public.party pa where pa.id = p.party_id;
  v_quien := coalesce(p.creada_por, (select r.user_id from public.conta_crm_responsable_de(p.account_id, p.party_id, 'general') r));
  perform public._conta_crm_avisar(p.account_id, v_quien, coalesce(v_nombre, 'Un cliente') || ' ha subido ' || case v_n when 1 then '1 documento' else v_n || ' documentos' end
    || case when exists (select 1 from public._conta_crm_papeles_faltan(p.id)) then ' de los que le pediste. Aún falta alguno.' else '. Ya está todo lo que le pediste.' end, 'registro', p.registro_id, p.registro_id);
  return public.conta_crm_papeles_entrar(p_token) - 'carpeta';
end $$;

-- ── 7 · Permisos ──
revoke all on function public._conta_crm_papeles_faltan(uuid), public._conta_crm_papeles_lista(uuid, timestamptz, integer, integer, integer), public._conta_crm_papeles_se_reclama(uuid, uuid), public._conta_crm_papeles_despacho(uuid),
  public._conta_crm_papeles_texto(uuid, text[], text), public._conta_crm_papeles_enlace(uuid), public._conta_crm_papeles_suya(uuid), public._conta_crm_papeles_cerrar(uuid, text), public._conta_crm_papeles_les_toca(uuid, integer, integer, integer),
  public.conta_crm_papeles_pasada(timestamptz), public.conta_crm_papeles_entrar(text), public.conta_crm_papeles_recibir(text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_papeles_pasada(timestamptz), public.conta_crm_papeles_entrar(text), public.conta_crm_papeles_recibir(text, jsonb) to service_role;
revoke all on function public.conta_crm_papeles_pedir(uuid, uuid, uuid[], text[], text, text, date, boolean, text), public.conta_crm_papeles_como(uuid), public.conta_crm_papeles_pendientes(uuid),
  public.conta_crm_papeles_cuantos(uuid, integer, integer, integer), public.conta_crm_papeles_poner(uuid, boolean, integer, integer, integer, text, integer), public.conta_crm_papeles_reclamar(uuid, boolean),
  public.conta_crm_papeles_recibido(uuid), public.conta_crm_papeles_dejar(uuid) from public, anon;
grant execute on function public.conta_crm_papeles_pedir(uuid, uuid, uuid[], text[], text, text, date, boolean, text), public.conta_crm_papeles_como(uuid), public.conta_crm_papeles_pendientes(uuid),
  public.conta_crm_papeles_cuantos(uuid, integer, integer, integer), public.conta_crm_papeles_poner(uuid, boolean, integer, integer, integer, text, integer), public.conta_crm_papeles_reclamar(uuid, boolean),
  public.conta_crm_papeles_recibido(uuid), public.conta_crm_papeles_dejar(uuid) to authenticated, service_role;
