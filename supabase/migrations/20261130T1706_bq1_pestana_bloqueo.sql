-- supabase/migrations/20261130T1706_bq1_pestana_bloqueo.sql
--
-- BQ1 · Usuarios de Bitrix24 que NO pueden ver nada de Sumied en la pestaña (Julio, 30/11). Solo AÑADE: dos tablas
-- nuevas y una función nueva, solo del servidor. No cambia ninguna función ni ningún permiso de lo que existe.
--
--   1. conta_bitrix_pestana_bloqueado (portal, usuario_id de Bitrix24, motivo, quién, cuándo): la lista. Sin
--      nombres ni correos: solo el portal y el número de usuario de Bitrix24.
--   2. conta_bitrix_pestana_bloqueo_intento: cada vez que un usuario bloqueado abre la pestaña o intenta algo desde
--      ella (portal, número, ficha, qué paso, cuándo) y qué pasó con el correo de aviso. Tampoco nombres ni correos.
--   3. conta_bitrix_pestana_bloqueo_ajuste (clave, valor): a quién avisar por correo (clave «aviso_para»). La dirección
--      la pone la migración 1708; si no hay, no se avisa (el intento queda apuntado igual).
--   4. conta_bitrix_pestana_bloqueo(portal, usuario, paso, ficha) → jsonb: ¿está bloqueado? Si lo está, apunta el
--      intento y dice si toca avisar (como mucho un correo por usuario y portal cada 15 minutos: el intento que avisa
--      lo reserva, así dos intentos a la vez no mandan dos) y a quién. La llama conta-bitrix-pestana nada más saber
--      quién mira (user.current) y ANTES de leer nada de la cuenta.
--   5. conta_bitrix_pestana_bloqueo_avisado(intento, resultado): apunta qué pasó con el correo de ese intento.
-- Ni anon ni authenticated tocan las tablas ni las funciones: solo service_role.
-- Las filas de la lista las pone 1707; la dirección del aviso, 1708.
-- Vuelta atrás: supabase/vuelta-atras/20261130T1706_bq1_pestana_bloqueo.down.sql

create table if not exists public.conta_bitrix_pestana_bloqueado (
  portal      text not null check (portal = lower(portal) and portal ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  usuario_id  text not null check (usuario_id ~ '^[0-9]{1,18}$'),
  motivo      text not null,
  quien       text not null,
  at          timestamptz not null default now(),
  primary key (portal, usuario_id)
);
comment on table public.conta_bitrix_pestana_bloqueado is
  'BQ1 · Usuarios de Bitrix24 (portal y número de usuario, nunca su nombre ni su correo) que no ven nada de Sumied en la pestaña: la función contesta «No disponible» antes de leer nada de la cuenta.';
alter table public.conta_bitrix_pestana_bloqueado enable row level security;
revoke all on table public.conta_bitrix_pestana_bloqueado from public, anon, authenticated;
grant all on table public.conta_bitrix_pestana_bloqueado to service_role;

create table if not exists public.conta_bitrix_pestana_bloqueo_intento (
  id          bigint generated always as identity primary key,
  portal      text not null,
  usuario_id  text not null check (usuario_id ~ '^[0-9]{1,18}$'),
  ficha       text check (ficha ~ '^(empresa|contacto) [0-9]{1,18}$'),
  paso        text not null check (paso ~ '^[a-z_]{1,40}$'),
  at          timestamptz not null default now(),
  aviso       text not null default 'no_toca' check (aviso in ('no_toca', 'sin_destino', 'reservado', 'enviado', 'no_enviado')),
  aviso_porque text
);
create index if not exists conta_bitrix_pestana_bloqueo_intento_quien on public.conta_bitrix_pestana_bloqueo_intento (portal, usuario_id, at desc);
comment on table public.conta_bitrix_pestana_bloqueo_intento is
  'BQ1 · Cada vez que un usuario bloqueado de Bitrix24 abre la pestaña de Sumied o intenta algo desde ella: portal, número de usuario, ficha, qué paso, cuándo y qué pasó con el correo de aviso. Sin nombres ni correos.';
alter table public.conta_bitrix_pestana_bloqueo_intento enable row level security;
revoke all on table public.conta_bitrix_pestana_bloqueo_intento from public, anon, authenticated;
grant all on table public.conta_bitrix_pestana_bloqueo_intento to service_role;

create table if not exists public.conta_bitrix_pestana_bloqueo_ajuste (
  clave  text primary key check (clave in ('aviso_para')),
  valor  text not null,
  at     timestamptz not null default now()
);
comment on table public.conta_bitrix_pestana_bloqueo_ajuste is
  'BQ1 · Ajustes del bloqueo de la pestaña: «aviso_para», el correo al que se avisa de cada intento (como mucho uno por usuario cada 15 minutos).';
alter table public.conta_bitrix_pestana_bloqueo_ajuste enable row level security;
revoke all on table public.conta_bitrix_pestana_bloqueo_ajuste from public, anon, authenticated;
grant all on table public.conta_bitrix_pestana_bloqueo_ajuste to service_role;

create or replace function public.conta_bitrix_pestana_bloqueo(p_portal text, p_usuario text, p_paso text, p_ficha text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_portal text := lower(trim(coalesce(p_portal, '')));
  v_usuario text := trim(coalesce(p_usuario, ''));
  v_paso text := left(coalesce(nullif(regexp_replace(lower(coalesce(p_paso, '')), '[^a-z_]', '', 'g'), ''), 'otro'), 40);
  v_ficha text := case when coalesce(p_ficha, '') ~ '^(empresa|contacto) [0-9]{1,18}$' then p_ficha end;
  v_para text; v_aviso text; v_id bigint;
begin
  if not exists (select 1 from public.conta_bitrix_pestana_bloqueado b where b.portal = v_portal and b.usuario_id = v_usuario) then
    return jsonb_build_object('bloqueado', false);
  end if;
  -- Uno a la vez por usuario y portal: así dos intentos simultáneos no reservan dos correos.
  perform pg_advisory_xact_lock(hashtext('bq1:' || v_portal || ':' || v_usuario));
  select nullif(trim(a.valor), '') into v_para from public.conta_bitrix_pestana_bloqueo_ajuste a where a.clave = 'aviso_para';
  v_aviso := case
    when exists (select 1 from public.conta_bitrix_pestana_bloqueo_intento i where i.portal = v_portal and i.usuario_id = v_usuario
                  and i.aviso in ('reservado', 'enviado', 'no_enviado') and i.at > now() - interval '15 minutes') then 'no_toca'
    when v_para is null then 'sin_destino'
    else 'reservado' end;
  insert into public.conta_bitrix_pestana_bloqueo_intento (portal, usuario_id, ficha, paso, aviso)
  values (v_portal, v_usuario, v_ficha, v_paso, v_aviso) returning id into v_id;
  return jsonb_build_object('bloqueado', true, 'intento', v_id, 'avisar', v_aviso = 'reservado',
    'para', case when v_aviso = 'reservado' then v_para end);
end $$;
revoke all on function public.conta_bitrix_pestana_bloqueo(text, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_bitrix_pestana_bloqueo(text, text, text, text) to service_role;

create or replace function public.conta_bitrix_pestana_bloqueo_avisado(p_intento bigint, p_resultado text, p_porque text default null)
returns void language sql volatile security definer set search_path = public as $$
  update public.conta_bitrix_pestana_bloqueo_intento
     set aviso = case when p_resultado = 'enviado' then 'enviado' else 'no_enviado' end, aviso_porque = left(p_porque, 200)
   where id = p_intento and aviso = 'reservado';
$$;
revoke all on function public.conta_bitrix_pestana_bloqueo_avisado(bigint, text, text) from public, anon, authenticated;
grant execute on function public.conta_bitrix_pestana_bloqueo_avisado(bigint, text, text) to service_role;
