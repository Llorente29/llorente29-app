-- supabase/migrations/20261217T2113_fd14_documentos.sql
-- cambia: public._conta_crm_veo · prueba: supabase/staging/sql/20261217_fd14_documentos_prueba.sql
-- cambia: public._conta_crm_cuenta_de · prueba: supabase/staging/sql/20261217_fd14_documentos_prueba.sql
-- cambia: public.conta_crm_archivo · prueba: supabase/staging/sql/20261217_fd14_documentos_prueba.sql
-- cambia: public.conta_crm_tareas_repasar · prueba: supabase/staging/sql/20261217_fd14_documentos_prueba.sql
--
-- FD14 · Documentos de la ficha del cliente (definición §4.14). La ficha es la biblia del cliente: lo que el despacho debe
-- tener de él, si lo tiene, si caducó y si se le pidió.
--
--   1. conta_crm_documento_requerido: la lista de requeridos POR DESPACHO y tipo de cliente (la clave «tipo_cliente» de la
--      plantilla «asesoria»: autonomo, sociedad…; nulo = todos). Regla 8: nada a medida de un cliente. Se siembra la lista
--      de serie solo en los despachos con CRM que no tengan ninguna (añadir). La cambia solo quien puede cambiar ajustes
--      (_conta_crm_admin_de).
--   2. Los archivos del cliente van en conta_crm_archivo (CRM05) y en el bucket privado «conta-crm», con el objeto nuevo
--      «cliente» (objeto_id = el party de la ficha). Columnas nuevas, todas nulas en lo de siempre: a qué requerido
--      responde, cuándo caduca, si vino de un correo (y de cuál), archivado (quién y cuándo: nunca se borra desde la
--      pantalla) y por cuál se sustituyó (la versión anterior no se pisa).
--   3. El estado de cada requerido se calcula (tiene · caducado · pedido · falta), sin tabla de estado.
--   4. «Pedir al cliente»: conta_crm_documento_peticion. El correo lo escribe y lo envía la persona (sale por la cola de la
--      bandeja con su Gmail y la firma del despacho); aquí solo se apunta lo pedido, a quién y cuándo recordar.
--   5. El repaso de cada minuto que ya existe (conta_crm_tareas_repasar, reloj «conta-crm-tareas») crea, al llegar el día
--      del recordatorio con la petición abierta, una tarea automática (origen «automatica», auto_motivo «documento_falta»,
--      auto_clave «peticion:<id>»): una por petición. Se cierra sola cuando llega todo, con «Cerrada: ya están los N
--      documentos».
--
-- Regla 9: toda función que recibe p_party comprueba que la persona es de p_cuenta y que el party es de p_cuenta (42501).
-- Cambia en caliente, con su respaldo: _conta_crm_veo y _conta_crm_cuenta_de (suman la rama «cliente», lo demás igual que
-- la 1416 de CRM20), la comprobación de objeto de conta_crm_archivo (suma «cliente») y conta_crm_tareas_repasar (suma la
-- vuelta de documentos; misma firma). Nada se envía a clientes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T2113_fd14_documentos.down.sql

select public._respaldar_funcion('public._conta_crm_veo(text,uuid)', '20261217T2113_fd14_documentos');
select public._respaldar_funcion('public._conta_crm_cuenta_de(text,uuid)', '20261217T2113_fd14_documentos');
select public._respaldar_funcion('public.conta_crm_tareas_repasar(integer)', '20261217T2113_fd14_documentos');

-- ── 1 · Los requeridos del despacho ──────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_documento_requerido (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tipo_cliente text check (tipo_cliente is null or tipo_cliente ~ '^[a-z_]{1,40}$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 120),
  caduca_meses smallint check (caduca_meses is null or caduca_meses between 1 and 120),
  orden smallint not null default 100,
  activo boolean not null default true,
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now(),
  cambiado_por uuid default auth.uid()
);
create unique index if not exists conta_crm_documento_requerido_nombre_key
  on public.conta_crm_documento_requerido (account_id, coalesce(tipo_cliente, ''), lower(btrim(nombre)));
comment on table public.conta_crm_documento_requerido is
  'FD14 · Lo que el despacho debe tener de cada cliente, por tipo de cliente (nulo = todos). Regla 8: plantilla del despacho, nada por cliente. caduca_meses: lo que dura desde que se sube, si caduca.';

-- ── 2 · Los archivos del cliente: conta_crm_archivo con objeto «cliente» ───────────────────────────────────────────

alter table public.conta_crm_archivo drop constraint if exists conta_crm_archivo_objeto_check;
alter table public.conta_crm_archivo add constraint conta_crm_archivo_objeto_check
  check (objeto in ('tarea', 'conversacion', 'registro', 'chat', 'cliente'));
alter table public.conta_crm_archivo add column if not exists documento_requerido_id uuid
  references public.conta_crm_documento_requerido(id) on delete set null;
alter table public.conta_crm_archivo add column if not exists caduca_el date;
alter table public.conta_crm_archivo add column if not exists origen text check (origen is null or origen in ('subido', 'correo'));
alter table public.conta_crm_archivo add column if not exists origen_mensaje_id uuid;
alter table public.conta_crm_archivo add column if not exists archivado_at timestamptz;
alter table public.conta_crm_archivo add column if not exists archivado_por uuid;
alter table public.conta_crm_archivo add column if not exists sustituido_por uuid references public.conta_crm_archivo(id) on delete set null;
comment on column public.conta_crm_archivo.documento_requerido_id is 'FD14 · El requerido del despacho al que responde este documento del cliente.';
comment on column public.conta_crm_archivo.archivado_at is 'FD14 · Archivado desde la ficha (no se borra: se ve en «Archivados»).';
comment on column public.conta_crm_archivo.sustituido_por is 'FD14 · El documento nuevo que lo sustituye: este queda como versión anterior.';
create index if not exists conta_crm_archivo_cliente_idx on public.conta_crm_archivo (account_id, objeto_id, creado_at desc)
  where objeto = 'cliente' and borrado_at is null;

-- ── 3 · Las peticiones al cliente ────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_documento_peticion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  registro_id uuid,
  requeridos uuid[] not null check (cardinality(requeridos) between 1 and 50),
  para text not null,
  asunto text,
  mensaje_id uuid,
  recordar_el date not null,
  tarea_id uuid,
  creada_por uuid default auth.uid(),
  creada_at timestamptz not null default now(),
  cerrada_at timestamptz,
  cerrada_motivo text
);
create index if not exists conta_crm_documento_peticion_abierta on public.conta_crm_documento_peticion (account_id, party_id)
  where cerrada_at is null;
create index if not exists conta_crm_documento_peticion_recordar on public.conta_crm_documento_peticion (recordar_el)
  where cerrada_at is null and tarea_id is null;
comment on table public.conta_crm_documento_peticion is
  'FD14 · Documentos pedidos al cliente: cuáles, a qué correo, el mensaje que salió (lo envió la persona) y el día del recordatorio (ese día, si sigue abierta, nace una tarea automática).';

alter table public.conta_crm_documento_requerido enable row level security;
alter table public.conta_crm_documento_peticion enable row level security;
drop policy if exists conta_crm_documento_requerido_ver on public.conta_crm_documento_requerido;
create policy conta_crm_documento_requerido_ver on public.conta_crm_documento_requerido for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_crm_documento_peticion_ver on public.conta_crm_documento_peticion;
create policy conta_crm_documento_peticion_ver on public.conta_crm_documento_peticion for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_documento_requerido, public.conta_crm_documento_peticion from anon, authenticated;
grant select on public.conta_crm_documento_requerido, public.conta_crm_documento_peticion to authenticated;
grant all on public.conta_crm_documento_requerido, public.conta_crm_documento_peticion to service_role;

-- ── 4 · ¿Veo esto? / ¿De qué cuenta es? Suman «cliente» (lo demás, igual que la 1416 de CRM20) ─────────────────────

create or replace function public._conta_crm_veo(p_objeto text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  if p_objeto = 'tarea' then return public._conta_crm_tarea_permiso(p_id, false); end if;
  if p_objeto = 'conversacion' then return public._conta_crm_conv_veo(p_id); end if;
  if p_objeto = 'registro' then
    select account_id, responsable_id, equipo into r from public.conta_crm_registro where id = p_id;
    return r.account_id is not null and public._conta_crm_puede(r.account_id, r.responsable_id, r.equipo, false);
  end if;
  if p_objeto = 'chat' then return public._conta_crm_chat_veo(p_id); end if;
  -- FD14 · Los documentos de un cliente: quien es de la cuenta del cliente.
  if p_objeto = 'cliente' then
    select account_id into r from public.party where id = p_id;
    return r.account_id is not null and (auth.uid() is null or public.belongs_to_account(r.account_id));
  end if;
  return false;
end $$;

create or replace function public._conta_crm_cuenta_de(p_objeto text, p_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case p_objeto
    when 'tarea' then (select account_id from public.conta_crm_tarea where id = p_id)
    when 'conversacion' then (select account_id from public.conta_crm_canal_conversacion where id = p_id)
    when 'registro' then (select account_id from public.conta_crm_registro where id = p_id)
    when 'chat' then (select account_id from public.conta_crm_chat where id = p_id)
    when 'cliente' then (select account_id from public.party where id = p_id)
  end
$$;

-- ── 5 · Comprobaciones comunes ───────────────────────────────────────────────────────────────────────────────────────

-- La persona es de la cuenta y el cliente es de esa cuenta (regla 9). El servidor (sin auth.uid) pasa la primera.
create or replace function public._conta_crm_doc_cliente_ok(p_cuenta uuid, p_party uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.party pa where pa.id = p_party and pa.account_id = p_cuenta) then
    raise exception 'Este cliente no es de esta cuenta.' using errcode = '42501';
  end if;
end $$;

create or replace function public._conta_crm_doc_puede_escribir(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce((select public._conta_crm_mi_rol()), 'lectura') = 'lectura' then
    raise exception 'Tu rol es de solo lectura: no puedes cambiar documentos.' using errcode = '42501';
  end if;
end $$;

create or replace function public._conta_crm_hoy() returns date
language sql stable as $$ select (now() at time zone 'Europe/Madrid')::date $$;

-- El tipo de cliente de la ficha (la clave «tipo_cliente» de sus datos).
create or replace function public._conta_crm_doc_tipo(p_cuenta uuid, p_party uuid) returns text
language sql stable security definer set search_path = public as $$
  select nullif(btrim(d.datos ->> 'tipo_cliente'), '') from public.conta_crm_cliente_dato d
   where d.account_id = p_cuenta and d.party_id = p_party
$$;

-- Los requeridos que aplican a un cliente y su documento vigente (el último no archivado ni sustituido).
create or replace function public._conta_crm_doc_estado(p_cuenta uuid, p_party uuid)
returns table (requerido_id uuid, nombre text, tipo_cliente text, caduca_meses smallint, orden smallint,
               archivo_id uuid, caduca_el date, estado text, pedido_at timestamptz, peticion_id uuid)
language sql stable security definer set search_path = public as $$
  with r as (
    select q.* from public.conta_crm_documento_requerido q
     where q.account_id = p_cuenta and q.activo
       and (q.tipo_cliente is null or q.tipo_cliente = public._conta_crm_doc_tipo(p_cuenta, p_party))
  )
  select r.id, r.nombre, r.tipo_cliente, r.caduca_meses, r.orden, a.id, a.caduca_el,
         case when a.id is not null and (a.caduca_el is null or a.caduca_el >= public._conta_crm_hoy()) then 'tiene'
              when a.id is not null then 'caducado'
              when p.id is not null then 'pedido'
              else 'falta' end,
         p.creada_at, p.id
    from r
    left join lateral (select x.id, x.caduca_el from public.conta_crm_archivo x
                        where x.account_id = p_cuenta and x.objeto = 'cliente' and x.objeto_id = p_party
                          and x.documento_requerido_id = r.id and x.borrado_at is null and x.archivado_at is null
                          and x.sustituido_por is null
                        order by x.creado_at desc limit 1) a on true
    left join lateral (select y.id, y.creada_at from public.conta_crm_documento_peticion y
                        where y.account_id = p_cuenta and y.party_id = p_party and y.cerrada_at is null
                          and r.id = any (y.requeridos)
                        order by y.creada_at desc limit 1) p on true
$$;

-- ── 6 · Leer los documentos de la ficha ─────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_crm_documentos_cliente(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_req jsonb; v_arch jsonb; v_pet jsonb; v_para text; v_registro uuid;
begin
  perform public._conta_crm_doc_cliente_ok(p_cuenta, p_party);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.requerido_id, 'nombre', e.nombre, 'tipo_cliente', e.tipo_cliente, 'caduca_meses', e.caduca_meses,
           'estado', e.estado, 'archivo_id', e.archivo_id, 'caduca_el', e.caduca_el, 'pedido_at', e.pedido_at)
           order by e.orden, e.nombre), '[]'::jsonb)
    into v_req from public._conta_crm_doc_estado(p_cuenta, p_party) e;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'nombre', a.nombre, 'ruta', a.ruta, 'tipo_mime', a.tipo_mime, 'bytes', a.bytes,
           'subido_por', a.subido_por, 'creado_at', a.creado_at, 'requerido_id', a.documento_requerido_id,
           'caduca_el', a.caduca_el, 'origen', coalesce(a.origen, 'subido'), 'origen_mensaje_id', a.origen_mensaje_id,
           'archivado_at', a.archivado_at, 'archivado_por', a.archivado_por, 'sustituido_por', a.sustituido_por)
           order by a.creado_at desc), '[]'::jsonb)
    into v_arch from public.conta_crm_archivo a
   where a.account_id = p_cuenta and a.objeto = 'cliente' and a.objeto_id = p_party and a.borrado_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'requeridos', to_jsonb(p.requeridos), 'para', p.para,
           'creada_at', p.creada_at, 'recordar_el', p.recordar_el, 'tarea_id', p.tarea_id) order by p.creada_at desc), '[]'::jsonb)
    into v_pet from public.conta_crm_documento_peticion p
   where p.account_id = p_cuenta and p.party_id = p_party and p.cerrada_at is null;
  select x.registro_id, x.para into v_registro, v_para from public._conta_crm_doc_destino(p_cuenta, p_party) x;
  return jsonb_build_object('tipo_cliente', public._conta_crm_doc_tipo(p_cuenta, p_party), 'requeridos', v_req,
                            'archivos', v_arch, 'peticiones', v_pet, 'para', v_para, 'registro_id', v_registro,
                            'puede_ajustar', coalesce(public._conta_crm_admin_de(p_cuenta), false));
end $$;

-- A qué ficha del CRM y a qué correo se pide: la del cliente con conversación de correo más reciente; si no, la más
-- reciente con correo (como _conta_crm_mandar_correo: el contacto de la conversación o el correo de la ficha).
create or replace function public._conta_crm_doc_destino(p_cuenta uuid, p_party uuid) returns table (registro_id uuid, para text)
language sql stable security definer set search_path = public as $$
  select g.id, coalesce(c.contacto, lower(btrim(g.correo)))
    from public.conta_crm_registro g
    left join lateral (select cv.contacto, greatest(coalesce(cv.ultima_entrada_at, '-infinity'), coalesce(cv.ultima_salida_at, '-infinity')) cuando
                         from public.conta_crm_canal_conversacion cv
                        where cv.registro_id = g.id and cv.canal = 'correo' and cv.account_id = p_cuenta
                        order by 2 desc limit 1) c on true
   where g.account_id = p_cuenta and g.party_id = p_party
     and coalesce(c.contacto, lower(btrim(g.correo))) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
   order by c.cuando desc nulls last, g.id
   limit 1
$$;

-- ── 7 · Guardar un documento (subido a mano o aceptado desde un correo) ──────────────────────────────────────────────

-- Cierra las peticiones del cliente que ya tienen todo, y su tarea si la hay. Devuelve cuántas cerró.
create or replace function public._conta_crm_doc_cerrar_peticiones(p_cuenta uuid, p_party uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare p record; v_n int := 0; v_texto text;
begin
  for p in select x.* from public.conta_crm_documento_peticion x
            where x.account_id = p_cuenta and x.party_id = p_party and x.cerrada_at is null for update loop
    if not exists (select 1 from unnest(p.requeridos) q
                    where not exists (select 1 from public._conta_crm_doc_estado(p_cuenta, p_party) e
                                       where e.requerido_id = q and e.estado = 'tiene')
                      and exists (select 1 from public.conta_crm_documento_requerido rq where rq.id = q and rq.activo)) then
      v_texto := 'Cerrada: ya están ' || case when cardinality(p.requeridos) = 1 then 'el documento' else 'los ' || cardinality(p.requeridos) || ' documentos' end || '.';
      update public.conta_crm_documento_peticion set cerrada_at = now(), cerrada_motivo = v_texto where id = p.id;
      if p.tarea_id is not null and exists (select 1 from public.conta_crm_tarea t where t.id = p.tarea_id and t.account_id = p_cuenta
                                               and t.hecha_at is null and t.archivado_at is null) then
        update public.conta_crm_tarea set estado = 'hecha' where id = p.tarea_id and account_id = p_cuenta;
        insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto)
        values (p_cuenta, 'tarea', p.tarea_id, 'sistema', null, v_texto);
      end if;
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;

create or replace function public.conta_crm_documento_guardar(p_cuenta uuid, p_party uuid, p_ruta text, p_nombre text,
  p_tipo_mime text, p_bytes bigint, p_requerido uuid default null, p_caduca_el date default null,
  p_origen text default 'subido', p_mensaje uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_req public.conta_crm_documento_requerido; v_id uuid; v_ant uuid; v_cad date; v_cerradas int; v_texto text;
begin
  perform public._conta_crm_doc_cliente_ok(p_cuenta, p_party);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  if p_ruta is null or p_ruta not like p_cuenta::text || '/cliente/' || p_party::text || '/%' then
    raise exception 'La ruta del archivo no es la de este cliente.' using errcode = '42501';
  end if;
  if p_bytes is null or p_bytes < 0 or p_bytes > 26214400 then
    raise exception 'El archivo pasa de 25 MB, el máximo de los documentos.' using errcode = '22023';
  end if;
  if coalesce(p_origen, 'subido') not in ('subido', 'correo') then raise exception 'Origen desconocido.' using errcode = '22023'; end if;
  if p_origen = 'correo' and (p_mensaje is null or not exists (select 1 from public.conta_crm_canal_mensaje m
                                                                where m.id = p_mensaje and m.account_id = p_cuenta)) then
    raise exception 'Ese correo no es de esta cuenta.' using errcode = '42501';
  end if;
  if p_requerido is not null then
    select * into v_req from public.conta_crm_documento_requerido where id = p_requerido and account_id = p_cuenta;
    if v_req.id is null then raise exception 'Ese documento requerido no es de este despacho.' using errcode = '42501'; end if;
  end if;
  v_cad := coalesce(p_caduca_el, case when v_req.caduca_meses is not null then (public._conta_crm_hoy() + make_interval(months => v_req.caduca_meses))::date end);

  if p_requerido is not null then
    select a.id into v_ant from public.conta_crm_archivo a
     where a.account_id = p_cuenta and a.objeto = 'cliente' and a.objeto_id = p_party and a.documento_requerido_id = p_requerido
       and a.borrado_at is null and a.archivado_at is null and a.sustituido_por is null
     order by a.creado_at desc limit 1 for update;
  end if;
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes, subido_por,
                                        documento_requerido_id, caduca_el, origen, origen_mensaje_id)
  values (p_cuenta, 'cliente', p_party, p_ruta, left(btrim(p_nombre), 255), nullif(p_tipo_mime, ''), p_bytes, auth.uid(),
          p_requerido, v_cad, coalesce(p_origen, 'subido'), case when p_origen = 'correo' then p_mensaje end)
  returning id into v_id;
  if v_ant is not null then update public.conta_crm_archivo set sustituido_por = v_id where id = v_ant; end if;
  v_cerradas := public._conta_crm_doc_cerrar_peticiones(p_cuenta, p_party);

  v_texto := 'Guardado «' || left(btrim(p_nombre), 80) || '»'
          || coalesce(' como ' || v_req.nombre, ' en sus documentos')
          || case when v_ant is not null then '. El anterior queda como versión anterior' else '' end
          || case when v_cad is not null then '. Caduca el ' || to_char(v_cad, 'DD/MM/YYYY') else '' end
          || case when v_cerradas > 0 then '. Petición cerrada: ya está todo lo pedido' else '' end || '.';
  return jsonb_build_object('id', v_id, 'sustituye', v_ant, 'caduca_el', v_cad, 'peticiones_cerradas', v_cerradas, 'texto', v_texto);
end $$;

-- Para «¿Guardar en documentos de X como Y?» desde un adjunto de correo: el cliente del correo (el de su conversación,
-- dentro de la cuenta: _conta_crm_conversacion_cliente de TAUTO) y sus requeridos con su estado. Sin cliente: party nulo.
create or replace function public.conta_crm_documentos_de_mensaje(p_cuenta uuid, p_mensaje uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_conv uuid; v_party uuid; v_nombre text;
begin
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esta cuenta no es tuya.' using errcode = '42501';
  end if;
  select m.conversacion_id into v_conv from public.conta_crm_canal_mensaje m where m.id = p_mensaje and m.account_id = p_cuenta;
  if v_conv is null then raise exception 'Ese correo no es de esta cuenta.' using errcode = '42501'; end if;
  v_party := public._conta_crm_conversacion_cliente(v_conv);
  if v_party is null then return jsonb_build_object('party_id', null); end if;
  select pa.name into v_nombre from public.party pa where pa.id = v_party and pa.account_id = p_cuenta;
  return jsonb_build_object('party_id', v_party, 'nombre', coalesce(nullif(btrim(v_nombre), ''), 'Cliente sin nombre'),
    'requeridos', (select coalesce(jsonb_agg(jsonb_build_object('id', e.requerido_id, 'nombre', e.nombre, 'estado', e.estado)
                                             order by e.orden, e.nombre), '[]'::jsonb)
                     from public._conta_crm_doc_estado(p_cuenta, v_party) e));
end $$;

-- ── 8 · Archivar (y sacar de Archivados): nunca se borra desde la pantalla ──────────────────────────────────────────

create or replace function public.conta_crm_documento_archivar(p_archivo uuid, p_archivar boolean default true) returns text
language plpgsql security definer set search_path = public as $$
declare a public.conta_crm_archivo;
begin
  select * into a from public.conta_crm_archivo where id = p_archivo and objeto = 'cliente' and borrado_at is null;
  if a.id is null then raise exception 'Ese documento no existe.' using errcode = 'P0002'; end if;
  perform public._conta_crm_doc_cliente_ok(a.account_id, a.objeto_id);
  perform public._conta_crm_doc_puede_escribir(a.account_id);
  if p_archivar then
    if a.archivado_at is not null then return '«' || a.nombre || '» ya estaba en Archivados.'; end if;
    update public.conta_crm_archivo set archivado_at = now(), archivado_por = auth.uid() where id = a.id;
    return 'Archivado «' || a.nombre || '». Sigue en «Archivados»' || case when a.documento_requerido_id is not null then ': su requerido vuelve a faltar si no hay otro' else '' end || '.';
  end if;
  if a.archivado_at is null then return '«' || a.nombre || '» no estaba archivado.'; end if;
  update public.conta_crm_archivo set archivado_at = null, archivado_por = null where id = a.id;
  perform public._conta_crm_doc_cerrar_peticiones(a.account_id, a.objeto_id);
  return 'Recuperado «' || a.nombre || '» de Archivados.';
end $$;

-- ── 9 · Pedir al cliente ───────────────────────────────────────────────────────────────────────────────────────────

-- La persona ya escribió el correo y pulsó «Enviar»: sale por la cola de la bandeja (su Gmail, el hilo de lo último) y
-- aquí se apunta lo pedido. Contesta con contenido: «Pedidos 3 documentos a facturas@… · recordatorio el lunes 21/12».
create or replace function public.conta_crm_documentos_pedir(p_cuenta uuid, p_party uuid, p_requeridos uuid[], p_asunto text,
  p_texto text, p_recordar date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_dest record; v_msg uuid; v_id uuid; v_n int; v_req uuid[];
begin
  perform public._conta_crm_doc_cliente_ok(p_cuenta, p_party);
  perform public._conta_crm_doc_puede_escribir(p_cuenta);
  select array_agg(distinct q) into v_req from unnest(coalesce(p_requeridos, '{}')) q where q is not null;
  v_n := coalesce(cardinality(v_req), 0);
  if v_n = 0 then raise exception 'Elige al menos un documento que pedir.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_req) q where not exists (select 1 from public.conta_crm_documento_requerido r
                                                               where r.id = q and r.account_id = p_cuenta and r.activo)) then
    raise exception 'Alguno de los documentos no es de este despacho.' using errcode = '42501';
  end if;
  if p_recordar is null or p_recordar < public._conta_crm_hoy() then
    raise exception 'El recordatorio tiene que ser hoy o más adelante.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_texto, '')), '') is null then raise exception 'Falta el texto del correo.' using errcode = '22023'; end if;
  select * into v_dest from public._conta_crm_doc_destino(p_cuenta, p_party);
  if v_dest.registro_id is null then
    raise exception 'Este cliente no tiene correo en su ficha del CRM: no sabemos a quién pedírselo.' using errcode = 'P0002';
  end if;
  v_msg := public._conta_crm_mandar_correo(v_dest.registro_id, nullif(btrim(coalesce(p_asunto, '')), ''), p_texto);
  insert into public.conta_crm_documento_peticion (account_id, party_id, registro_id, requeridos, para, asunto, mensaje_id, recordar_el)
  values (p_cuenta, p_party, v_dest.registro_id, v_req, v_dest.para, nullif(btrim(coalesce(p_asunto, '')), ''), v_msg, p_recordar)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'mensaje_id', v_msg, 'para', v_dest.para, 'pedidos', v_n,
    'texto', 'Pedido' || case when v_n = 1 then ' 1 documento' else 's ' || v_n || ' documentos' end || ' a ' || v_dest.para
             || ' · recordatorio el ' || to_char(p_recordar, 'DD/MM/YYYY'));
end $$;

-- ── 10 · El repaso: al llegar el recordatorio con la petición abierta, una tarea automática (una por petición) ───────

create or replace function public.conta_crm_documentos_repasar(p_lote integer default 200) returns integer
language plpgsql security definer set search_path = public as $$
declare p record; v_clave text; v_t uuid; v_resp record; v_faltan text; v_cliente text; v_n int := 0;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor repasa las peticiones.' using errcode = '42501'; end if;
  for p in select x.* from public.conta_crm_documento_peticion x
            where x.cerrada_at is null and x.tarea_id is null and x.recordar_el <= public._conta_crm_hoy()
            order by x.recordar_el limit p_lote for update skip locked loop
    -- Si entretanto llegó todo, se cierra y no hace falta tarea.
    if public._conta_crm_doc_cerrar_peticiones(p.account_id, p.party_id) > 0
       and exists (select 1 from public.conta_crm_documento_peticion where id = p.id and cerrada_at is not null) then
      continue;
    end if;
    v_clave := 'peticion:' || p.id::text;
    select t.id into v_t from public.conta_crm_tarea t where t.account_id = p.account_id and t.auto_clave = v_clave
     order by (t.hecha_at is null and t.archivado_at is null) desc, t.creado_at desc limit 1;
    if v_t is null then
      select string_agg('· ' || e.nombre, E'\n' order by e.orden, e.nombre) into v_faltan
        from public._conta_crm_doc_estado(p.account_id, p.party_id) e where e.requerido_id = any (p.requeridos) and e.estado <> 'tiene';
      select pa.name into v_cliente from public.party pa where pa.id = p.party_id and pa.account_id = p.account_id;
      select * into v_resp from public.conta_crm_responsable_de(p.account_id, p.party_id, 'general');
      begin
        insert into public.conta_crm_tarea (account_id, registro_id, party_id, titulo, detalle, vence_at, responsable_id, etiquetas,
                                            origen, origen_mensaje_id, auto_mensajes, auto_clave, auto_motivo)
        values (p.account_id, p.registro_id, p.party_id,
                left('Reclamar documentos a ' || coalesce(nullif(btrim(v_cliente), ''), 'el cliente'), 200),
                concat_ws(E'\n\n', 'Pedidos el ' || to_char(p.creada_at at time zone 'Europe/Madrid', 'DD/MM/YYYY') || ' a ' || p.para
                                     || ' y todavía faltan:', v_faltan,
                          'Creada sola por el recordatorio de la petición. Se cierra sola cuando llegue todo.',
                          case when v_resp.user_id is null then 'Sin responsable: ' || coalesce(v_resp.aviso, 'nadie lleva a este cliente.') else v_resp.aviso end),
                (public._conta_crm_habiles(public._conta_crm_hoy(), 2) + time '18:00') at time zone 'Europe/Madrid', v_resp.user_id,
                array['creada sola'], 'automatica', p.mensaje_id, case when p.mensaje_id is not null then array[p.mensaje_id] end,
                v_clave, 'documento_falta')
        returning id into v_t;
      exception when unique_violation then
        select t.id into v_t from public.conta_crm_tarea t where t.account_id = p.account_id and t.auto_clave = v_clave
         and t.hecha_at is null and t.archivado_at is null;
      end;
      v_n := v_n + 1;
    end if;
    update public.conta_crm_documento_peticion set tarea_id = v_t where id = p.id;
  end loop;
  return v_n;
end $$;

-- El repaso de cada minuto (CRM05) suma la vuelta de documentos. Lo demás, igual.
create or replace function public.conta_crm_tareas_repasar(p_lote integer default 500) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; v_rec int := 0; v_ven int := 0; v_esp int := 0; v_doc int := 0;
begin
  for r in select x.id, x.user_id, t.id tarea_id, t.account_id, t.titulo, t.registro_id from public.conta_crm_tarea_recordatorio x
             join public.conta_crm_tarea t on t.id = x.tarea_id
            where x.enviado_at is null and x.at <= now() order by x.at limit p_lote for update of x skip locked loop
    perform public._conta_crm_avisar(r.account_id, r.user_id, 'Recordatorio: «' || r.titulo || '»', 'tarea', r.tarea_id, r.registro_id);
    update public.conta_crm_tarea_recordatorio set enviado_at = now() where id = r.id;
    v_rec := v_rec + 1;
  end loop;
  for r in select t.id, t.account_id, t.titulo, t.registro_id, coalesce(t.responsable_id, t.creada_por) quien, t.creada_por, t.responsable_id
             from public.conta_crm_tarea t
            where t.hecha_at is null and t.archivado_at is null and t.vencida_avisada_at is null and t.vence_at is not null and t.vence_at < now()
            order by t.vence_at limit p_lote for update skip locked loop
    perform public._conta_crm_avisar(r.account_id, r.quien, 'Vencida: «' || r.titulo || '»', 'tarea', r.id, r.registro_id);
    update public.conta_crm_tarea set vencida_avisada_at = now() where id = r.id;
    v_ven := v_ven + 1;
  end loop;
  for r in select t.id, t.account_id, t.titulo, t.registro_id, t.responsable_id from public.conta_crm_tarea t
            where t.estado = 'esperando' and t.esperando_hasta is not null and t.esperando_hasta <= now() and t.hecha_at is null
            limit p_lote for update skip locked loop
    perform public._conta_crm_avisar(r.account_id, r.responsable_id, 'Se acabó la espera: «' || r.titulo || '»', 'tarea', r.id, r.registro_id);
    update public.conta_crm_tarea set estado = 'pendiente' where id = r.id;
    v_esp := v_esp + 1;
  end loop;
  -- FD14 · Las peticiones de documentos que llegan a su recordatorio sin todo: una tarea automática. Un fallo aquí no
  -- para los avisos de arriba.
  begin
    v_doc := public.conta_crm_documentos_repasar(least(p_lote, 200));
  exception when others then
    raise warning 'FD14 · repaso de documentos: %', sqlerrm;
  end;
  return jsonb_build_object('recordatorios', v_rec, 'vencidas', v_ven, 'esperas', v_esp, 'documentos', v_doc);
end $$;

-- ── 11 · Ajustes: la lista de requeridos del despacho ───────────────────────────────────────────────────────────────

create or replace function public._conta_crm_documentos_de_serie(p_cuenta uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if exists (select 1 from public.conta_crm_documento_requerido where account_id = p_cuenta) then return 0; end if;
  insert into public.conta_crm_documento_requerido (account_id, tipo_cliente, nombre, caduca_meses, orden, cambiado_por)
  select p_cuenta, x.tipo, x.nombre, x.meses, x.orden, auth.uid() from (values
    (null::text, 'Hoja de encargo firmada', null::smallint, 10::smallint),
    (null, 'DNI o NIE del titular o administrador', null, 20),
    (null, 'Certificado de titularidad bancaria', null, 30),
    (null, 'Mandato SEPA firmado', null, 40),
    ('autonomo', 'Alta censal en Hacienda (036 o 037)', null, 50),
    ('autonomo', 'Alta en el RETA', null, 60),
    ('sociedad', 'Escritura de constitución', null, 50),
    ('sociedad', 'Tarjeta del NIF de la sociedad', null, 60),
    ('sociedad', 'Poderes del administrador', null, 70),
    ('sociedad', 'Certificado digital de la sociedad', 24, 80),
    ('comunidad_bienes', 'Contrato de constitución de la comunidad', null, 50),
    ('comunidad_bienes', 'Tarjeta del NIF de la comunidad', null, 60),
    ('asociacion', 'Estatutos', null, 50),
    ('asociacion', 'Tarjeta del NIF de la entidad', null, 60)
  ) x(tipo, nombre, meses, orden)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.conta_crm_documentos_de_serie(p_cuenta uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien puede cambiar los ajustes del CRM pone la lista de documentos.' using errcode = '42501';
  end if;
  v_n := public._conta_crm_documentos_de_serie(p_cuenta);
  if v_n = 0 then return 'El despacho ya tiene su lista de documentos: no se ha cambiado nada.'; end if;
  return 'Puesta la lista de serie: ' || v_n || ' documentos requeridos.';
end $$;

-- Crea (p_id nulo) o cambia un requerido. Sin borrar: se desactiva (los documentos ya subidos lo siguen nombrando).
create or replace function public.conta_crm_documento_requerido_guardar(p_cuenta uuid, p_id uuid, p_tipo_cliente text,
  p_nombre text, p_caduca_meses integer, p_activo boolean default true, p_orden integer default null) returns text
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_tipo text := nullif(btrim(coalesce(p_tipo_cliente, '')), ''); v_nombre text := btrim(coalesce(p_nombre, ''));
begin
  if not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'Solo quien puede cambiar los ajustes del CRM cambia los documentos requeridos.' using errcode = '42501';
  end if;
  if length(v_nombre) < 2 then raise exception 'Ponle nombre al documento.' using errcode = '22023'; end if;
  if p_caduca_meses is not null and (p_caduca_meses < 1 or p_caduca_meses > 120) then
    raise exception 'La caducidad va de 1 a 120 meses (o sin caducidad).' using errcode = '22023';
  end if;
  begin
    if p_id is null then
      insert into public.conta_crm_documento_requerido (account_id, tipo_cliente, nombre, caduca_meses, activo, orden, cambiado_por)
      values (p_cuenta, v_tipo, v_nombre, p_caduca_meses, coalesce(p_activo, true),
              coalesce(p_orden, (select coalesce(max(orden), 0) + 10 from public.conta_crm_documento_requerido where account_id = p_cuenta)), auth.uid())
      returning id into v_id;
      return 'Añadido «' || v_nombre || '» a los requeridos' || coalesce(' de ' || v_tipo, ' de todos los clientes') || '.';
    end if;
    update public.conta_crm_documento_requerido
       set tipo_cliente = v_tipo, nombre = v_nombre, caduca_meses = p_caduca_meses, activo = coalesce(p_activo, activo),
           orden = coalesce(p_orden, orden), cambiado_at = now(), cambiado_por = auth.uid()
     where id = p_id and account_id = p_cuenta returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya hay un requerido «%» para ese tipo de cliente.', v_nombre using errcode = '23505';
  end;
  if v_id is null then raise exception 'Ese requerido no es de este despacho.' using errcode = '42501'; end if;
  return 'Guardado «' || v_nombre || '»' || case when coalesce(p_activo, true) then '' else ' (desactivado: ya no se pide)' end || '.';
end $$;

-- ── 12 · La siembra: solo despachos con CRM que no tengan ninguno (añadir) ─────────────────────────────────────────

do $$
declare c uuid;
begin
  for c in select distinct o.account_id from public.conta_crm_objeto o where o.clave = 'cliente'
              and not exists (select 1 from public.conta_crm_documento_requerido r where r.account_id = o.account_id) loop
    perform public._conta_crm_documentos_de_serie(c);
  end loop;
end $$;

-- ── 13 · Permisos ──────────────────────────────────────────────────────────────────────────────────────────────────

revoke all on function public._conta_crm_doc_cliente_ok(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_doc_puede_escribir(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_doc_tipo(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_doc_estado(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_doc_destino(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_doc_cerrar_peticiones(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_documentos_de_serie(uuid) from public, anon, authenticated;
revoke all on function public.conta_crm_documentos_repasar(integer) from public, anon, authenticated;
grant execute on function public.conta_crm_documentos_repasar(integer) to service_role;
grant execute on function public._conta_crm_hoy() to authenticated, service_role;
do $$
declare f text;
begin
  foreach f in array array['public.conta_crm_documentos_cliente(uuid, uuid)', 'public.conta_crm_documentos_de_mensaje(uuid, uuid)',
                           'public.conta_crm_documento_guardar(uuid, uuid, text, text, text, bigint, uuid, date, text, uuid)',
                           'public.conta_crm_documento_archivar(uuid, boolean)',
                           'public.conta_crm_documentos_pedir(uuid, uuid, uuid[], text, text, date)',
                           'public.conta_crm_documentos_de_serie(uuid)',
                           'public.conta_crm_documento_requerido_guardar(uuid, uuid, text, text, integer, boolean, integer)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r
              where r.tipo = 'tabla' and r.propia and r.recurso in ('conta_crm_documento_requerido', 'conta_crm_documento_peticion') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
