-- supabase/migrations/20261212T1905_crm08_equipo.sql
--
-- CRM08 · El equipo con cara (proyecto «CRM y Renta», plan para cerrar la distancia con los líderes, paso 1; Julio,
-- 12/12/2026). Hasta hoy la copia de Bitrix24 traía de cada usuario solo nombre, correo y si está activo: ni foto, ni
-- cargo, ni departamento. Ningún CRM serio enseña un responsable sin cara. SOLO SE LEE Bitrix24: la función
-- conta-crm-bitrix-copia lee user.get (que ya leía) y department.get, y baja las fotos al bucket privado conta-crm.
-- Nada se escribe en Bitrix24 y nadie de Bitrix24 recibe un aviso.
--
--   conta_crm_bitrix_usuario += cargo, departamentos, telefono, movil, tipo (employee, extranet, bot, imconnector…),
--     ultima_conexion, foto (dirección en Bitrix24), foto_ruta (en el bucket), foto_leida (de qué dirección salió
--     foto_ruta) y foto_fallo_at (último intento fallido: no se reintenta hasta el día siguiente).
--   conta_crm_bitrix_departamento: los departamentos de Bitrix24 (nombre, padre, jefe, orden).
--   conta_crm_bitrix_equipo(cuenta, usuarios, departamentos) (servidor): guarda lo de arriba. No toca nombre, correo,
--     activo ni el emparejamiento (eso sigue en conta_crm_bitrix_usuarios).
--   conta_crm_bitrix_fotos_pendientes(cuenta, max) / conta_crm_bitrix_foto_guardada(cuenta, id, foto, ruta)
--     (servidor): qué fotos hay que bajar (dirección nueva o cambiada) y apuntar lo bajado.
--   conta_crm_equipo(cuenta) (quien es de la cuenta): el equipo para pintar caras en todo el CRM. Las personas de
--     Sumied (con su ficha de Bitrix24 si casan por correo) y las de Bitrix24 sin usuario en Sumied, que se ven igual
--     pero sin acceso. También las cuentas de Bitrix24 que no son personas (bots, conectores) y las desactivadas: la
--     pantalla las agrupa aparte, no las esconde (regla 7).
--   Política nueva en storage.objects: quien es de la cuenta lee las fotos de <cuenta>/equipo/.
--
-- Solo añade: columnas que admiten nulos en una tabla pequeña (25 filas en producción), una tabla, funciones y una
-- política nueva. No cambia ni destruye nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261212T1905_crm08_equipo.down.sql

-- ── 1 · Lo que faltaba de cada usuario ───────────────────────────────────────────────────────────────────────────
alter table public.conta_crm_bitrix_usuario
  add column if not exists cargo text,
  add column if not exists departamentos text[],
  add column if not exists telefono text,
  add column if not exists movil text,
  add column if not exists tipo text,
  add column if not exists ultima_conexion timestamptz,
  add column if not exists foto text,
  add column if not exists foto_ruta text,
  add column if not exists foto_leida text,
  add column if not exists foto_fallo_at timestamptz;
comment on column public.conta_crm_bitrix_usuario.tipo is
  'CRM08 · USER_TYPE de Bitrix24: employee (persona del equipo), extranet, email, bot, imconnector (conector de un canal)…';
comment on column public.conta_crm_bitrix_usuario.foto is 'CRM08 · La dirección de la foto en Bitrix24 (solo del portal o de la nube de Bitrix24).';
comment on column public.conta_crm_bitrix_usuario.foto_ruta is 'CRM08 · La foto bajada, en el bucket privado conta-crm: <cuenta>/equipo/<id>-<huella>.<ext>.';
comment on column public.conta_crm_bitrix_usuario.foto_leida is 'CRM08 · De qué dirección salió foto_ruta. Si foto cambia, hay que volver a bajarla.';

-- ── 2 · Los departamentos ────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_bitrix_departamento (
  account_id uuid not null references public.accounts(id) on delete cascade,
  bitrix_id text not null,
  nombre text not null,
  padre text,
  jefe text,
  orden int not null default 0,
  leido_at timestamptz not null default now(),
  primary key (account_id, bitrix_id)
);
comment on table public.conta_crm_bitrix_departamento is 'CRM08 · Los departamentos de Bitrix24 (department.get). Solo lectura en Sumied.';
alter table public.conta_crm_bitrix_departamento enable row level security;
drop policy if exists conta_crm_bitrix_departamento_ver on public.conta_crm_bitrix_departamento;
create policy conta_crm_bitrix_departamento_ver on public.conta_crm_bitrix_departamento for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke insert, update, delete on public.conta_crm_bitrix_departamento from anon, authenticated;
grant select on public.conta_crm_bitrix_departamento to authenticated;
grant all on public.conta_crm_bitrix_departamento to service_role;

-- ── 3 · Guardar lo leído (servidor) ──────────────────────────────────────────────────────────────────────────────
-- p_usuarios: [{id, cargo, departamentos[], telefono, movil, tipo, foto, ultima}] (copia.ts · personaDeBitrix).
-- p_departamentos: [{id, nombre, padre, jefe, orden}] o null si la clave no deja leerlos (entonces no se tocan).
create or replace function public.conta_crm_bitrix_equipo(p_cuenta uuid, p_usuarios jsonb, p_departamentos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_u int := 0; v_d int := 0; v_quitados int := 0;
begin
  if jsonb_typeof(p_usuarios) <> 'array' then raise exception 'p_usuarios: una lista.' using errcode = '22023'; end if;
  update public.conta_crm_bitrix_usuario b
     set cargo = nullif(btrim(x ->> 'cargo'), ''),
         departamentos = coalesce((select array_agg(d) from jsonb_array_elements_text(coalesce(x -> 'departamentos', '[]')) d), '{}'),
         telefono = nullif(btrim(x ->> 'telefono'), ''),
         movil = nullif(btrim(x ->> 'movil'), ''),
         tipo = nullif(btrim(x ->> 'tipo'), ''),
         ultima_conexion = case when (x ->> 'ultima') ~ '^\d{4}-\d{2}-\d{2}' then (x ->> 'ultima')::timestamptz end,
         foto = nullif(btrim(x ->> 'foto'), ''),
         -- Una dirección nueva de foto se puede intentar ya, aunque la anterior fallara.
         foto_fallo_at = case when b.foto is distinct from nullif(btrim(x ->> 'foto'), '') then null else b.foto_fallo_at end
    from jsonb_array_elements(p_usuarios) x
   where b.account_id = p_cuenta and b.bitrix_id = x ->> 'id';
  get diagnostics v_u = row_count;

  if p_departamentos is not null and jsonb_typeof(p_departamentos) = 'array' then
    insert into public.conta_crm_bitrix_departamento (account_id, bitrix_id, nombre, padre, jefe, orden, leido_at)
    select p_cuenta, x ->> 'id', coalesce(nullif(btrim(x ->> 'nombre'), ''), 'Departamento ' || (x ->> 'id')),
           nullif(x ->> 'padre', ''), nullif(x ->> 'jefe', ''), coalesce((x ->> 'orden')::int, 0), now()
      from jsonb_array_elements(p_departamentos) x where nullif(x ->> 'id', '') is not null
    on conflict (account_id, bitrix_id) do update
       set nombre = excluded.nombre, padre = excluded.padre, jefe = excluded.jefe, orden = excluded.orden, leido_at = now();
    get diagnostics v_d = row_count;
    -- Un departamento que ya no está en Bitrix24 sobra (solo si la lista vino entera: no vacía).
    if jsonb_array_length(p_departamentos) > 0 then
      delete from public.conta_crm_bitrix_departamento d
       where d.account_id = p_cuenta
         and not exists (select 1 from jsonb_array_elements(p_departamentos) x where x ->> 'id' = d.bitrix_id);
      get diagnostics v_quitados = row_count;
    end if;
  end if;
  return jsonb_build_object('usuarios', v_u, 'departamentos', v_d, 'departamentos_quitados', v_quitados,
    'fotos_pendientes', (select count(*) from public.conta_crm_bitrix_usuario b
                          where b.account_id = p_cuenta and b.foto is not null and b.foto is distinct from b.foto_leida));
end $$;

create or replace function public.conta_crm_bitrix_fotos_pendientes(p_cuenta uuid, p_max int default 6)
returns table (bitrix_id text, foto text) language sql stable security definer set search_path = public as $$
  select b.bitrix_id, b.foto from public.conta_crm_bitrix_usuario b
   where b.account_id = p_cuenta and b.foto is not null and b.foto is distinct from b.foto_leida
     and (b.foto_fallo_at is null or b.foto_fallo_at < now() - interval '1 day')
   order by (b.tipo = 'employee') desc nulls last, b.activo desc nulls last, b.bitrix_id
   limit greatest(1, least(coalesce(p_max, 6), 50))
$$;

-- p_ruta null = no se pudo bajar: se apunta el fallo y no se reintenta hasta el día siguiente (o si cambia la foto).
create or replace function public.conta_crm_bitrix_foto_guardada(p_cuenta uuid, p_bitrix_id text, p_foto text, p_ruta text)
returns void language sql security definer set search_path = public as $$
  update public.conta_crm_bitrix_usuario b
     set foto_ruta = coalesce(p_ruta, b.foto_ruta),
         foto_leida = case when p_ruta is not null then p_foto else b.foto_leida end,
         foto_fallo_at = case when p_ruta is null then now() else null end
   where b.account_id = p_cuenta and b.bitrix_id = p_bitrix_id and b.foto is not distinct from p_foto
$$;

revoke all on function public.conta_crm_bitrix_equipo(uuid, jsonb, jsonb), public.conta_crm_bitrix_fotos_pendientes(uuid, int),
  public.conta_crm_bitrix_foto_guardada(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_equipo(uuid, jsonb, jsonb), public.conta_crm_bitrix_fotos_pendientes(uuid, int),
  public.conta_crm_bitrix_foto_guardada(uuid, text, text, text) to service_role;

-- ── 4 · El equipo, para pintar caras (quien es de la cuenta) ─────────────────────────────────────────────────────
-- Una fila por persona. clave: 'u:<user_id>' si tiene usuario en Sumied, si no 'b:<id de Bitrix24>'.
--   grupo: 'equipo' (personas de Sumied, y de Bitrix24 de tipo employee/extranet o sin tipo, activas),
--          'desactivado' (desactivadas en Bitrix24) y 'sistema' (bots, conectores de canal, correo).
create or replace function public.conta_crm_equipo(p_cuenta uuid)
returns table (clave text, user_id uuid, bitrix_id text, nombre text, correo text, cargo text, departamento_id text,
               departamento text, telefono text, movil text, foto_ruta text, con_acceso boolean, es_jefe boolean,
               grupo text, ultima_conexion timestamptz)
language sql stable security definer set search_path = public as $$
  with yo as (select (auth.uid() is null or p_cuenta = any (public.current_user_account_ids()::uuid[])) as puede),
  sumied as (
    select p.user_id, coalesce(nullif(btrim(p.display_name), ''), u.email::text) as nombre, lower(u.email::text) as correo
      from public.user_profiles p join auth.users u on u.id = p.user_id
     where p.account_id = p_cuenta and p.active is true and p.suspended_at is null
  ),
  bx as (
    select b.*, (select d.bitrix_id from public.conta_crm_bitrix_departamento d
                  where d.account_id = b.account_id and d.bitrix_id = any (b.departamentos)
                  order by array_position(b.departamentos, d.bitrix_id) limit 1) as dep
      from public.conta_crm_bitrix_usuario b where b.account_id = p_cuenta
  )
  select case when s.user_id is not null then 'u:' || s.user_id else 'b:' || b.bitrix_id end,
         coalesce(s.user_id, b.user_id), b.bitrix_id,
         coalesce(nullif(btrim(b.nombre), ''), s.nombre, b.correo), coalesce(s.correo, b.correo),
         b.cargo, b.dep, d.nombre, b.telefono, b.movil, b.foto_ruta,
         s.user_id is not null,
         exists (select 1 from public.conta_crm_bitrix_departamento j where j.account_id = p_cuenta and j.jefe = b.bitrix_id),
         case when s.user_id is not null then 'equipo'
              when b.tipo is not null and b.tipo not in ('employee', 'extranet') then 'sistema'
              when b.activo is false then 'desactivado'
              else 'equipo' end,
         b.ultima_conexion
    from sumied s
    full join bx b on b.user_id = s.user_id
    left join public.conta_crm_bitrix_departamento d on d.account_id = p_cuenta and d.bitrix_id = b.dep
   where (select puede from yo)
   order by 14, 4
$$;
revoke all on function public.conta_crm_equipo(uuid) from public, anon;
grant execute on function public.conta_crm_equipo(uuid) to authenticated, service_role;

-- ── 5 · Las fotos, para quien es de la cuenta (si existe storage: la base local no lo tiene) ─────────────────────
-- Sin «execute» (el analizador ve la política) y con el nombre de la función sin esquema: es la condición de la
-- política, no se ejecuta al aplicar (search_path = public la resuelve al crearla).
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'conta_crm_equipo_leer') then return; end if;
  create policy conta_crm_equipo_leer on storage.objects for select to authenticated
    using (bucket_id = 'conta-crm' and (storage.foldername(name))[2] = 'equipo'
           and (storage.foldername(name))[1] = any (select a::text from unnest(current_user_account_ids()) a));
end $$;
