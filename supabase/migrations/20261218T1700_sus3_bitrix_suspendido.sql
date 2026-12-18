-- supabase/migrations/20261218T1700_sus3_bitrix_suspendido.sql
--
-- SUS3 · Reflejar en Bitrix24 al cliente suspendido (PR 3 de 3 de la suspensión; Julio eligió la opción A el 14/12 y lo
-- reafirmó el 18/12). Excepción a «Bitrix24 solo lectura» y a «ningún usuario de Bitrix24 recibe avisos», válida SOLO para esto
-- y con las 9 reglas: nunca se borra nada, primero en seco y con interruptor. Lo que hace (la parte de Bitrix24 es la función
-- conta-bitrix-suspension; aquí, la base):
--   · una COLA de lo que hay que reflejar: «marcar» al suspender (campo «Suspendido» de la empresa, nota en su línea de tiempo
--     y aviso en un chat de grupo de Bitrix24 con quien lleva al cliente) y «quitar» al levantar (campo apagado y aviso de
--     «Reactivado»). Una fila por suspensión y acción;
--   · el AJUSTE por cuenta, con dos cerrojos propios: «encendido» (apagado de serie) y «en seco» (encendido de serie: la
--     función cuenta qué haría, sin escribir nada). Además hace falta el interruptor general «Actualizar Bitrix24» (R18);
--   · lo que lee la función: qué trabajo toca y con qué datos (solo service_role).
-- Solo AÑADE: tablas y funciones nuevas. No cambia ninguna fila ni función que exista (el disparador, que sí toca
-- conta_cliente_suspension, va en la 1701). No escribe en Bitrix24 por sí misma. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1700_sus3_bitrix_suspendido.down.sql

create table if not exists public.conta_bitrix_suspension_ajuste (
  account_id       uuid primary key references public.accounts(id) on delete cascade,
  encendido        boolean not null default false,
  en_seco          boolean not null default true,
  campo_uf         text check (campo_uf is null or campo_uf ~ '^UF_CRM_[A-Z0-9_]{1,40}$'),
  cambiado_at      timestamptz not null default now(),
  cambiado_nombre  text
);
comment on table public.conta_bitrix_suspension_ajuste is
  'SUS3 · Por cuenta: si la suspensión de un cliente se refleja en Bitrix24. encendido=false (de serie): no sale nada. en_seco=true (de serie): la función apunta qué haría, sin escribir. campo_uf: el código del campo «Suspendido» de la empresa en Bitrix24. Además hace falta conta_crm.actualizar (R18).';
alter table public.conta_bitrix_suspension_ajuste enable row level security;
revoke all on public.conta_bitrix_suspension_ajuste from anon, authenticated;
grant all on public.conta_bitrix_suspension_ajuste to service_role;

create table if not exists public.conta_bitrix_suspension_cola (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  suspension_id    uuid not null references public.conta_cliente_suspension(id) on delete cascade,
  accion           text not null check (accion in ('marcar', 'quitar')),
  estado           text not null default 'pendiente' check (estado in ('pendiente', 'hecho', 'omitido', 'error')),
  empresa_externo  text,
  chat_externo     text,
  comentado_at     timestamptz,
  mensajeado_at    timestamptz,
  reservado_at     timestamptz,
  intentos         integer not null default 0,
  ultimo_ensayo    text,
  detalle          text,
  creado_at        timestamptz not null default now(),
  hecho_at         timestamptz,
  unique (suspension_id, accion)
);
-- (Si staging ya tenía la primera versión de esta tabla, las columnas de reserva y de pasos se añaden aquí.)
alter table public.conta_bitrix_suspension_cola add column if not exists comentado_at timestamptz;
alter table public.conta_bitrix_suspension_cola add column if not exists mensajeado_at timestamptz;
alter table public.conta_bitrix_suspension_cola add column if not exists reservado_at timestamptz;
create index if not exists conta_bitrix_suspension_cola_pendiente on public.conta_bitrix_suspension_cola (creado_at) where estado = 'pendiente';
comment on table public.conta_bitrix_suspension_cola is 'SUS3 · Lo que falta por reflejar en Bitrix24 de cada suspensión: marcar al suspender, quitar al levantar. «quitar» no se hace hasta que «marcar» esté hecho. Nunca se borra nada en Bitrix24.';
alter table public.conta_bitrix_suspension_cola enable row level security;
revoke all on public.conta_bitrix_suspension_cola from anon, authenticated;
grant all on public.conta_bitrix_suspension_cola to service_role;

-- Apunta lo que hay que reflejar. Solo si la cuenta tiene Bitrix24 conectado. Traga sus fallos: nunca hace fallar la suspensión.
create or replace function public._conta_bitrix_suspension_encolar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    -- Solo si la cuenta tiene el Bitrix24 de QBO conectado (el único portal donde esto está permitido).
    if not exists (select 1 from public.conta_crm c where c.account_id = new.account_id and c.crm = 'bitrix24' and lower(c.portal) = 'crm.asesoriaqbo.es') then return null; end if;
    if tg_op = 'INSERT' then
      insert into public.conta_bitrix_suspension_cola (account_id, suspension_id, accion) values (new.account_id, new.id, 'marcar') on conflict do nothing;
    elsif old.levantada_at is null and new.levantada_at is not null then
      insert into public.conta_bitrix_suspension_cola (account_id, suspension_id, accion) values (new.account_id, new.id, 'quitar') on conflict do nothing;
    end if;
  exception when others then
    raise log 'SUS3 · la suspensión % no se ha apuntado para Bitrix24: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_bitrix_suspension_encolar() from public, anon, authenticated;

-- Lo que toca hacer, con sus datos, y RESERVADO (10 minutos) para que dos pasadas no cojan lo mismo. Solo cuentas con el ajuste
-- ENCENDIDO y el Bitrix24 de QBO. «quitar» espera a que «marcar» deje de estar pendiente; si «marcar» no llegó a poner el campo
-- ni a crear el chat (empresa_externo y chat_externo vacíos), «quitar» se omite sin tocar Bitrix24.
drop function if exists public.conta_bitrix_suspension_pendientes(integer);
create or replace function public.conta_bitrix_suspension_pendientes(p_limite integer default 10)
returns table(cola_id uuid, account_id uuid, suspension_id uuid, accion text, cliente text, party_id uuid, deuda_cent integer,
              desde_at timestamptz, levantada_como text, levantada_motivo text, empresas text[], chat_externo text, marcada boolean,
              comentado boolean, mensajeado boolean, encendido boolean, en_seco boolean, campo_uf text, intentos integer)
language plpgsql volatile security definer set search_path = public as $$
declare v_ids uuid[];
begin
  v_ids := array(
    select q.id from public.conta_bitrix_suspension_cola q
      join public.conta_bitrix_suspension_ajuste a on a.account_id = q.account_id and a.encendido
      join public.conta_crm c on c.account_id = q.account_id and c.crm = 'bitrix24' and lower(c.portal) = 'crm.asesoriaqbo.es'
     where q.estado = 'pendiente' and (q.reservado_at is null or q.reservado_at < now() - interval '10 minutes')
       and (q.accion = 'marcar' or not exists (select 1 from public.conta_bitrix_suspension_cola m where m.suspension_id = q.suspension_id and m.accion = 'marcar' and m.estado = 'pendiente'))
     order by q.creado_at limit greatest(1, least(coalesce(p_limite, 10), 50)) for update of q skip locked);
  update public.conta_bitrix_suspension_cola set reservado_at = now() where id = any (v_ids);
  return query
  select q.id, q.account_id, q.suspension_id, q.accion, public._conta_cliente_nombre(s.party_id), s.party_id, s.deuda_cent,
         s.desde_at, s.levantada_como, s.levantada_motivo,
         coalesce((select array_agg(distinct f.externo_id) from public.conta_crm_fuente f
                    where f.account_id = s.account_id and f.crm = 'bitrix24' and f.tipo = 'company' and f.party_id = s.party_id and f.borrado_externo_at is null), '{}'::text[]),
         (select m.chat_externo from public.conta_bitrix_suspension_cola m where m.suspension_id = q.suspension_id and m.accion = 'marcar'),
         coalesce((select m.empresa_externo is not null or m.chat_externo is not null from public.conta_bitrix_suspension_cola m where m.suspension_id = q.suspension_id and m.accion = 'marcar'), false),
         q.comentado_at is not null, q.mensajeado_at is not null,
         a.encendido, a.en_seco, a.campo_uf, q.intentos
    from public.conta_bitrix_suspension_cola q
    join public.conta_cliente_suspension s on s.id = q.suspension_id
    join public.conta_bitrix_suspension_ajuste a on a.account_id = q.account_id
   where q.id = any (v_ids)
   order by q.creado_at;
end $$;
revoke all on function public.conta_bitrix_suspension_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_bitrix_suspension_pendientes(integer) to service_role;

-- Lo que contesta la función al terminar con un trabajo. estado: hecho | omitido | error | pendiente (ensayo o reintento).
drop function if exists public.conta_bitrix_suspension_resolver(uuid, text, text, text, text, text);
create or replace function public.conta_bitrix_suspension_resolver(p_cola uuid, p_estado text, p_detalle text, p_ensayo text default null,
                                                                   p_empresa text default null, p_chat text default null, p_paso text default null)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if p_estado not in ('hecho', 'omitido', 'error', 'pendiente') then raise exception 'estado no válido'; end if;
  if p_paso is not null and p_paso not in ('comentado', 'mensajeado') then raise exception 'paso no válido'; end if;
  update public.conta_bitrix_suspension_cola
     set estado = case when p_estado = 'error' and intentos + 1 < 5 then 'pendiente' else p_estado end,
         intentos = intentos + case when p_estado = 'error' then 1 else 0 end,
         detalle = left(p_detalle, 1000), ultimo_ensayo = coalesce(left(p_ensayo, 2000), ultimo_ensayo),
         empresa_externo = coalesce(p_empresa, empresa_externo), chat_externo = coalesce(p_chat, chat_externo),
         comentado_at = case when p_paso = 'comentado' then now() else comentado_at end,
         mensajeado_at = case when p_paso = 'mensajeado' then now() else mensajeado_at end,
         reservado_at = case when p_estado = 'pendiente' then reservado_at else null end,
         hecho_at = case when p_estado in ('hecho', 'omitido') then now() else hecho_at end
   where id = p_cola;
  return found;
end $$;
revoke all on function public.conta_bitrix_suspension_resolver(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_bitrix_suspension_resolver(uuid, text, text, text, text, text, text) to service_role;

-- El ajuste: lo enciende solo un administrador de la plataforma (o el servidor); apagarlo, también quien administra la cuenta.
create or replace function public.conta_bitrix_suspension_ajuste_poner(p_cuenta uuid, p_encendido boolean, p_en_seco boolean, p_campo text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a public.conta_bitrix_suspension_ajuste;
begin
  if p_encendido is true and not (auth.uid() is null or public._conta_es_admin_plataforma()) then
    raise exception 'Solo un administrador de la plataforma enciende esto.' using errcode = '42501';
  end if;
  if p_encendido is not true and not (auth.uid() is null or public._conta_es_admin_plataforma() or public.belongs_to_account(p_cuenta)) then
    raise exception 'No tienes acceso a esta cuenta.' using errcode = '42501';
  end if;
  insert into public.conta_bitrix_suspension_ajuste (account_id, encendido, en_seco, campo_uf, cambiado_nombre)
  values (p_cuenta, coalesce(p_encendido, false), coalesce(p_en_seco, true), nullif(btrim(p_campo), ''), coalesce(auth.uid()::text, 'servidor'))
  on conflict (account_id) do update set encendido = excluded.encendido, en_seco = excluded.en_seco,
    campo_uf = coalesce(excluded.campo_uf, public.conta_bitrix_suspension_ajuste.campo_uf), cambiado_at = now(), cambiado_nombre = excluded.cambiado_nombre
  returning * into a;
  return jsonb_build_object('encendido', a.encendido, 'en_seco', a.en_seco, 'campo_uf', a.campo_uf);
end $$;
revoke all on function public.conta_bitrix_suspension_ajuste_poner(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.conta_bitrix_suspension_ajuste_poner(uuid, boolean, boolean, text) to authenticated, service_role;

-- Cada 5 minutos: si hay trabajo y la cuenta lo tiene ENCENDIDO (en seco o no), despierta a conta-bitrix-suspension. Con el
-- ajuste apagado, que es lo de serie, no llama a nadie. Si falta el secreto, falla (cron lo apunta), no calla.
create or replace function public.conta_bitrix_suspension_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_bitrix_suspension_cola q join public.conta_bitrix_suspension_ajuste a on a.account_id = q.account_id
                  where q.estado = 'pendiente' and a.encendido) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then
    raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-bitrix-suspension.' using errcode = '55000';
  end if;
  perform net.http_post(
    url := public._project_url() || '/functions/v1/conta-bitrix-suspension',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := '{}'::jsonb, timeout_milliseconds := 100000);
end $$;
revoke all on function public.conta_bitrix_suspension_despertar() from public, anon, authenticated;

do $$
begin
  -- Sin pg_cron o sin Vault (una base local), no se programa nada.
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-bitrix-suspension-despertar') then
        perform cron.unschedule('conta-bitrix-suspension-despertar');
      end if;
      perform cron.schedule('conta-bitrix-suspension-despertar', '*/5 * * * *', $cron$select public.conta_bitrix_suspension_despertar()$cron$);
    end if;
  end if;
end $$;
