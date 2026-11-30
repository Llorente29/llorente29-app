-- supabase/migrations/20261130T2000_r23i_enviar_facturas.sql
--
-- R23i · «Enviar las facturas» a los clientes, después de emitirlas (R23). Va APAGADO: nada sale hasta que se encienda
-- «Envío de facturas a clientes» en la empresa (Ajustes › Ejercicio). Aplicar esta migración no enciende nada.
--   1. conta_envio_facturas_ajuste (NUEVA): por empresa, el interruptor (apagado por defecto) y el texto del correo (asunto y
--      cuerpo con {cliente}, {numero}, {mes} y {empresa}; vacío = el borrador de Sumied), el remitente y a quién se responde.
--   2. conta_factura_envio (NUEVA): el registro de cada envío: quién, cuándo, a qué correo, desde qué remitente, con qué PDF
--      (la ruta y la huella del guardado al emitir), el id del proveedor, el resultado y, si el proveedor los da, los avisos
--      (entregado, rebotado, queja, retrasado).
--   3. Las funciones:
--      · conta_envio_facturas_encender / conta_envio_facturas_texto_guardar: el interruptor (solo un administrador) y el
--        texto (administrador o encargado);
--      · conta_envio_facturas_del_mes: la lista de la pantalla (las emitidas del mes, el correo de la ficha y el último envío);
--      · conta_envio_factura_empezar: LA PUERTA. La llama la función del servidor con la sesión de quien pulsa, antes de
--        tocar el proveedor: con el interruptor apagado, sin PDF guardado, sin correo válido en la ficha, ya enviada (sin
--        «reenviar») o con otro envío en marcha, no apunta nada y lo dice. El correo de destino lo pone la base (la ficha),
--        nunca la pantalla;
--      · conta_envio_factura_resultado y conta_envio_factura_aviso: solo el servidor (service_role).
--   4. R23s (30/11) · POR DÓNDE SALE: el Gmail de la empresa («Conectar con Google»), con un solo permiso, enviar correo
--      (gmail.send). conta_envio_gmail (NUEVA): la conexión de cada empresa (sin conectar, conectada o hay que volver a
--      conectar), la dirección desde la que sale y cuándo se comprobó con un correo de prueba. El permiso de Google, en el
--      Vault (como el certificado), nunca en una tabla. El servicio de correo de Sumied (Resend) se queda como la otra
--      opción (`via`), para empresas sin Google; la empresa elige una. Al nacer, Gmail.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2000_r23i_enviar_facturas.down.sql
-- cambia: public.conta_envio_facturas_ajuste · prueba: supabase/staging/sql/20261130_r23i_enviar_facturas_prueba.sql
-- cambia: public.conta_factura_envio · prueba: supabase/staging/sql/20261130_r23i_enviar_facturas_prueba.sql

-- 1 · El interruptor y el texto, por empresa ------------------------------------------------------------------------------------
create table if not exists public.conta_envio_facturas_ajuste (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  encendido boolean not null default false,
  asunto text check (asunto is null or length(asunto) <= 200),
  cuerpo text check (cuerpo is null or length(cuerpo) <= 4000),
  remitente text,
  responder_a text,
  -- R23s · Por dónde sale: el Gmail de la empresa (conta_envio_gmail) o el servicio de correo de Sumied (Resend).
  via text not null default 'gmail' check (via in ('gmail', 'resend')),
  encendido_at timestamptz,
  encendido_por text,
  cambiado_at timestamptz not null default now(),
  cambiado_por text
);
comment on table public.conta_envio_facturas_ajuste is
  'R23i · Envío de facturas a clientes, por empresa: el interruptor (apagado por defecto) y el texto del correo. Solo lo escriben conta_envio_facturas_encender y conta_envio_facturas_texto_guardar.';
alter table public.conta_envio_facturas_ajuste enable row level security;
drop policy if exists conta_envio_facturas_ajuste_leer on public.conta_envio_facturas_ajuste;
create policy conta_envio_facturas_ajuste_leer on public.conta_envio_facturas_ajuste for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_envio_facturas_ajuste from anon, authenticated;
grant select on public.conta_envio_facturas_ajuste to authenticated;
grant all on public.conta_envio_facturas_ajuste to service_role;

-- 2 · El registro de cada envío --------------------------------------------------------------------------------------------------
create table if not exists public.conta_factura_envio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  invoice_id uuid not null references public.customer_invoice(id),
  para text not null,
  remitente text,
  asunto text,
  pdf_path text not null,
  pdf_sha256 text not null,
  estado text not null default 'enviando' check (estado in ('enviando', 'enviada', 'fallo', 'entregada', 'rebotada', 'queja', 'retrasada')),
  motivo text,
  proveedor text not null default 'resend' check (proveedor in ('resend', 'gmail')),
  proveedor_id text unique,
  reenvio boolean not null default false,
  quien_id uuid,
  quien_nombre text,
  creado_at timestamptz not null default now(),
  resuelto_at timestamptz,
  aviso_at timestamptz,
  avisos jsonb not null default '[]'::jsonb
);
create index if not exists conta_factura_envio_factura_idx on public.conta_factura_envio (invoice_id, creado_at desc);
create index if not exists conta_factura_envio_empresa_idx on public.conta_factura_envio (company_id, creado_at desc);
comment on table public.conta_factura_envio is
  'R23i · Cada envío de una factura emitida a su cliente: quién, cuándo, a qué correo, con qué PDF (el guardado al emitir), el id del proveedor, el resultado y los avisos del proveedor (rebotes). Solo lo escriben las funciones conta_envio_factura_*.';
alter table public.conta_factura_envio enable row level security;
drop policy if exists conta_factura_envio_leer on public.conta_factura_envio;
create policy conta_factura_envio_leer on public.conta_factura_envio for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_factura_envio from anon, authenticated;
grant select on public.conta_factura_envio to authenticated;
grant all on public.conta_factura_envio to service_role;

-- R23s · Donde ya estaban las dos tablas de antes del R23s (staging, aplicado de verdad desde la rama del #889), sus columnas
-- nuevas. En producción no hace nada: las crea el create de arriba.
alter table public.conta_envio_facturas_ajuste add column if not exists via text not null default 'gmail' check (via in ('gmail', 'resend'));
alter table public.conta_factura_envio add column if not exists proveedor text not null default 'resend' check (proveedor in ('resend', 'gmail'));

-- 2b · R23s · La conexión con el Gmail de la empresa ---------------------------------------------------------------------------
-- Una fila por empresa. Lo secreto (el permiso de Google que dura) NO está aquí: está en el Vault, con el nombre
-- «gmail:<empresa>:renovacion», y solo lo leen las funciones del servidor. La huella del «state» de la autorización, sí
-- (es una huella, no el valor), y la tabla no la lee nadie más que el servidor: a la pantalla sale por conta_envio_facturas_del_mes.
create table if not exists public.conta_envio_gmail (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  estado text not null default 'sin_conectar' check (estado in ('sin_conectar', 'conectada', 'reconectar')),
  -- Desde qué dirección sale: la de la cuenta o una de sus «Enviar como». Solo vale cuando el correo de prueba ha llegado
  -- con ella en «De» (desde_comprobado_at): con solo enviar, Google no deja a Sumied ver la lista de «Enviar como».
  desde text,
  prueba_para text,
  prueba_at timestamptz,
  desde_comprobado_at timestamptz,
  desde_comprobado_por text,
  motivo text,
  conectado_at timestamptz,
  conectado_por text,
  estado_oauth_huella text unique,
  estado_oauth_at timestamptz,
  vuelta text,
  cambiado_at timestamptz not null default now()
);
comment on table public.conta_envio_gmail is
  'R23s · La conexión de cada empresa con su Gmail para enviar las facturas (solo el permiso de enviar). El permiso de Google está en el Vault (gmail:<empresa>:renovacion), nunca aquí. Solo la escriben la función conta-envio-gmail y las conta_envio_gmail_*.';
alter table public.conta_envio_gmail enable row level security;
revoke all on public.conta_envio_gmail from anon, authenticated;
grant all on public.conta_envio_gmail to service_role;

-- El permiso de Google de una empresa, en el Vault (solo el servidor).
create or replace function public.conta_envio_gmail_secreto(p_company uuid)
returns text language plpgsql stable security definer set search_path = public, vault as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'gmail:' || p_company::text || ':renovacion';
  return v;
end $$;

create or replace function public.conta_envio_gmail_secreto_poner(p_company uuid, p_valor text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v_nombre text := 'gmail:' || p_company::text || ':renovacion'; v_id uuid;
begin
  if nullif(btrim(coalesce(p_valor, '')), '') is null then raise exception 'El permiso de Google llega vacío.' using errcode = '22023'; end if;
  select id into v_id from vault.secrets where name = v_nombre;
  if v_id is null then perform vault.create_secret(p_valor, v_nombre, 'R23s · Gmail · enviar facturas');
  else perform vault.update_secret(v_id, p_valor, v_nombre, 'R23s · Gmail · enviar facturas'); end if;
end $$;

-- Quita el permiso del Vault y deja la conexión como diga `p_estado` (sin_conectar al desconectar; reconectar si Google lo retiró).
create or replace function public.conta_envio_gmail_quitar(p_company uuid, p_estado text, p_motivo text default null, p_quien_nombre text default null)
returns boolean language plpgsql security definer set search_path = public, vault as $$
declare n int;
begin
  if p_estado not in ('sin_conectar', 'reconectar') then raise exception 'Estado de Gmail que no vale: %.', p_estado using errcode = '22023'; end if;
  delete from vault.secrets where name = 'gmail:' || p_company::text || ':renovacion';
  get diagnostics n = row_count;
  update public.conta_envio_gmail set estado = p_estado, motivo = case when p_estado = 'reconectar' then left(coalesce(p_motivo, ''), 300) end,
         desde_comprobado_at = case when p_estado = 'sin_conectar' then null else desde_comprobado_at end,
         desde = case when p_estado = 'sin_conectar' then null else desde end,
         estado_oauth_huella = null, estado_oauth_at = null, cambiado_at = now(),
         conectado_por = case when p_estado = 'sin_conectar' then p_quien_nombre else conectado_por end
   where company_id = p_company;
  return n > 0;
end $$;

-- «Ha llegado bien» o «ha llegado desde otra dirección», después del correo de prueba (administrador o encargado).
create or replace function public.conta_envio_gmail_comprobar(p_company uuid, p_bien boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_g public.conta_envio_gmail; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia desde dónde salen las facturas.' using errcode = '42501';
  end if;
  select * into v_g from public.conta_envio_gmail where company_id = p_company for update;
  if v_g.estado is distinct from 'conectada' then raise exception 'El Gmail de la empresa no está conectado: conéctalo antes.' using errcode = '23514'; end if;
  if v_g.desde is null or v_g.prueba_at is null then raise exception 'Primero escribe desde qué dirección sale y manda el correo de prueba.' using errcode = '23514'; end if;
  if coalesce(p_bien, false) then
    update public.conta_envio_gmail set desde_comprobado_at = now(), desde_comprobado_por = v_quien, cambiado_at = now() where company_id = p_company;
    return jsonb_build_object('bien', true, 'frase', format('Comprobado: las facturas salen desde %s.', v_g.desde));
  end if;
  update public.conta_envio_gmail set desde = null, desde_comprobado_at = null, prueba_at = null, cambiado_at = now() where company_id = p_company;
  return jsonb_build_object('bien', false, 'frase', format(
    'No sale nada desde %s. En ese Gmail, la dirección tiene que estar en Configuración › Cuentas › «Enviar como»; añádela allí y vuelve a escribirla aquí.', v_g.desde));
end $$;

-- Por dónde sale (solo un administrador): el Gmail de la empresa o el servicio de correo de Sumied.
create or replace function public.conta_envio_facturas_via(p_company uuid, p_via text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then raise exception 'Solo un administrador de la cuenta cambia por dónde salen las facturas.' using errcode = '42501'; end if;
  if p_via not in ('gmail', 'resend') then raise exception 'Por dónde sale: el Gmail de la empresa o el servicio de correo de Sumied.' using errcode = '22023'; end if;
  insert into public.conta_envio_facturas_ajuste (company_id, account_id, via, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, p_via, now(), v_quien)
  on conflict (company_id) do update set via = excluded.via, cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('via', p_via, 'frase', case p_via when 'gmail' then 'Las facturas salen desde el Gmail de la empresa.'
    else 'Las facturas salen por el servicio de correo de Sumied.' end);
end $$;

-- 3 · Las comprobaciones de siempre ----------------------------------------------------------------------------------------------
-- Un correo que vale como destino o remitente: sin espacios, comas, ángulos ni saltos.
create or replace function public._conta_envio_correo(p text) returns text language sql immutable as $$
  select case when lower(btrim(coalesce(p, ''))) ~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then lower(btrim(p)) end $$;

-- Las marcas que admite el texto: {cliente}, {numero}, {mes} y {empresa}. Devuelve la primera que no vale (null: todas valen).
create or replace function public._conta_envio_marca_mala(p text) returns text language sql immutable as $$
  select m[1] from regexp_matches(coalesce(p, ''), '\{([^}]*)\}', 'g') m where m[1] not in ('cliente', 'numero', 'mes', 'empresa') limit 1 $$;

-- 4 · El interruptor (solo un administrador) --------------------------------------------------------------------------------------
create or replace function public.conta_envio_facturas_encender(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga el envío de facturas.' using errcode = '42501';
  end if;
  insert into public.conta_envio_facturas_ajuste (company_id, account_id, encendido, encendido_at, encendido_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set encendido = excluded.encendido, encendido_at = now(), encendido_por = v_quien, cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('encendido', coalesce(p_encendido, false),
    'frase', case when p_encendido then 'Encendido: desde ahora se pueden enviar las facturas emitidas a los clientes.'
                  else 'Apagado: no se puede enviar ninguna factura a los clientes.' end);
end $$;

-- 5 · El texto del correo (administrador o encargado) -----------------------------------------------------------------------------
create or replace function public.conta_envio_facturas_texto_guardar(p_company uuid, p_asunto text, p_cuerpo text, p_remitente text default null,
                                                                   p_responder_a text default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_mala text; v_rem text; v_resp text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia el texto del correo.' using errcode = '42501';
  end if;
  v_mala := coalesce(public._conta_envio_marca_mala(p_asunto), public._conta_envio_marca_mala(p_cuerpo));
  if v_mala is not null then
    raise exception 'El texto lleva «{%}», que no se puede rellenar: usa {cliente}, {numero}, {mes} o {empresa}.', v_mala using errcode = '22023';
  end if;
  if length(coalesce(p_asunto, '')) > 200 then raise exception 'El asunto es demasiado largo (200 letras como mucho).' using errcode = '22023'; end if;
  if length(coalesce(p_cuerpo, '')) > 4000 then raise exception 'El texto es demasiado largo (4.000 letras como mucho).' using errcode = '22023'; end if;
  v_rem := public._conta_envio_correo(p_remitente); v_resp := public._conta_envio_correo(p_responder_a);
  if nullif(btrim(coalesce(p_remitente, '')), '') is not null and v_rem is null then raise exception 'El correo del remitente no vale.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_responder_a, '')), '') is not null and v_resp is null then raise exception 'El correo para las respuestas no vale.' using errcode = '22023'; end if;
  insert into public.conta_envio_facturas_ajuste (company_id, account_id, asunto, cuerpo, remitente, responder_a, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, nullif(btrim(coalesce(p_asunto, '')), ''), nullif(btrim(coalesce(p_cuerpo, '')), ''), v_rem, v_resp, now(), v_quien)
  on conflict (company_id) do update set asunto = excluded.asunto, cuerpo = excluded.cuerpo, remitente = excluded.remitente, responder_a = excluded.responder_a,
    cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('frase', 'Guardado el texto del correo de las facturas.');
end $$;

-- 6 · La lista de la pantalla --------------------------------------------------------------------------------------------------
-- El correo de envío: el de la ficha del cliente en Sumied (customer_fiscal.email). Nada más: si falta, la pantalla lo dice.
create or replace function public._conta_envio_correo_ficha(p_party uuid) returns text language sql stable security definer set search_path = public as $$
  select nullif(btrim(f.email), '') from public.customer_fiscal f where f.party_id = p_party $$;

create or replace function public.conta_envio_facturas_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_a public.conta_envio_facturas_ajuste; v_lista jsonb; v_g public.conta_envio_gmail;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into v_g from public.conta_envio_gmail where company_id = p_company;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select * into v_a from public.conta_envio_facturas_ajuste where company_id = p_company;
  select coalesce(jsonb_agg(x order by x->>'serie', (x->>'numero_n')::int nulls last, x->>'numero'), '[]'::jsonb) into v_lista from (
    select jsonb_build_object(
      'invoice_id', i.id, 'serie', e.serie, 'cliente_codigo', e.cliente, 'prueba', e.prueba,
      'numero', i.number_text, 'numero_n', i.number, 'fecha', i.issue_date, 'total', i.total,
      'party_id', i.party_id, 'cliente', coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), i.customer->>'nombre'),
      'correo', public._conta_envio_correo_ficha(i.party_id), 'correo_vale', public._conta_envio_correo(public._conta_envio_correo_ficha(i.party_id)) is not null,
      'pdf_path', i.pdf_path, 'con_pdf', i.pdf_path is not null and i.pdf_sha256 is not null,
      'envios', (select count(*) from public.conta_factura_envio v where v.invoice_id = i.id),
      'ultimo', (select jsonb_build_object('id', v.id, 'estado', v.estado, 'para', v.para, 'at', coalesce(v.aviso_at, v.resuelto_at, v.creado_at),
                   'enviada_at', v.resuelto_at, 'motivo', v.motivo, 'quien', v.quien_nombre)
                   from public.conta_factura_envio v where v.invoice_id = i.id order by v.creado_at desc limit 1),
      'ya_enviada', exists (select 1 from public.conta_factura_envio v where v.invoice_id = i.id and v.estado in ('enviada', 'entregada', 'retrasada'))) x
      from public.conta_factura_sumied_emitida e
      join public.customer_invoice i on i.id = e.invoice_id
      left join public.party p on p.id = i.party_id
      left join public.customer_fiscal f on f.party_id = i.party_id
     where e.company_id = p_company and e.mes = p_mes and i.status = 'emitida'
  ) s;
  return jsonb_build_object(
    'ajuste', jsonb_build_object('encendido', coalesce(v_a.encendido, false), 'asunto', v_a.asunto, 'cuerpo', v_a.cuerpo, 'remitente', v_a.remitente,
      'responder_a', v_a.responder_a, 'encendido_at', v_a.encendido_at, 'encendido_por', v_a.encendido_por,
      'empresa_correo', (select public._conta_envio_correo(c.email) from public.company c where c.id = p_company),
      'via', coalesce(v_a.via, 'gmail'),
      -- R23s · El Gmail de la empresa: lo público (nunca el permiso).
      'gmail', jsonb_build_object('estado', coalesce(v_g.estado, 'sin_conectar'), 'desde', v_g.desde, 'prueba_para', v_g.prueba_para,
        'prueba_at', v_g.prueba_at, 'comprobado_at', v_g.desde_comprobado_at, 'comprobado_por', v_g.desde_comprobado_por, 'motivo', v_g.motivo,
        'conectado_at', v_g.conectado_at, 'conectado_por', v_g.conectado_por)),
    'facturas', v_lista);
end $$;

-- 7 · LA PUERTA: empezar un envío (con la sesión de quien pulsa) ------------------------------------------------------------------
create or replace function public.conta_envio_factura_empezar(p_invoice uuid, p_reenvio boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_f public.customer_invoice; v_a public.conta_envio_facturas_ajuste; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_para text; v_ficha text; v_id uuid; v_cliente text; v_emp record; v_mes text; v_g public.conta_envio_gmail; v_via text;
begin
  select * into v_f from public.customer_invoice where id = p_invoice for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta envía facturas.' using errcode = '42501';
  end if;
  -- El interruptor de la empresa: apagado (o sin poner), no sale nada.
  select * into v_a from public.conta_envio_facturas_ajuste where company_id = v_f.company_id;
  if not coalesce(v_a.encendido, false) then
    raise exception 'El envío de facturas a clientes está apagado en esta empresa: no se ha enviado nada. Se enciende en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  if v_f.status <> 'emitida' then raise exception 'La factura no está emitida: no se envía.' using errcode = '23514'; end if;
  -- R23s · Por el Gmail de la empresa: conectado y con la dirección comprobada. Si no, no sale nada y se dice.
  v_via := coalesce(v_a.via, 'gmail');
  if v_via = 'gmail' then
    select * into v_g from public.conta_envio_gmail where company_id = v_f.company_id;
    if v_g.estado is distinct from 'conectada' and v_g.estado is distinct from 'reconectar' then
      raise exception 'El Gmail de la empresa no está conectado: no se ha enviado nada. Se conecta en Ajustes › Ejercicio › «Envío de facturas a clientes».' using errcode = '23514';
    end if;
    if v_g.estado = 'reconectar' then
      raise exception 'Google ya no deja a Sumied enviar desde el Gmail de la empresa: no se ha enviado nada. Vuelve a conectar en Ajustes › Ejercicio.' using errcode = '23514';
    end if;
    if v_g.desde is null or v_g.desde_comprobado_at is null then
      raise exception 'Falta comprobar desde qué dirección salen las facturas (el correo de prueba): no se ha enviado nada. Se hace en Ajustes › Ejercicio.' using errcode = '23514';
    end if;
  end if;
  if v_f.pdf_path is null or v_f.pdf_sha256 is null then
    raise exception 'La % aún no tiene su PDF guardado: hazlo en «Emitir las facturas» antes de enviarla.', v_f.number_text using errcode = '23514';
  end if;
  v_ficha := public._conta_envio_correo_ficha(v_f.party_id);
  v_para := public._conta_envio_correo(v_ficha);
  if v_ficha is null then raise exception 'El cliente de la % no tiene correo en su ficha: ponlo allí y vuelve a enviar.', v_f.number_text using errcode = '23514'; end if;
  if v_para is null then raise exception 'El correo de la ficha del cliente de la % no vale («%»): corrígelo en su ficha.', v_f.number_text, left(v_ficha, 80) using errcode = '23514'; end if;
  if exists (select 1 from public.conta_factura_envio where invoice_id = p_invoice and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'La % ya se está enviando: espera un momento.', v_f.number_text using errcode = '23505';
  end if;
  if not coalesce(p_reenvio, false) and exists (select 1 from public.conta_factura_envio where invoice_id = p_invoice and estado in ('enviada', 'entregada', 'retrasada')) then
    raise exception 'La % ya se envió: para mandarla otra vez, pulsa «Reenviar».', v_f.number_text using errcode = '23505';
  end if;
  -- R23s · Por dónde sale queda apuntado al empezar (lo decide la base, no la función).
  insert into public.conta_factura_envio (account_id, company_id, invoice_id, para, pdf_path, pdf_sha256, reenvio, quien_id, quien_nombre, proveedor)
  values (v_f.account_id, v_f.company_id, p_invoice, v_para, v_f.pdf_path, v_f.pdf_sha256, coalesce(p_reenvio, false), auth.uid(), v_quien, v_via)
  returning id into v_id;
  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), v_f.customer->>'nombre', '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_f.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) nombre, email into v_emp from public.company where id = v_f.company_id;
  select mes into v_mes from public.conta_factura_sumied_emitida where invoice_id = p_invoice;
  return jsonb_build_object('envio', v_id, 'para', v_para, 'pdf_path', v_f.pdf_path, 'numero', v_f.number_text, 'fecha', v_f.issue_date,
    'total', v_f.total, 'cliente', coalesce(v_cliente, ''), 'mes', coalesce(v_mes, to_char(v_f.issue_date, 'YYYY-MM')), 'empresa', coalesce(v_emp.nombre, ''),
    'empresa_correo', v_emp.email, 'asunto', v_a.asunto, 'cuerpo', v_a.cuerpo, 'remitente', v_a.remitente, 'responder_a', v_a.responder_a,
    'account_id', v_f.account_id, 'company_id', v_f.company_id, 'via', v_via, 'gmail_desde', case when v_via = 'gmail' then v_g.desde end);
end $$;

-- 8 · El resultado y los avisos del proveedor (solo el servidor) ---------------------------------------------------------------
create or replace function public.conta_envio_factura_resultado(p_envio uuid, p_ok boolean, p_proveedor_id text, p_motivo text, p_remitente text, p_asunto text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.conta_factura_envio;
begin
  update public.conta_factura_envio set estado = case when p_ok then 'enviada' else 'fallo' end, proveedor_id = nullif(p_proveedor_id, ''),
         motivo = case when p_ok then null else coalesce(nullif(btrim(p_motivo), ''), 'sin motivo') end, remitente = p_remitente, asunto = p_asunto, resuelto_at = now()
   where id = p_envio and estado = 'enviando' returning * into v;
  if v.id is null then raise exception 'Ese envío no está en marcha.' using errcode = 'P0002'; end if;
  if p_ok then
    update public.customer_invoice set sent_at = now() where id = v.invoice_id;
    perform public._conta_venta_evento(v.invoice_id, 'enviada', format('Enviada a %s desde %s.', v.para, coalesce(p_remitente, '')),
      jsonb_build_object('para', v.para, 'envio', v.id, 'correo_id', p_proveedor_id, 'reenvio', v.reenvio), v.quien_nombre);
  else
    perform public._conta_venta_evento(v.invoice_id, 'correo_no', format('No se ha enviado a %s: %s', v.para, coalesce(p_motivo, '')),
      jsonb_build_object('para', v.para, 'envio', v.id), v.quien_nombre);
  end if;
end $$;

-- Los avisos de Resend (webhook): email.delivered, email.bounced, email.complained, email.delivery_delayed. Un rebote o una
-- queja no se tapan con un «entregado» que llegue después.
create or replace function public.conta_envio_factura_aviso(p_proveedor_id text, p_tipo text, p_detalle jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_estado text; v_id uuid;
begin
  v_estado := case p_tipo when 'email.delivered' then 'entregada' when 'email.bounced' then 'rebotada' when 'email.complained' then 'queja'
                          when 'email.delivery_delayed' then 'retrasada' end;
  update public.conta_factura_envio set
         estado = case when v_estado is null then estado
                       when estado in ('rebotada', 'queja') then estado
                       when estado = 'entregada' and v_estado = 'retrasada' then estado
                       else v_estado end,
         motivo = case when v_estado in ('rebotada', 'queja') then coalesce(nullif(left(p_detalle->>'motivo', 300), ''), motivo) else motivo end,
         aviso_at = now(), avisos = avisos || jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'at', now(), 'detalle', coalesce(p_detalle, '{}'::jsonb)))
   where proveedor_id = p_proveedor_id returning id into v_id;
  return v_id is not null;
end $$;

revoke all on function public._conta_envio_correo(text), public._conta_envio_marca_mala(text), public._conta_envio_correo_ficha(uuid) from public, anon, authenticated;
revoke all on function public.conta_envio_facturas_encender(uuid, boolean, text) from public, anon;
revoke all on function public.conta_envio_facturas_texto_guardar(uuid, text, text, text, text, text) from public, anon;
revoke all on function public.conta_envio_facturas_del_mes(uuid, text) from public, anon;
revoke all on function public.conta_envio_factura_empezar(uuid, boolean, text) from public, anon;
revoke all on function public.conta_envio_factura_resultado(uuid, boolean, text, text, text, text) from public, anon, authenticated;
revoke all on function public.conta_envio_gmail_secreto(uuid), public.conta_envio_gmail_secreto_poner(uuid, text), public.conta_envio_gmail_quitar(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.conta_envio_gmail_comprobar(uuid, boolean, text), public.conta_envio_facturas_via(uuid, text, text) from public, anon;
grant execute on function public.conta_envio_gmail_secreto(uuid), public.conta_envio_gmail_secreto_poner(uuid, text), public.conta_envio_gmail_quitar(uuid, text, text, text) to service_role;
grant execute on function public.conta_envio_gmail_comprobar(uuid, boolean, text), public.conta_envio_facturas_via(uuid, text, text) to authenticated;
revoke all on function public.conta_envio_factura_aviso(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_envio_facturas_encender(uuid, boolean, text) to authenticated;
grant execute on function public.conta_envio_facturas_texto_guardar(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.conta_envio_facturas_del_mes(uuid, text) to authenticated;
grant execute on function public.conta_envio_factura_empezar(uuid, boolean, text) to authenticated;
grant execute on function public.conta_envio_factura_resultado(uuid, boolean, text, text, text, text) to service_role;
grant execute on function public.conta_envio_factura_aviso(text, text, jsonb) to service_role;
