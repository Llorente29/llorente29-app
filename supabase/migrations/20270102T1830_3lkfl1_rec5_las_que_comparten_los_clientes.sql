-- supabase/migrations/20270102T1830_3lkfl1_rec5_las_que_comparten_los_clientes.sql
--
-- REC5 · LAS CARPETAS QUE COMPARTEN LOS CLIENTES (Julio, 02/01/2027: «puede que algunos clientes tengan un acceso para subir facturas», y «la documentación llega a su sitio»). REC4
-- busca por el nombre o el NIF, y muchas de estas se llaman «2026», «GESTOR» o «Septiembre»: son del cliente, en su propio Drive, y solo se sabe de quién por el correo de su dueño.
-- SOLO MIRA Drive, como REC4. Apunta cada carpeta compartida con el despacho cuyo dueño es de fuera, de qué cliente es (con la misma regla que los correos, CTL1), si Sumied la lee y
-- si tiene papeles de los últimos meses. No lee ninguna factura ni enciende ninguna lectura.
-- AÑADE dos tablas y cinco funciones. No cambia ninguna de antes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1830_3lkfl1_rec5_las_que_comparten_los_clientes.down.sql
set local lock_timeout = '5s';

create table if not exists public.conta_drive_compartida_busca (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  pedida_en timestamptz not null default now(),
  tomada_en timestamptz,
  intentos integer not null default 0,
  buscada_en timestamptz,
  acabada_en timestamptz,
  completa boolean,
  fallo text
);
comment on table public.conta_drive_compartida_busca is 'REC5 · La búsqueda de las carpetas que los clientes comparten con el despacho. Solo lee Drive.';
alter table public.conta_drive_compartida_busca enable row level security;
revoke all on public.conta_drive_compartida_busca from public, anon, authenticated;
grant all on public.conta_drive_compartida_busca to service_role;

create table if not exists public.conta_drive_compartida (
  account_id uuid not null references public.accounts(id) on delete cascade,
  folder_id text not null,
  nombre text not null,
  dueno text not null,
  party_id uuid references public.party(id) on delete set null,
  motivo text,
  dentro text[] not null default '{}',
  mirada_en timestamptz,
  ficheros integer,
  hay_mas boolean,
  ultimo_en timestamptz,
  ultimo_persona_en timestamptz,
  manos jsonb,
  se_puede_guardar boolean,
  fallo text,
  primary key (account_id, folder_id)
);
comment on table public.conta_drive_compartida is 'REC5 · Carpetas de Drive cuyo dueño es de fuera del despacho y se las ha compartido. party_id: el cliente de ese correo; sin él, motivo dice por qué. Ninguna se lee por estar aquí.';
create index if not exists conta_drive_compartida_party on public.conta_drive_compartida (party_id);
alter table public.conta_drive_compartida enable row level security;
revoke all on public.conta_drive_compartida from public, anon, authenticated;
grant all on public.conta_drive_compartida to service_role;

-- Qué toca: buscarlas, o mirar por dentro las halladas. Nulo, nada.
create or replace function public._conta_drive_compartidas_tomar(p_limite integer default 500) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v public.conta_drive_compartida_busca;
begin
  select m.* into v from public.conta_drive_compartida_busca m join public.conta_drive_conexion x on x.account_id = m.account_id and x.estado = 'conectada' and x.activa
   where m.acabada_en is null and m.intentos < 8 and (m.tomada_en is null or m.tomada_en < now() - interval '4 minutes') order by m.pedida_en limit 1 for update of m skip locked;
  if v.account_id is null then return null; end if;
  update public.conta_drive_compartida_busca set tomada_en = now(), intentos = intentos + 1 where account_id = v.account_id;
  return jsonb_build_object('account_id', v.account_id, 'paso', case when v.buscada_en is null then 'buscar' else 'mirar' end, 'filas', coalesce((
    select jsonb_agg(jsonb_build_object('party_id', f.party_id, 'folder_id', f.folder_id, 'dentro', to_jsonb(f.dentro))) from (
      select * from public.conta_drive_compartida w where w.account_id = v.account_id and w.mirada_en is null order by w.party_id is null, w.folder_id limit greatest(1, least(coalesce(p_limite, 500), 2000))) f), '[]'::jsonb));
end $$;

create or replace function public._conta_drive_compartidas_guardar(p_cuenta uuid, p_completa boolean, p_filas jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_n integer;
begin
  delete from public.conta_drive_compartida where account_id = p_cuenta;
  with f as materialized (
    select x.folder_id, left(x.nombre, 300) as nombre, lower(x.dueno) as dueno, coalesce(x.dentro, '{}') as dentro from jsonb_to_recordset(coalesce(p_filas, '[]'::jsonb)) x(folder_id text, nombre text, dueno text, dentro text[])
     where x.folder_id is not null and x.dueno is not null
  ), d as materialized (
    select q.dueno, public._conta_drive_control_cliente(p_cuenta, q.dueno, null, null) as de from (select distinct dueno from f) q
     where not public._conta_crm_correo_del_despacho(p_cuenta, q.dueno) and q.dueno not in (select lower(c.correo) from public.conta_drive_conexion c where c.account_id = p_cuenta and c.correo is not null)
  )
  insert into public.conta_drive_compartida (account_id, folder_id, nombre, dueno, party_id, motivo, dentro)
  select p_cuenta, f.folder_id, f.nombre, f.dueno, (d.de ->> 'party')::uuid, d.de ->> 'motivo', f.dentro from f join d on d.dueno = f.dueno where d.de ->> 'motivo' is distinct from 'despacho'
  on conflict (account_id, folder_id) do nothing;
  get diagnostics v_n = row_count;
  update public.conta_drive_compartida_busca set buscada_en = now(), tomada_en = null, intentos = 0, completa = p_completa, fallo = null, acabada_en = case when v_n = 0 then now() end where account_id = p_cuenta;
  return v_n;
end $$;

create or replace function public._conta_drive_compartidas_fallo(p_cuenta uuid, p_fallo text) returns void
language sql volatile security definer set search_path = public as $$
  update public.conta_drive_compartida_busca set fallo = left(p_fallo, 500) where account_id = p_cuenta
$$;

create or replace function public._conta_drive_compartidas_vistas(p_cuenta uuid, p_filas jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_quedan integer;
begin
  update public.conta_drive_compartida w set mirada_en = now(), ficheros = x.ficheros, hay_mas = x.hay_mas, ultimo_en = x.ultimo_en, ultimo_persona_en = x.ultimo_persona_en, manos = x.manos,
         se_puede_guardar = x.se_puede_guardar, fallo = left(x.fallo, 300)
    from jsonb_to_recordset(coalesce(p_filas, '[]'::jsonb)) x(folder_id text, ficheros integer, hay_mas boolean, ultimo_en timestamptz, ultimo_persona_en timestamptz, manos jsonb, se_puede_guardar boolean, fallo text)
   where w.account_id = p_cuenta and w.folder_id = x.folder_id;
  select count(*) into v_quedan from public.conta_drive_compartida w where w.account_id = p_cuenta and w.mirada_en is null;
  update public.conta_drive_compartida_busca set tomada_en = null, intentos = case when jsonb_array_length(coalesce(p_filas, '[]'::jsonb)) > 0 then 0 else intentos end,
         acabada_en = case when v_quedan = 0 then now() end where account_id = p_cuenta;
  return v_quedan;
end $$;

-- Los números, sin ningún nombre.
create or replace function public._conta_drive_compartidas_numeros(p_cuenta uuid) returns table (orden integer, clave text, valor bigint)
language sql stable security definer set search_path = public as $$
  with w as materialized (
    select c.*, coalesce(s.estado = 'activo', false) as activo, coalesce(c.ultimo_en >= now() - interval '3 months', false) as viva,
           exists (select 1 from public.conta_drive_carpeta k where k.account_id = p_cuenta and k.activa and (k.folder_id = c.folder_id or k.folder_id = any (c.dentro))) as leida
      from public.conta_drive_compartida c left join public.conta_crm_cliente_estado s on s.account_id = p_cuenta and s.party_id = c.party_id where c.account_id = p_cuenta
  )
  select * from (
    select 1, 'carpetas que comparte alguien de fuera', count(*) from w
    union all select 2, 'de un cliente activo', count(*) from w where activo
    union all select 3, 'de otro cliente, no activo', count(*) from w where party_id is not null and not activo
    union all select 4, 'de un correo que no se sabe de quién es', count(*) from w where party_id is null
    union all select 5, 'clientes activos que comparten alguna', count(distinct party_id) from w where activo
    union all select 6, 'clientes activos que comparten alguna con papeles de los últimos 3 meses', count(distinct party_id) from w where activo and viva
    union all select 7, 'de esas de activos con papeles recientes, las que Sumied lee', count(*) from w where activo and viva and leida
    union all select 8, 'de esas de activos con papeles recientes, las que Sumied no lee', count(*) from w where activo and viva and not leida
    union all select 9, 'clientes activos con alguna reciente que Sumied no lee', count(distinct party_id) from w where activo and viva and not leida
    union all select 10, 'papeles en las de activos recientes que Sumied no lee, hasta donde se cuenta', coalesce(sum(ficheros), 0)::bigint from w where activo and viva and not leida
    union all select 11, 'sin saber de quién, con papeles de los últimos 3 meses', count(*) from w where party_id is null and viva
    union all select 12, 'sin saber de quién y recientes, dueños distintos', count(distinct dueno) from w where party_id is null and viva
    union all select 13, 'de activos y recientes donde Sumied podría guardar', count(*) from w where activo and viva and se_puede_guardar
    union all select 14, 'por mirar por dentro', count(*) from w where mirada_en is null
    union all select 15, 'que no se han podido mirar', count(*) from w where fallo is not null
    union all select 16, 'acabado (1, sí)', coalesce((select (b.acabada_en is not null)::int::bigint from public.conta_drive_compartida_busca b where b.account_id = p_cuenta), 0)
    union all select 17, 'recorrido completo (1, sí)', coalesce((select b.completa::int::bigint from public.conta_drive_compartida_busca b where b.account_id = p_cuenta), 0)
    union all select 18, 'fallos', coalesce((select (b.fallo is not null)::int::bigint from public.conta_drive_compartida_busca b where b.account_id = p_cuenta), 0)
  ) t(orden, clave, valor) order by 1
$$;

revoke all on function public._conta_drive_compartidas_tomar(integer), public._conta_drive_compartidas_guardar(uuid, boolean, jsonb), public._conta_drive_compartidas_fallo(uuid, text), public._conta_drive_compartidas_vistas(uuid, jsonb), public._conta_drive_compartidas_numeros(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_compartidas_tomar(integer), public._conta_drive_compartidas_guardar(uuid, boolean, jsonb), public._conta_drive_compartidas_fallo(uuid, text), public._conta_drive_compartidas_vistas(uuid, jsonb), public._conta_drive_compartidas_numeros(uuid) to service_role;

insert into public.conta_drive_compartida_busca (account_id) select x.account_id from public.conta_drive_conexion x where x.estado = 'conectada' and x.activa on conflict (account_id) do nothing;
