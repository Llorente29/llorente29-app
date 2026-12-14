-- supabase/migrations/20261214T1912_sus1_cliente_suspendido.sql
--
-- SUS1 · Cliente suspendido en Sumied, PR 1 de 3 (propuesta aprobada por Julio el 14/12/2026). Hasta hoy, la suspensión
-- del día 18 (FP2d/FP2e) era SOLO un correo registrado en conta_recobro_suspension: el cliente no quedaba marcado en
-- ningún sitio. Aquí, el ESTADO del cliente:
--
--   1. AÑADE conta_cliente_suspension: el cliente suspendido de una empresa (una viva como mucho por empresa y cliente),
--      con quién lo confirmó, cuándo y lo que debía; y cómo se levantó (al pagar, solo; o a mano, con su motivo).
--   2. AÑADE conta_cliente_suspension_evento: la línea de tiempo (suspendido, avisado, reactivado, levantada a mano).
--   3. AÑADE conta_recobro_suspension_ajuste: por empresa, en Ajustes › Pagos y TPV, a quién se avisa (los responsables
--      del cliente, los administradores, departamentos y personas sueltas), si se escribe en el chat «Cobros» y quién más
--      puede levantar una suspensión (los administradores, siempre). Sin fila, lo de serie: responsables y
--      administradores, con el chat «Cobros».
--   4. AÑADE las funciones: lo que debe un cliente (_conta_cliente_debe, del recibo de referencia), a quién se avisa, el
--      chat «Cobros» (nace solo la primera vez), el aviso (campana del CRM, y con ella el móvil de la fase 3 del chat, y
--      una línea en «Cobros»), suspender al confirmar el envío, reactivar al pagar, levantar a mano
--      (conta_cliente_suspension_levantar), la lista (conta_clientes_suspendidos), el historial y el ajuste.
--      Las dos funciones de disparador se crean aquí; los disparadores van en la 1913 (cambia en caliente).
--
-- Julio, 14/12: «es obligatorio que al pagar y de alguna forma se pueda quitar el aviso». Al pagar todo lo vencido se
-- levanta solo (aviso «Reactivado»); y a mano, con el permiso y un motivo.
--
-- Solo AÑADE: tablas y funciones nuevas. No cambia ninguna fila ni ninguna función que exista. No manda nada a ningún
-- cliente ni escribe en Bitrix24 (eso es el PR 3). Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261214T1912_sus1_cliente_suspendido.down.sql

-- ── 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_cliente_suspension (
  id                      uuid primary key default gen_random_uuid(),
  account_id              uuid not null references public.accounts(id) on delete cascade,
  company_id              uuid not null references public.company(id) on delete cascade,
  party_id                uuid not null references public.party(id) on delete cascade,
  recibo_id               uuid references public.conta_recibo_control(id) on delete set null,
  envio_id                uuid references public.conta_recobro_suspension(id) on delete set null,
  deuda_cent              integer not null default 0 check (deuda_cent >= 0),
  desde_at                timestamptz not null default now(),
  quien_id                uuid,
  quien_nombre            text,
  levantada_at            timestamptz,
  levantada_como          text check (levantada_como is null or levantada_como in ('pago', 'a_mano')),
  levantada_quien_id      uuid,
  levantada_quien_nombre  text,
  levantada_motivo        text check (levantada_motivo is null or length(levantada_motivo) <= 500),
  check ((levantada_at is null) = (levantada_como is null)),
  check (levantada_como is distinct from 'a_mano' or length(btrim(coalesce(levantada_motivo, ''))) >= 3)
);
create unique index if not exists conta_cliente_suspension_viva on public.conta_cliente_suspension (company_id, party_id) where levantada_at is null;
create index if not exists conta_cliente_suspension_cuenta on public.conta_cliente_suspension (account_id, desde_at desc);
create index if not exists conta_cliente_suspension_cliente on public.conta_cliente_suspension (party_id, desde_at desc);
comment on table public.conta_cliente_suspension is
  'SUS1 · El cliente suspendido por impago en una empresa: nace al confirmarse y enviarse la suspensión del servicio (conta_recobro_suspension enviada) y se levanta sola al pagar todo lo vencido o a mano con motivo. Una viva como mucho por empresa y cliente. Solo la escriben las funciones SUS1.';
alter table public.conta_cliente_suspension enable row level security;
drop policy if exists conta_cliente_suspension_leer on public.conta_cliente_suspension;
create policy conta_cliente_suspension_leer on public.conta_cliente_suspension for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cliente_suspension from anon, authenticated;
grant select on public.conta_cliente_suspension to authenticated;
grant all on public.conta_cliente_suspension to service_role;

create table if not exists public.conta_cliente_suspension_evento (
  id             uuid primary key default gen_random_uuid(),
  suspension_id  uuid not null references public.conta_cliente_suspension(id) on delete cascade,
  account_id     uuid not null references public.accounts(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  party_id       uuid not null references public.party(id) on delete cascade,
  tipo           text not null check (tipo in ('suspendido', 'avisado', 'reactivado', 'levantada', 'otra_suspension')),
  texto          text not null check (length(btrim(texto)) between 1 and 1000),
  quien          text,
  cuando         timestamptz not null default now()
);
create index if not exists conta_cliente_suspension_evento_cliente on public.conta_cliente_suspension_evento (party_id, cuando);
comment on table public.conta_cliente_suspension_evento is 'SUS1 · La línea de tiempo del cliente suspendido, en palabras: suspendido, a quién se avisó, reactivado al pagar o levantada a mano (con el motivo).';
alter table public.conta_cliente_suspension_evento enable row level security;
drop policy if exists conta_cliente_suspension_evento_leer on public.conta_cliente_suspension_evento;
create policy conta_cliente_suspension_evento_leer on public.conta_cliente_suspension_evento for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cliente_suspension_evento from anon, authenticated;
grant select on public.conta_cliente_suspension_evento to authenticated;
grant all on public.conta_cliente_suspension_evento to service_role;

create table if not exists public.conta_recobro_suspension_ajuste (
  company_id              uuid primary key references public.company(id) on delete cascade,
  account_id              uuid not null references public.accounts(id) on delete cascade,
  avisar_responsables     boolean not null default true,
  avisar_administradores  boolean not null default true,
  departamentos           uuid[] not null default '{}'::uuid[],
  personas                uuid[] not null default '{}'::uuid[],
  canal_cobros            boolean not null default true,
  chat_id                 uuid references public.conta_crm_chat(id) on delete set null,
  levantan                uuid[] not null default '{}'::uuid[],
  cambiado_at             timestamptz not null default now(),
  cambiado_por            uuid,
  cambiado_nombre         text
);
comment on table public.conta_recobro_suspension_ajuste is
  'SUS1 · Por empresa: a quién se avisa cuando un cliente queda suspendido o se reactiva (responsables del cliente, administradores, departamentos, personas), si se escribe en el chat «Cobros» y quién más puede levantar una suspensión a mano (los administradores, siempre). Sin fila: responsables + administradores + «Cobros».';
alter table public.conta_recobro_suspension_ajuste enable row level security;
drop policy if exists conta_recobro_suspension_ajuste_leer on public.conta_recobro_suspension_ajuste;
create policy conta_recobro_suspension_ajuste_leer on public.conta_recobro_suspension_ajuste for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_suspension_ajuste from anon, authenticated;
grant select on public.conta_recobro_suspension_ajuste to authenticated;
grant all on public.conta_recobro_suspension_ajuste to service_role;

-- ── 2 · Lo que debe un cliente ───────────────────────────────────────────────────────────────────────────────────
-- El recibo de referencia: el del mes de hoy (Madrid) o, si no hay, el último anterior que no esté anulado. Lleva lo suyo
-- y lo arrastrado sin pagar de los meses de antes (A19), y pasa a «pagado» cuando todo lo devuelto está pagado (E9b5).
-- Debe si ese recibo está devuelto (o reclamado): lo suyo devuelto, lo arrastrado y el recargo. Si no, 0.
create or replace function public._conta_cliente_debe(p_company uuid, p_party uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when r.estado in ('devuelto', 'reclamado')
                then greatest(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0), 1) else 0 end
      from public.conta_recibo_control r
     where r.company_id = p_company and r.party_id = p_party and r.estado <> 'anulado'
       and r.mes <= to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM')
     order by r.mes desc limit 1), 0)
$$;
revoke all on function public._conta_cliente_debe(uuid, uuid) from public, anon, authenticated;
comment on function public._conta_cliente_debe(uuid, uuid) is
  'SUS1 · Lo que un cliente debe a una empresa, en céntimos, según su recibo de referencia (el del mes de hoy o el último anterior, sin anulados): devuelto + arrastrado + recargo si está devuelto o reclamado; 0 si no. Con deuda, al menos 1.';

create or replace function public._conta_cliente_nombre(p_party uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''))
                     from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = p_party limit 1), 'Cliente sin nombre')
$$;
revoke all on function public._conta_cliente_nombre(uuid) from public, anon, authenticated;

create or replace function public._conta_euros(p_cent integer)
returns text language sql immutable set search_path = public as $$
  select replace(replace(replace(to_char(coalesce(p_cent, 0) / 100.0, 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.') || ' €'
$$;
revoke all on function public._conta_euros(integer) from public, anon;
grant execute on function public._conta_euros(integer) to authenticated, service_role;

-- Las fichas del CRM de un cliente: las copiadas de Bitrix24 cuya fuente es suya (CRM21) y las que ya lo tenían.
create or replace function public._conta_cliente_registros(p_cuenta uuid, p_party uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select r.id from public.conta_crm_registro r
    join public.conta_crm_fuente f on f.account_id = r.account_id and f.crm = r.externo_crm and r.externo_id = f.tipo || ':' || f.externo_id
   where r.account_id = p_cuenta and f.party_id = p_party
  union
  select r.id from public.conta_crm_registro r where r.account_id = p_cuenta and r.party_id = p_party
$$;
revoke all on function public._conta_cliente_registros(uuid, uuid) from public, anon, authenticated;

-- ── 3 · A quién se avisa y el chat «Cobros» ──────────────────────────────────────────────────────────────────────
create or replace function public._conta_cliente_destinatarios(p_company uuid, p_party uuid)
returns setof uuid language plpgsql stable security definer set search_path = public as $$
declare a public.conta_recobro_suspension_ajuste; v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  select * into a from public.conta_recobro_suspension_ajuste where company_id = p_company;
  return query
  select distinct x from (
    -- Los responsables de sus fichas del CRM (las de empresa primero; si no tiene, las demás).
    select r.responsable_id x from public.conta_crm_registro r
     where coalesce(a.avisar_responsables, true) and r.id in (select public._conta_cliente_registros(v_cuenta, p_party))
       and r.responsable_id is not null and r.archivado_at is null
    union
    select up.user_id from public.user_profiles up
     where coalesce(a.avisar_administradores, true) and up.account_id = v_cuenta and up.active and up.role = 'admin'
    union
    select d.user_id from public._conta_crm_departamento_usuarios(v_cuenta) d where d.departamento_id = any (coalesce(a.departamentos, '{}'))
    union
    select unnest(coalesce(a.personas, '{}'))
  ) s
  where x is not null
    and exists (select 1 from public.user_profiles up where up.user_id = x and up.account_id = v_cuenta and up.active);
end $$;
revoke all on function public._conta_cliente_destinatarios(uuid, uuid) from public, anon, authenticated;

-- El chat «Cobros» de la empresa: el guardado en el ajuste si sigue vivo; si no, un grupo «Cobros» de la cuenta; si no hay,
-- nace. Quien recibe el aviso entra en él. Null si la empresa lo tiene apagado.
create or replace function public._conta_cliente_chat_cobros(p_company uuid, p_gente uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.conta_recobro_suspension_ajuste; v_cuenta uuid; v_chat uuid; u uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  select * into a from public.conta_recobro_suspension_ajuste where company_id = p_company;
  if a.company_id is not null and not a.canal_cobros then return null; end if;
  select c.id into v_chat from public.conta_crm_chat c where c.id = a.chat_id and c.archivado_at is null;
  if v_chat is null then
    select c.id into v_chat from public.conta_crm_chat c
     where c.account_id = v_cuenta and c.tipo = 'grupo' and lower(btrim(c.nombre)) = 'cobros' and c.archivado_at is null
     order by c.creado_at limit 1;
  end if;
  if v_chat is null then
    insert into public.conta_crm_chat (account_id, tipo, nombre, descripcion, creado_por)
    values (v_cuenta, 'grupo', 'Cobros', 'Clientes suspendidos por impago y reactivados. Lo escribe Sumied solo; se configura en Ajustes › Pagos y TPV.', null)
    returning id into v_chat;
  end if;
  insert into public.conta_recobro_suspension_ajuste (company_id, account_id, chat_id) values (p_company, v_cuenta, v_chat)
  on conflict (company_id) do update set chat_id = excluded.chat_id;
  foreach u in array coalesce(p_gente, '{}') loop
    insert into public.conta_crm_chat_miembro (chat_id, user_id, account_id, admin, puesto_por) values (v_chat, u, v_cuenta, false, null)
    on conflict (chat_id, user_id) do nothing;
  end loop;
  return v_chat;
end $$;
revoke all on function public._conta_cliente_chat_cobros(uuid, uuid[]) from public, anon, authenticated;

-- El aviso: a cada destinatario en la campana del CRM (y con ella, al móvil, CRM22) y una línea en «Cobros». Deja en la
-- línea de tiempo a cuántos se avisó. Nunca hace fallar lo que lo llama: si algo falla, queda en el registro de la base.
create or replace function public._conta_cliente_suspension_avisar(p_suspension uuid, p_texto text)
returns integer language plpgsql security definer set search_path = public as $$
declare s public.conta_cliente_suspension; v_gente uuid[]; v_chat uuid; u uuid; n int := 0;
begin
  select * into s from public.conta_cliente_suspension where id = p_suspension;
  if s.id is null then return 0; end if;
  begin
    select coalesce(array_agg(x), '{}') into v_gente from public._conta_cliente_destinatarios(s.company_id, s.party_id) x;
    v_chat := public._conta_cliente_chat_cobros(s.company_id, v_gente);
    foreach u in array v_gente loop
      perform public._conta_crm_avisar(s.account_id, u, p_texto, case when v_chat is not null then 'chat' end, v_chat, null);
      n := n + 1;
    end loop;
    if v_chat is not null then
      insert into public.conta_crm_comentario (account_id, objeto, objeto_id, tipo, autor_id, texto, datos)
      values (s.account_id, 'chat', v_chat, 'sistema', null, left(p_texto, 2000),
              jsonb_build_object('suspension_id', s.id, 'party_id', s.party_id, 'company_id', s.company_id));
    end if;
    insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
    values (s.id, s.account_id, s.company_id, s.party_id, 'avisado',
            case when n = 0 then 'No había a quién avisar (revisa Ajustes › Pagos y TPV › Cliente suspendido).'
                 else 'Avisadas ' || n || case when n = 1 then ' persona' else ' personas' end || ' en el CRM'
                      || case when v_chat is not null then ' y en el chat «Cobros».' else '.' end end, 'Sumied');
  exception when others then
    raise log 'SUS1 · el aviso de la suspensión % no ha salido: %', p_suspension, sqlerrm;
  end;
  return n;
end $$;
revoke all on function public._conta_cliente_suspension_avisar(uuid, text) from public, anon, authenticated;

-- ── 4 · Suspender al confirmar, reactivar al pagar ───────────────────────────────────────────────────────────────
-- Disparador (la 1913 lo pone en conta_recobro_suspension): cuando una suspensión pasa a «enviado», el cliente queda
-- suspendido en esa empresa. Si ya lo estaba (otro recibo), solo se apunta en su línea de tiempo. Nunca hace fallar el
-- resultado del envío: si algo falla, queda en el registro de la base.
create or replace function public._conta_cliente_suspender_al_enviar() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_id uuid; v_deuda int; v_cliente text; v_quien text;
begin
  if new.estado is distinct from 'enviado' or old.estado is not distinct from 'enviado' then return null; end if;
  begin
    select * into r from public.conta_recibo_control where id = new.recibo_id;
    if r.id is null then return null; end if;
    v_cliente := public._conta_cliente_nombre(r.party_id);
    v_quien := coalesce(nullif(btrim(new.quien_nombre), ''), 'alguien del despacho');
    v_deuda := greatest(public._conta_cliente_debe(r.company_id, r.party_id), coalesce(new.importe_cent, 0));
    select id into v_id from public.conta_cliente_suspension where company_id = r.company_id and party_id = r.party_id and levantada_at is null;
    if v_id is not null then
      insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
      values (v_id, r.account_id, r.company_id, r.party_id, 'otra_suspension',
              'Otra suspensión confirmada (recibo de ' || r.mes || '). Sigue suspendido.', v_quien);
      return null;
    end if;
    insert into public.conta_cliente_suspension (account_id, company_id, party_id, recibo_id, envio_id, deuda_cent, quien_id, quien_nombre)
    values (r.account_id, r.company_id, r.party_id, r.id, new.id, v_deuda, new.quien_id, new.quien_nombre) returning id into v_id;
    insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
    values (v_id, r.account_id, r.company_id, r.party_id, 'suspendido',
            'Servicio suspendido por impago. Debe ' || public._conta_euros(v_deuda) || '. Lo confirmó ' || v_quien || ' (recibo de ' || r.mes || ').', v_quien);
    perform public._conta_cliente_suspension_avisar(v_id,
      '🔴 ' || v_cliente || ' queda SUSPENDIDO por impago: debe ' || public._conta_euros(v_deuda) || '. Lo confirmó ' || v_quien || '.');
  exception when others then
    raise log 'SUS1 · la suspensión % no ha marcado al cliente: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_cliente_suspender_al_enviar() from public, anon, authenticated;

-- Levantar (solo dentro de las funciones de aquí).
create or replace function public._conta_cliente_levantar(p_suspension uuid, p_como text, p_quien_id uuid, p_quien text, p_motivo text)
returns boolean language plpgsql security definer set search_path = public as $$
declare s public.conta_cliente_suspension; v_cliente text; v_texto text;
begin
  update public.conta_cliente_suspension set levantada_at = now(), levantada_como = p_como, levantada_quien_id = p_quien_id,
         levantada_quien_nombre = p_quien, levantada_motivo = nullif(btrim(coalesce(p_motivo, '')), '')
   where id = p_suspension and levantada_at is null returning * into s;
  if s.id is null then return false; end if;
  v_cliente := public._conta_cliente_nombre(s.party_id);
  if p_como = 'pago' then
    insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
    values (s.id, s.account_id, s.company_id, s.party_id, 'reactivado', 'Reactivado: ha pagado todo lo vencido. Sumied levanta la suspensión solo.', 'Sumied');
    v_texto := '✅ ' || v_cliente || ' REACTIVADO: ha pagado todo lo vencido. Ya no está suspendido.';
  else
    insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
    values (s.id, s.account_id, s.company_id, s.party_id, 'levantada', 'Suspensión levantada a mano por ' || p_quien || '. Motivo: ' || btrim(p_motivo), p_quien);
    v_texto := '🟢 ' || v_cliente || ': suspensión levantada a mano por ' || p_quien || '. Motivo: ' || left(btrim(p_motivo), 300);
  end if;
  perform public._conta_cliente_suspension_avisar(s.id, v_texto);
  return true;
end $$;
revoke all on function public._conta_cliente_levantar(uuid, text, uuid, text, text) from public, anon, authenticated;

-- Disparador (la 1913 lo pone en conta_recibo_control): cuando cambia el estado de un recibo, si su cliente está suspendido
-- en esa empresa y ya no debe nada, se reactiva solo. Nunca hace fallar la lectura de GoCardless ni el banco.
create or replace function public._conta_cliente_reactivar_al_pagar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  begin
    select id into v_id from public.conta_cliente_suspension where company_id = new.company_id and party_id = new.party_id and levantada_at is null;
    if v_id is not null and public._conta_cliente_debe(new.company_id, new.party_id) = 0 then
      perform public._conta_cliente_levantar(v_id, 'pago', null, 'Sumied', null);
    end if;
  exception when others then
    raise log 'SUS1 · el recibo % no ha podido reactivar a su cliente: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_cliente_reactivar_al_pagar() from public, anon, authenticated;

-- ── 5 · Lo que llama la pantalla ─────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_cliente_puedo_levantar(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.company c where c.id = p_company and public.belongs_to_account(c.account_id)
     and (public.current_user_is_admin_of(c.account_id)
          or auth.uid() = any (coalesce((select a.levantan from public.conta_recobro_suspension_ajuste a where a.company_id = p_company), '{}'))))
$$;
revoke all on function public._conta_cliente_puedo_levantar(uuid) from public, anon, authenticated;

create or replace function public.conta_cliente_suspension_levantar(p_suspension uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.conta_cliente_suspension; v_quien text := public.conta_nombre_actor();
begin
  select * into s from public.conta_cliente_suspension where id = p_suspension for update;
  if s.id is null or not public.belongs_to_account(s.account_id) then raise exception 'Esa suspensión no está.' using errcode = 'P0002'; end if;
  if s.levantada_at is not null then raise exception 'Esta suspensión ya estaba levantada.' using errcode = '23505'; end if;
  if not public._conta_cliente_puedo_levantar(s.company_id) then
    raise exception 'No tienes el permiso «Levantar suspensión»: lo tienen los administradores y quien diga Ajustes › Pagos y TPV.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribe el motivo para levantar la suspensión.' using errcode = '22023'; end if;
  if length(p_motivo) > 500 then raise exception 'El motivo es demasiado largo (500 letras como mucho).' using errcode = '22023'; end if;
  perform public._conta_cliente_levantar(s.id, 'a_mano', auth.uid(), coalesce(v_quien, 'alguien del despacho'), p_motivo);
  return jsonb_build_object('suspension', s.id, 'cliente', public._conta_cliente_nombre(s.party_id),
    'avisadas', (select count(*) from public._conta_cliente_destinatarios(s.company_id, s.party_id)));
end $$;
revoke all on function public.conta_cliente_suspension_levantar(uuid, text) from public, anon;
grant execute on function public.conta_cliente_suspension_levantar(uuid, text) to authenticated;
comment on function public.conta_cliente_suspension_levantar(uuid, text) is
  'SUS1 · Levantar a mano la suspensión de un cliente, con motivo. Lo pueden hacer los administradores y las personas de «levantan» en el ajuste de la empresa. Avisa a los mismos que la suspensión.';

-- Los clientes suspendidos de la cuenta, para la lista, el buscador (Ctrl K) y la bandeja: lo que deben HOY, desde
-- cuándo y quién lo confirmó, sus fichas del CRM y si quien mira puede levantarla.
create or replace function public.conta_clientes_suspendidos(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no está.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'party_id', s.party_id, 'company_id', s.company_id, 'cliente', public._conta_cliente_nombre(s.party_id),
      'empresa', coalesce(nullif(btrim(c.trade_name), ''), c.legal_name),
      'deuda_cent', greatest(public._conta_cliente_debe(s.company_id, s.party_id), 0), 'deuda_al_suspender_cent', s.deuda_cent,
      'desde_at', s.desde_at, 'quien', s.quien_nombre, 'recibo_id', s.recibo_id,
      -- El recibo con el que se pide el pago hoy: el de referencia si debe; si no, el de la suspensión.
      'recibo_pago_id', coalesce((select r.id from public.conta_recibo_control r
         where r.company_id = s.company_id and r.party_id = s.party_id and r.estado <> 'anulado'
           and r.mes <= to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM')
         order by r.mes desc limit 1), s.recibo_id),
      'registros', coalesce((select jsonb_agg(x) from public._conta_cliente_registros(p_cuenta, s.party_id) x), '[]'::jsonb),
      'puedo_levantar', public._conta_cliente_puedo_levantar(s.company_id)) order by s.desde_at desc)
    from public.conta_cliente_suspension s join public.company c on c.id = s.company_id
    where s.account_id = p_cuenta and s.levantada_at is null), '[]'::jsonb);
end $$;
revoke all on function public.conta_clientes_suspendidos(uuid) from public, anon;
grant execute on function public.conta_clientes_suspendidos(uuid) to authenticated;

-- La línea de tiempo de un cliente: cada suspensión (viva o levantada) con sus eventos.
create or replace function public.conta_cliente_suspension_historial(p_cuenta uuid, p_party uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no está.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('tipo', e.tipo, 'texto', e.texto, 'quien', e.quien, 'cuando', e.cuando,
      'suspension_id', e.suspension_id) order by e.cuando desc, e.id)
    from public.conta_cliente_suspension_evento e where e.account_id = p_cuenta and e.party_id = p_party), '[]'::jsonb);
end $$;
revoke all on function public.conta_cliente_suspension_historial(uuid, uuid) from public, anon;
grant execute on function public.conta_cliente_suspension_historial(uuid, uuid) to authenticated;

-- El ajuste de una empresa, con la gente y los departamentos de su cuenta para elegir.
create or replace function public.conta_recobro_suspension_ajuste_leer(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_suspension_ajuste;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_suspension_ajuste where company_id = p_company;
  return jsonb_build_object(
    'avisar_responsables', coalesce(a.avisar_responsables, true), 'avisar_administradores', coalesce(a.avisar_administradores, true),
    'departamentos', to_jsonb(coalesce(a.departamentos, '{}')), 'personas', to_jsonb(coalesce(a.personas, '{}')),
    'canal_cobros', coalesce(a.canal_cobros, true), 'levantan', to_jsonb(coalesce(a.levantan, '{}')),
    'chat_id', a.chat_id, 'cambiado_at', a.cambiado_at, 'cambiado_nombre', a.cambiado_nombre,
    'puedo_cambiar', public.current_user_is_admin_of(v_cuenta),
    'gente', coalesce((select jsonb_agg(jsonb_build_object('user_id', up.user_id,
        'nombre', coalesce(public._conta_crm_persona_nombre(v_cuenta, up.user_id), 'Sin nombre'), 'admin', up.role = 'admin')
        order by coalesce(public._conta_crm_persona_nombre(v_cuenta, up.user_id), 'Sin nombre'))
      from public.user_profiles up where up.account_id = v_cuenta and up.active), '[]'::jsonb),
    'departamentos_cuenta', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'nombre', d.nombre) order by d.nombre)
      from public.conta_crm_departamento d where d.account_id = v_cuenta and d.borrado_at is null), '[]'::jsonb));
end $$;
revoke all on function public.conta_recobro_suspension_ajuste_leer(uuid) from public, anon;
grant execute on function public.conta_recobro_suspension_ajuste_leer(uuid) to authenticated;

create or replace function public.conta_recobro_suspension_ajuste_guardar(p_company uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_dep uuid[]; v_per uuid[]; v_lev uuid[];
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then raise exception 'Solo un administrador cambia a quién se avisa de un cliente suspendido.' using errcode = '42501'; end if;
  select coalesce(array_agg(x::uuid), '{}') into v_dep from jsonb_array_elements_text(coalesce(p_datos -> 'departamentos', '[]')) x;
  select coalesce(array_agg(x::uuid), '{}') into v_per from jsonb_array_elements_text(coalesce(p_datos -> 'personas', '[]')) x;
  select coalesce(array_agg(x::uuid), '{}') into v_lev from jsonb_array_elements_text(coalesce(p_datos -> 'levantan', '[]')) x;
  if exists (select 1 from unnest(v_dep) d where not exists (select 1 from public.conta_crm_departamento x where x.id = d and x.account_id = v_cuenta and x.borrado_at is null)) then
    raise exception 'Uno de los departamentos no es de esta cuenta.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_per || v_lev) u where not exists (select 1 from public.user_profiles x where x.user_id = u and x.account_id = v_cuenta and x.active)) then
    raise exception 'Una de las personas no está en esta cuenta.' using errcode = '22023';
  end if;
  insert into public.conta_recobro_suspension_ajuste as t (company_id, account_id, avisar_responsables, avisar_administradores, departamentos, personas,
                                                          canal_cobros, levantan, cambiado_at, cambiado_por, cambiado_nombre)
  values (p_company, v_cuenta, coalesce((p_datos ->> 'avisar_responsables')::boolean, true), coalesce((p_datos ->> 'avisar_administradores')::boolean, true),
          v_dep, v_per, coalesce((p_datos ->> 'canal_cobros')::boolean, true), v_lev, now(), auth.uid(), public.conta_nombre_actor())
  on conflict (company_id) do update set avisar_responsables = excluded.avisar_responsables, avisar_administradores = excluded.avisar_administradores,
    departamentos = excluded.departamentos, personas = excluded.personas, canal_cobros = excluded.canal_cobros, levantan = excluded.levantan,
    cambiado_at = excluded.cambiado_at, cambiado_por = excluded.cambiado_por, cambiado_nombre = excluded.cambiado_nombre;
  return public.conta_recobro_suspension_ajuste_leer(p_company);
end $$;
revoke all on function public.conta_recobro_suspension_ajuste_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_recobro_suspension_ajuste_guardar(uuid, jsonb) to authenticated;
