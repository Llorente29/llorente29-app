-- supabase/migrations/20261224T2350_4ujgub_deh1_dehu.sql
--
-- DEH1 · Las notificaciones, recogidas de la DEHú por Sumied (Julio, 24/12: «lerma, vamos a ello»). La DEHú deja que un certificado, el del
-- despacho, consulte lo pendiente de muchos NIF (LEMA, «Gran Destinatario agrupador»); cada cliente lo autoriza firmando una vez.
--
--   1. conta_cyn_dehu: de cada cliente, si se le ha pedido la autorización, si la ha firmado y cómo fue la última consulta.
--   2. conta_cyn_dehu_lista y conta_cyn_dehu_marcar: la lista entera de clientes para la pantalla, y apuntar a varios a la vez.
--   3. conta_cyn_dehu_toca y conta_cyn_dehu_apuntar: lo que usa la función conta-dehu (solo el servidor). Lo pendiente entra en el buzón SIN
--      ABRIR; una ya apuntada no se repite. La que deja de estar pendiente en la DEHú no se cierra sola: se dice.
--   4. conta_cyn_dehu_despertar, de madrugada, llama a la función si algún despacho la tiene encendida.
--
-- APAGADO: dehu_activa nace en falso y la función no tiene certificado. Ninguna notificación se abre desde Sumied. No se escribe a clientes.
-- Solo añade. Nada en el camino del pedido. Ninguna clave en la base.
-- Vuelta atrás: supabase/vuelta-atras/20261224T2350_4ujgub_deh1_dehu.down.sql

alter table public.conta_cyn_ajuste add column if not exists dehu_activa boolean not null default false;
comment on column public.conta_cyn_ajuste.dehu_activa is 'DEH1 · Si Sumied consulta cada día la DEHú por los clientes que han firmado. Nace apagado.';

create table if not exists public.conta_cyn_dehu (
  account_id    uuid not null references public.accounts(id) on delete cascade,
  party_id      uuid not null,
  estado        text not null check (estado in ('pedida', 'firmada', 'retirada')),
  pedida_el     date,
  firmada_el    date,
  retirada_el   date,
  -- La última consulta a la DEHú: cuándo se intentó, cuándo fue bien y, si falló, qué dijo.
  consultada_at timestamptz,
  correcta_at   timestamptz,
  fallo         text check (fallo is null or length(fallo) <= 300),
  cambiado_at   timestamptz not null default now(),
  cambiado_por  uuid,
  primary key (account_id, party_id),
  check (estado <> 'firmada' or firmada_el is not null)
);
comment on table public.conta_cyn_dehu is
  'DEH1 · La autorización de cada cliente para que el despacho recoja sus notificaciones de la DEHú (Declaración Responsable de Gran Destinatario). Sin fila: no se le ha pedido.';
alter table public.conta_cyn_dehu enable row level security;
drop policy if exists conta_cyn_dehu_ver on public.conta_cyn_dehu;
create policy conta_cyn_dehu_ver on public.conta_cyn_dehu for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_cyn_dehu from anon, authenticated;
grant select on public.conta_cyn_dehu to authenticated;
grant all on public.conta_cyn_dehu to service_role;

-- Todos los clientes del despacho (gestoría y CRM, sin los archivados), con su autorización y el certificado con el que pueden firmarla.
create or replace function public.conta_cyn_dehu_lista(p_cuenta uuid)
returns table (party_id uuid, cliente text, nif text, estado text, pedida_el date, firmada_el date, retirada_el date, correcta_at timestamptz, fallo text, certificado_hasta date)
language sql stable security invoker set search_path = public as $$
  select p.id, p.name, p.tax_id, coalesce(d.estado, 'sin_pedir'), d.pedida_el, d.firmada_el, d.retirada_el, d.correcta_at, d.fallo,
         (select max(c.caduca_el) from public.conta_cyn_certificado c where c.account_id = p_cuenta and c.party_id = p.id and c.baja is null)
    from (select g.party_id from public.conta_gestoria_cliente g where g.account_id = p_cuenta
          union select e.party_id from public.conta_crm_cliente_estado e where e.account_id = p_cuenta) x
    join public.party p on p.id = x.party_id and p.account_id = p_cuenta and p.archived_at is null
    left join public.conta_cyn_dehu d on d.account_id = p_cuenta and d.party_id = p.id
   where p_cuenta = any ((select public.current_user_account_ids())::uuid[])
   order by p.name, p.id
$$;

-- Apuntar a varios a la vez. «sin_pedir» deshace un apunte hecho por error. Devuelve a cuántos.
create or replace function public.conta_cyn_dehu_marcar(p_cuenta uuid, p_clientes uuid[], p_estado text, p_fecha date) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then raise exception 'Esta cuenta no es tuya.' using errcode = '42501'; end if;
  if p_estado not in ('sin_pedir', 'pedida', 'firmada', 'retirada') then raise exception 'Estado desconocido: %', p_estado using errcode = '22023'; end if;
  if p_estado <> 'sin_pedir' and (p_fecha is null or p_fecha > v_hoy) then raise exception 'Pon una fecha que no sea de mañana en adelante.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_clientes) c where not exists (select 1 from public.party p where p.id = c and p.account_id = p_cuenta)) then
    raise exception 'Hay un cliente que no es de esta cuenta.' using errcode = '42501';
  end if;
  if p_estado = 'sin_pedir' then
    delete from public.conta_cyn_dehu where account_id = p_cuenta and party_id = any (p_clientes);
    get diagnostics v_n = row_count;
    return v_n;
  end if;
  insert into public.conta_cyn_dehu as d (account_id, party_id, estado, pedida_el, firmada_el, retirada_el, cambiado_por)
  select p_cuenta, c, p_estado, case when p_estado = 'pedida' then p_fecha end, case when p_estado = 'firmada' then p_fecha end,
         case when p_estado = 'retirada' then p_fecha end, auth.uid()
    from (select distinct unnest(p_clientes) c) x
  on conflict (account_id, party_id) do update set
    estado = excluded.estado, pedida_el = coalesce(excluded.pedida_el, d.pedida_el), firmada_el = coalesce(excluded.firmada_el, d.firmada_el),
    retirada_el = excluded.retirada_el, consultada_at = null, fallo = null, cambiado_at = now(), cambiado_por = auth.uid();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Quien enciende la recogida y prueba la conexión: el administrador del CRM del despacho, como en MSN1.
create or replace function public.conta_cyn_dehu_puede(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(public._conta_crm_admin_de(p_cuenta), false) $$;

create or replace function public.conta_cyn_dehu_encender(p_cuenta uuid, p_activa boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.conta_cyn_dehu_puede(p_cuenta) then raise exception 'Solo quien administra los ajustes del despacho enciende la recogida de la DEHú.' using errcode = '42501'; end if;
  insert into public.conta_cyn_ajuste (account_id, dehu_activa, updated_by) values (p_cuenta, p_activa, auth.uid())
  on conflict (account_id) do update set dehu_activa = excluded.dehu_activa, updated_at = now(), updated_by = auth.uid();
  return p_activa;
end $$;

-- A quién toca consultar hoy: los que han firmado, tienen NIF y no se han intentado ya hoy. Los de hace más tiempo, primero.
create or replace function public.conta_cyn_dehu_toca(p_cuenta uuid, p_tope integer default 200)
returns table (party_id uuid, nif text) language sql stable security definer set search_path = public as $$
  select d.party_id, public.conta_nif_normal(p.tax_id)
    from public.conta_cyn_dehu d
    join public.conta_cyn_ajuste a on a.account_id = d.account_id and a.dehu_activa
    join public.party p on p.id = d.party_id and p.account_id = d.account_id and p.archived_at is null
   where d.account_id = p_cuenta and d.estado = 'firmada' and public.conta_nif_normal(p.tax_id) is not null
     and (d.consultada_at is null or (d.consultada_at at time zone 'Europe/Madrid')::date < (now() at time zone 'Europe/Madrid')::date)
   order by d.consultada_at nulls first, d.party_id
   limit p_tope
$$;

-- Lo que ha contestado la DEHú por un cliente. p_envios: TODO lo pendiente, [{"id", "origen", "concepto", "descripcion", "organismo", "raiz", "puesta"}].
-- Con p_fallo no se toca el buzón: solo se apunta el fallo. Devuelve cuántas son nuevas.
create or replace function public.conta_cyn_dehu_apuntar(p_cuenta uuid, p_party uuid, p_envios jsonb, p_fallo text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare e jsonb; v_n integer := 0; v_puesta timestamptz; v_org text; v_via text; v_ref text; v_refs text[] := '{}'; v_id uuid;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor apunta lo que dice la DEHú.' using errcode = '42501'; end if;
  update public.conta_cyn_dehu set consultada_at = now(), fallo = left(p_fallo, 300), correcta_at = case when p_fallo is null then now() else correcta_at end
   where account_id = p_cuenta and party_id = p_party and estado = 'firmada';
  if not found then raise exception 'Ese cliente no tiene firmada la autorización.' using errcode = '22023'; end if;
  if p_fallo is not null then return 0; end if;

  for e in select * from jsonb_array_elements(p_envios) loop
    v_puesta := (e ->> 'puesta')::timestamptz;
    v_org := left(coalesce(nullif(btrim(e ->> 'organismo'), ''), nullif(btrim(e ->> 'raiz'), ''), 'Organismo sin decir'), 200);
    v_via := case when concat_ws(' ', v_org, e ->> 'raiz') ~* '(seguridad social|tgss|inss)' then 'seg_social' else 'dehu' end;
    v_ref := 'dehu:' || (e ->> 'origen') || ':' || (e ->> 'id');
    v_refs := v_refs || v_ref;
    insert into public.conta_cyn_notificacion as n (account_id, party_id, organismo, via, asunto, detalle, referencia, puesta_at, abrir_hasta, responsable_id, origen, origen_ref, estado_origen)
    values (p_cuenta, p_party, v_org, v_via, coalesce(left(nullif(btrim(e ->> 'concepto'), ''), 300), 'Notificación sin asunto'),
            left(replace(nullif(btrim(e ->> 'descripcion'), ''), '-----BEGIN', ''), 1000), left(e ->> 'id', 120), v_puesta,
            -- Como al apuntarla a mano (NOT1): hasta el final del décimo día natural.
            ((v_puesta at time zone 'Europe/Madrid')::date + 10 + time '23:59') at time zone 'Europe/Madrid',
            public._conta_cyn_responsable(p_cuenta, p_party, v_via), 'agente', v_ref, 'Pendiente en la DEHú')
    on conflict (account_id, origen, origen_ref) where origen_ref is not null do nothing
    returning n.id into v_id;
    if v_id is not null then v_n := v_n + 1; end if;
    v_id := null;
  end loop;
  -- La que ya no está pendiente: alguien la abrió fuera, o caducó. Sumied no lo sabe y no la cierra.
  update public.conta_cyn_notificacion set estado_origen = case when origen_ref = any (v_refs) then 'Pendiente en la DEHú' else 'Ya no está pendiente en la DEHú' end
   where account_id = p_cuenta and party_id = p_party and origen = 'agente' and origen_ref like 'dehu:%' and estado = 'sin_abrir'
     and estado_origen is distinct from case when origen_ref = any (v_refs) then 'Pendiente en la DEHú' else 'Ya no está pendiente en la DEHú' end;
  return v_n;
end $$;

create or replace function public.conta_cyn_dehu_despertar() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_cyn_ajuste a where a.dehu_activa and exists (select 1 from public.conta_cyn_dehu_toca(a.account_id, 1))) then return false; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-dehu.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-dehu',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
  return true;
end $$;

revoke all on function public.conta_cyn_dehu_lista(uuid), public.conta_cyn_dehu_marcar(uuid, uuid[], text, date), public.conta_cyn_dehu_puede(uuid), public.conta_cyn_dehu_encender(uuid, boolean) from public, anon;
grant execute on function public.conta_cyn_dehu_lista(uuid), public.conta_cyn_dehu_marcar(uuid, uuid[], text, date), public.conta_cyn_dehu_puede(uuid), public.conta_cyn_dehu_encender(uuid, boolean) to authenticated;
revoke all on function public.conta_cyn_dehu_toca(uuid, integer), public.conta_cyn_dehu_apuntar(uuid, uuid, jsonb, text), public.conta_cyn_dehu_despertar() from public, anon, authenticated;
grant execute on function public.conta_cyn_dehu_toca(uuid, integer), public.conta_cyn_dehu_apuntar(uuid, uuid, jsonb, text), public.conta_cyn_dehu_despertar() to service_role;

-- Cada 5 minutos entre las 04:00 y las 04:55 UTC, antes de los avisos de plazo (06:30): cada pasada sigue por donde quedó la anterior.
do $$ begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-dehu') then perform cron.unschedule('conta-dehu'); end if;
      perform cron.schedule('conta-dehu', '*/5 4 * * *', $cron$select public.conta_cyn_dehu_despertar()$cron$);
    else raise notice 'DEH1: falta cron_secret en el Vault. No se crea el cron.';
    end if;
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
