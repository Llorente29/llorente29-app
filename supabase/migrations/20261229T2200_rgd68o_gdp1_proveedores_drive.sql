-- GDP1 · Las facturas de proveedores que llegan a contacto@ acaban solas en la carpeta de gastos de su empresa (Julio, 29/12).
--
-- Hasta hoy, conta-drive-guardar solo copiaba los adjuntos de clientes reconocidos, y los correos automáticos (GoCardless…) ni
-- entraban en el CRM. Ahora cada despacho apunta, por empresa, los remitentes de sus proveedores (una dirección o «@dominio»);
-- una pasada nueva de conta-drive-guardar busca en Gmail sus correos con adjunto desde la fecha de la regla y copia los PDF,
-- fotos y XML a la carpeta de gastos de esa empresa (conta_drive_carpeta). conta-drive-gastos los lee cada 15 min con la regla
-- de oro: nada entra dos veces (mismo contenido en Drive, mismo documento en Sumied o en Cegid). No crea conversaciones ni
-- prospectos. QBO y Anny comparten buzón: un remitente puede ser de varias empresas (GoCardless factura a las dos) y entonces la empresa
-- se decide por el contenido del correo (NIF o nombre); si no está claro, NO se guarda: queda «a revisar» y una persona elige la empresa.
--
-- Solo AÑADE: dos tablas y funciones nuevas. No cambia ninguna fila ni función existente. NACE APAGADO: sin reglas no hace nada.

create table if not exists public.conta_drive_remitente (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  patron text not null check (patron ~ '^([a-z0-9._%+''-]+)?@[a-z0-9.-]+\.[a-z]{2,}$'),
  desde date not null default date '2026-10-01',
  activa boolean not null default true,
  nota text,
  creada_at timestamptz not null default now(),
  creada_por text,
  unique (company_id, patron)
);
comment on table public.conta_drive_remitente is
  'GDP1 · Remitentes de proveedores de una empresa: sus correos con adjunto del buzón compartido van a la carpeta de gastos de esa empresa.';
alter table public.conta_drive_remitente enable row level security;

create table if not exists public.conta_drive_proveedor_correo (
  buzon_id uuid not null references public.conta_crm_canal_buzon(id) on delete cascade,
  gmail_id text not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  resultado text not null check (resultado in ('hecho', 'sin_adjuntos', 'a_revisar', 'error')),
  asunto text,
  de text,
  candidatas uuid[],
  empresa_forzada uuid references public.company(id) on delete set null,
  guardados integer not null default 0,
  repetidos integer not null default 0,
  intentos integer not null default 1,
  visto_at timestamptz not null default now(),
  primary key (buzon_id, gmail_id)
);
alter table public.conta_drive_proveedor_correo enable row level security;

-- Lo que ve y cambia una administradora o un encargado ---------------------------------------------------------------------
create or replace function public.conta_drive_remitentes(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'company_id', r.company_id, 'empresa', c.name, 'patron', r.patron, 'desde', r.desde, 'activa', r.activa, 'nota', r.nota,
      'carpeta', exists (select 1 from public.conta_drive_carpeta k where k.company_id = r.company_id and k.activa),
      'correos', (select count(*) from public.conta_drive_proveedor_correo x where x.account_id = r.account_id and x.resultado = 'hecho'))
      order by c.name, r.patron)
    from public.conta_drive_remitente r join public.company c on c.id = r.company_id where r.account_id = p_cuenta), '[]'::jsonb);
end $$;
revoke all on function public.conta_drive_remitentes(uuid) from public, anon;
grant execute on function public.conta_drive_remitentes(uuid) to authenticated, service_role;

-- Los correos que no se supo de qué empresa eran: no se guardaron; una persona elige.
create or replace function public.conta_drive_proveedor_a_revisar(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('buzon', x.buzon_id, 'gmail_id', x.gmail_id, 'asunto', x.asunto, 'de', x.de, 'visto', x.visto_at,
      'candidatas', (select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.name)) from public.company c where c.id = any (x.candidatas)))
      order by x.visto_at desc)
    from public.conta_drive_proveedor_correo x where x.account_id = p_cuenta and x.resultado = 'a_revisar'), '[]'::jsonb);
end $$;
revoke all on function public.conta_drive_proveedor_a_revisar(uuid) from public, anon;
grant execute on function public.conta_drive_proveedor_a_revisar(uuid) to authenticated, service_role;

-- Elegir la empresa de un correo a revisar: la pasada siguiente (5 min) lo guarda en su carpeta de gastos.
create or replace function public.conta_drive_proveedor_asignar(p_cuenta uuid, p_buzon uuid, p_gmail text, p_company uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.company where id = p_company and account_id = p_cuenta) then
    raise exception 'Esa empresa no es de esta cuenta.' using errcode = 'P0002';
  end if;
  update public.conta_drive_proveedor_correo set resultado = 'error', intentos = 0, empresa_forzada = p_company
   where account_id = p_cuenta and buzon_id = p_buzon and gmail_id = p_gmail and resultado = 'a_revisar';
end $$;
revoke all on function public.conta_drive_proveedor_asignar(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.conta_drive_proveedor_asignar(uuid, uuid, text, uuid) to authenticated, service_role;

create or replace function public.conta_drive_remitente_guardar(p_cuenta uuid, p_company uuid, p_patron text, p_desde date default null,
                                                                p_activa boolean default true, p_nota text default null,
                                                                p_quien text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_patron text := lower(btrim(coalesce(p_patron, '')));
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.company where id = p_company and account_id = p_cuenta) then
    raise exception 'Esa empresa no es de esta cuenta.' using errcode = 'P0002';
  end if;
  if v_patron !~ '^([a-z0-9._%+''-]+)?@[a-z0-9.-]+\.[a-z]{2,}$' then
    raise exception 'Eso no es una dirección ni un dominio (por ejemplo facturas@proveedor.es o @proveedor.es).' using errcode = '22023';
  end if;
  insert into public.conta_drive_remitente (account_id, company_id, patron, desde, activa, nota, creada_por)
  values (p_cuenta, p_company, v_patron, coalesce(p_desde, date '2026-10-01'), coalesce(p_activa, true), nullif(btrim(p_nota), ''), p_quien)
  on conflict (company_id, patron) do update set desde = coalesce(p_desde, conta_drive_remitente.desde),
    activa = coalesce(p_activa, conta_drive_remitente.activa), nota = coalesce(nullif(btrim(p_nota), ''), conta_drive_remitente.nota);
  return jsonb_build_object('ok', true, 'patron', v_patron,
    'compartido', (select count(*) from public.conta_drive_remitente r where r.account_id = p_cuenta and r.patron = v_patron) > 1,
    'carpeta', exists (select 1 from public.conta_drive_carpeta k where k.company_id = p_company and k.activa));
end $$;
revoke all on function public.conta_drive_remitente_guardar(uuid, uuid, text, date, boolean, text, text) from public, anon;
grant execute on function public.conta_drive_remitente_guardar(uuid, uuid, text, date, boolean, text, text) to authenticated, service_role;

create or replace function public.conta_drive_remitente_quitar(p_cuenta uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  delete from public.conta_drive_remitente where id = p_id and account_id = p_cuenta;
end $$;
revoke all on function public.conta_drive_remitente_quitar(uuid, uuid) from public, anon;
grant execute on function public.conta_drive_remitente_quitar(uuid, uuid) to authenticated, service_role;

-- Para la pasada (solo la clave de servicio) -------------------------------------------------------------------------------
-- Las reglas activas con la carpeta de gastos activa de su empresa (la más reciente si hay varias).
create or replace function public._conta_drive_remitentes_activos(p_cuenta uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'company_id', r.company_id, 'patron', r.patron, 'desde', r.desde,
      'nif', (select c.tax_id from public.company c where c.id = r.company_id), 'nombres', (select jsonb_build_array(c.legal_name, c.trade_name) from public.company c where c.id = r.company_id),
      'folder_id', (select k.folder_id from public.conta_drive_carpeta k where k.company_id = r.company_id and k.account_id = r.account_id and k.activa
                     order by k.cambiada_at desc limit 1))), '[]'::jsonb)
    from public.conta_drive_remitente r where r.account_id = p_cuenta and r.activa
$$;

create or replace function public._conta_drive_proveedor_buzones(p_cuenta uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b.id), '[]'::jsonb) from public.conta_crm_canal_buzon b
   where b.account_id = p_cuenta and b.compartido is true and b.estado = 'conectada'
$$;

-- De estos correos, los que ya están hechos (o apartados tras 3 intentos).
create or replace function public._conta_drive_proveedor_vistos(p_buzon uuid, p_ids text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(gmail_id), '{}') from public.conta_drive_proveedor_correo
   where buzon_id = p_buzon and gmail_id = any (p_ids) and (resultado <> 'error' or intentos >= 3)
$$;

create or replace function public._conta_drive_proveedor_hecho(p_cuenta uuid, p_buzon uuid, p_gmail text, p_resultado text,
                                                               p_guardados integer default 0, p_repetidos integer default 0,
                                                               p_asunto text default null, p_de text default null, p_candidatas uuid[] default null) returns void
language sql security definer set search_path = public as $$
  insert into public.conta_drive_proveedor_correo (buzon_id, gmail_id, account_id, resultado, guardados, repetidos, asunto, de, candidatas)
  select b.id, p_gmail, b.account_id, p_resultado, coalesce(p_guardados, 0), coalesce(p_repetidos, 0), left(p_asunto, 300), left(p_de, 200), p_candidatas
    from public.conta_crm_canal_buzon b where b.id = p_buzon and b.account_id = p_cuenta
  on conflict (buzon_id, gmail_id) do update set resultado = excluded.resultado, guardados = excluded.guardados,
    repetidos = excluded.repetidos, intentos = conta_drive_proveedor_correo.intentos + 1, visto_at = now(),
    asunto = coalesce(excluded.asunto, conta_drive_proveedor_correo.asunto), de = coalesce(excluded.de, conta_drive_proveedor_correo.de),
    candidatas = coalesce(excluded.candidatas, conta_drive_proveedor_correo.candidatas)
$$;

-- De estos correos, la empresa que una persona eligió.
create or replace function public._conta_drive_proveedor_forzadas(p_buzon uuid, p_ids text[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(gmail_id, empresa_forzada), '{}'::jsonb) from public.conta_drive_proveedor_correo
   where buzon_id = p_buzon and gmail_id = any (p_ids) and empresa_forzada is not null
$$;
revoke all on function public._conta_drive_remitentes_activos(uuid), public._conta_drive_proveedor_buzones(uuid),
  public._conta_drive_proveedor_vistos(uuid, text[]), public._conta_drive_proveedor_hecho(uuid, uuid, text, text, integer, integer, text, text, uuid[]),
  public._conta_drive_proveedor_forzadas(uuid, text[])
  from public, anon, authenticated;
grant execute on function public._conta_drive_remitentes_activos(uuid), public._conta_drive_proveedor_buzones(uuid),
  public._conta_drive_proveedor_vistos(uuid, text[]), public._conta_drive_proveedor_hecho(uuid, uuid, text, text, integer, integer, text, text, uuid[]),
  public._conta_drive_proveedor_forzadas(uuid, text[])
  to service_role;
