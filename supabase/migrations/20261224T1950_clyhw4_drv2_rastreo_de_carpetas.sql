-- supabase/migrations/20261224T1950_clyhw4_drv2_rastreo_de_carpetas.sql
--
-- DRV2 (Julio, 24/12) · Casi todos los clientes venidos de ERP10 no tienen su carpeta suelta en CLIENTES. conta-drive-gastos mira una vez todas las
-- carpetas que alcanza el permiso de Drive del despacho y deja aquí las que pueden ser de cada uno, con el porqué. Es solo para decidir: no enciende
-- ninguna lectura ni cambia conta_drive_carpeta. En Drive solo se lee la lista de nombres.
-- Solo AÑADE: dos tablas y dos funciones, para la clave de servicio, y una petición por despacho con Drive conectado. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1950_clyhw4_drv2_rastreo_de_carpetas.down.sql

create table if not exists public.conta_drive_rastreo (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  pedido_at timestamptz not null default now(),
  tomado_at timestamptz,
  hecho_at timestamptz,
  intentos integer not null default 0,
  resumen jsonb,
  fallo text
);
comment on table public.conta_drive_rastreo is
  'DRV2 · Una petición de mirar todo el Drive del despacho en busca de las carpetas de los clientes sin carpeta. La hace el reloj de conta-drive-gastos, con 3 intentos como mucho.';
create index if not exists conta_drive_rastreo_por_hacer on public.conta_drive_rastreo (pedido_at) where hecho_at is null;
alter table public.conta_drive_rastreo enable row level security;
revoke all on table public.conta_drive_rastreo from public, anon, authenticated;
grant all on table public.conta_drive_rastreo to service_role;

create table if not exists public.conta_drive_candidata (
  rastreo_id uuid not null references public.conta_drive_rastreo(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  folder_id text not null,
  nombre text not null,
  ruta text not null,
  por text not null check (por in ('nif', 'nombre', 'comercial', 'contiene', 'codigo', 'parte')),
  en_clientes boolean not null,
  unidad text,
  de_varios boolean not null,
  ficheros integer,
  primary key (rastreo_id, company_id, folder_id)
);
comment on table public.conta_drive_candidata is
  'DRV2 · Una carpeta de Drive que puede ser de una empresa, y por qué. No se lee: la decide una persona. ficheros: los PDF y fotos que se leerían.';
create index if not exists conta_drive_candidata_empresa on public.conta_drive_candidata (company_id);
alter table public.conta_drive_candidata enable row level security;
revoke all on table public.conta_drive_candidata from public, anon, authenticated;
grant all on table public.conta_drive_candidata to service_role;

-- La petición que toca, con lo que hace falta para buscar; null si no hay ninguna. Queda tomada diez minutos.
create or replace function public._conta_drive_rastreo_tomar() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v public.conta_drive_rastreo; v_madre text;
begin
  select r.* into v from public.conta_drive_rastreo r
   where r.hecho_at is null and r.intentos < 3 and (r.tomado_at is null or r.tomado_at < now() - interval '10 minutes')
   order by r.pedido_at limit 1 for update skip locked;
  if v.id is null then return null; end if;
  update public.conta_drive_rastreo set tomado_at = now(), intentos = intentos + 1 where id = v.id;
  select x.carpeta_madre_id into v_madre from public.conta_drive_conexion x where x.account_id = v.account_id and x.estado = 'conectada';
  if v_madre is null then
    update public.conta_drive_rastreo set fallo = 'El despacho no tiene Drive conectado o le falta la carpeta CLIENTES.' where id = v.id;
    return null;
  end if;
  return (
    with suyas as (
      select a.company_id, c.legal_name, c.trade_name, coalesce(p.tax_id, public.party_nif(c.tax_id)) nif, p.name,
             (select e.codigo_erp10 from public.conta_erp10_salida_empresa e where e.company_id = a.company_id and e.account_id = a.account_id) codigo
        from public.conta_cliente_a_punto a
        join public.company c on c.id = a.company_id and c.is_active
        left join lateral (select q.name, q.tax_id from public.conta_despacho_empresa d join public.party q on q.id = d.party_id and q.account_id = d.account_id
                            where d.account_id = a.account_id and d.company_id = a.company_id limit 1) p on true
       where a.account_id = v.account_id and a.drive in ('sin_carpeta', 'dudosa'))
    select jsonb_build_object('id', v.id, 'account_id', v.account_id, 'madre', v_madre, 'desde', public._conta_a_punto_desde(),
      'clientes', coalesce((select jsonb_agg(jsonb_build_object('company_id', s.company_id, 'comercial', s.trade_name, 'nif', s.nif, 'codigo', s.codigo,
                    'nombres', to_jsonb(array_remove(array[s.legal_name, nullif(s.name, s.legal_name)], null)))) from suyas s), '[]'::jsonb),
      -- Las que ya son de alguien. La de otra ficha con el mismo NIF que una de estas no cuenta: es la suya.
      'ocupadas', coalesce((select jsonb_agg(o.f) from (
                    select k.folder_id f from public.conta_drive_carpeta k where k.account_id = v.account_id
                    union
                    select k.folder_id from public.conta_drive_cliente k join public.party q on q.id = k.party_id and q.account_id = k.account_id
                     where k.account_id = v.account_id and k.activa and not exists (select 1 from suyas s where s.nif is not null and s.nif = q.tax_id)) o where o.f is not null), '[]'::jsonb)));
end $$;
revoke all on function public._conta_drive_rastreo_tomar() from public, anon, authenticated;
grant execute on function public._conta_drive_rastreo_tomar() to service_role;

create or replace function public._conta_drive_rastreo_acabar(p_id uuid, p_resumen jsonb, p_candidatas jsonb, p_fallo text default null) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_n integer := 0;
begin
  if p_fallo is not null then
    update public.conta_drive_rastreo set fallo = left(p_fallo, 500) where id = p_id;
    return 0;
  end if;
  delete from public.conta_drive_candidata where rastreo_id = p_id;
  insert into public.conta_drive_candidata (rastreo_id, account_id, company_id, folder_id, nombre, ruta, por, en_clientes, unidad, de_varios, ficheros)
  select r.id, r.account_id, c.id, x.folder_id, left(x.nombre, 300), left(x.ruta, 1000), x.por, x.en_clientes, x.unidad, x.de_varios, x.ficheros
    from public.conta_drive_rastreo r
   cross join jsonb_to_recordset(coalesce(p_candidatas, '[]'::jsonb)) x(company_id uuid, folder_id text, nombre text, ruta text, por text, en_clientes boolean, unidad text, de_varios boolean, ficheros integer)
    join public.company c on c.id = x.company_id and c.account_id = r.account_id
   where r.id = p_id;
  get diagnostics v_n = row_count;
  update public.conta_drive_rastreo set hecho_at = now(), resumen = p_resumen, fallo = null where id = p_id;
  return v_n;
end $$;
revoke all on function public._conta_drive_rastreo_acabar(uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public._conta_drive_rastreo_acabar(uuid, jsonb, jsonb, text) to service_role;

insert into public.conta_drive_rastreo (account_id)
select x.account_id from public.conta_drive_conexion x
 where x.estado = 'conectada' and x.carpeta_madre_id is not null
   and exists (select 1 from public.conta_cliente_a_punto a where a.account_id = x.account_id and a.drive in ('sin_carpeta', 'dudosa'))
   and not exists (select 1 from public.conta_drive_rastreo r where r.account_id = x.account_id);
