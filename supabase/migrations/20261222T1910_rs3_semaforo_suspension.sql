-- supabase/migrations/20261222T1910_rs3_semaforo_suspension.sql
-- cambia: public.conta_recobro_suspension · prueba: supabase/staging/sql/20261222_rs3_semaforo_suspension_prueba.sql
--
-- RS3 · Sistema de recobro (Julio, 19/12, «OK» al plan): SEMÁFORO ANTES DE SUSPENDER. Antes de suspender a un cliente, una sola
-- función revisa lo que puede estar en camino: transferencia sin casar o pago ya entrado, pago a medias en el enlace, cargo vuelto
-- a pasar, promesa, «dice que ha pagado» o pausa, duda, queja o plazos pedidos, y si salieron los avisos. Con algo en rojo, la
-- suspensión no sale sin escribir el motivo (lo frena un disparador en conta_recobro_suspension: vale para cualquier camino).
-- Además, «sin recorrido»: devueltos sin aviso ni gestión, para que salgan en «Hoy toca».
-- APAGADO DE SERIE por empresa (conta_recobro_ajuste.semaforo_suspension; solo un administrador): sin encender, todo igual.
-- SOLO AÑADE: ninguna función de antes cambia, ninguna fila cambia, nada se manda.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1910_rs3_semaforo_suspension.down.sql

-- 1 · El interruptor, por empresa ----------------------------------------------------------------------------------------------
alter table public.conta_recobro_ajuste add column if not exists semaforo_suspension boolean;
alter table public.conta_recobro_ajuste add column if not exists semaforo_suspension_at timestamptz;
alter table public.conta_recobro_ajuste add column if not exists semaforo_suspension_por text;
comment on column public.conta_recobro_ajuste.semaforo_suspension is
  'RS3 · Antes de suspender se mira si hay algo en camino; con algo en rojo hace falta un motivo. Null o false: apagado (de serie).';

-- 2 · El motivo con el que alguien suspende a pesar de algo en rojo -------------------------------------------------------------
create table if not exists public.conta_recobro_semaforo_motivo (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.accounts(id) on delete cascade,
  company_id   uuid not null references public.company(id) on delete cascade,
  recibo_id    uuid not null references public.conta_recibo_control(id) on delete cascade,
  motivo       text not null check (length(btrim(motivo)) between 5 and 500),
  rojos        jsonb not null default '[]'::jsonb,
  quien_id     uuid,
  quien_nombre text,
  creado_at    timestamptz not null default now()
);
create index if not exists conta_recobro_semaforo_motivo_recibo_idx on public.conta_recobro_semaforo_motivo (recibo_id, creado_at desc);
comment on table public.conta_recobro_semaforo_motivo is 'RS3 · Por qué se suspendió (o se intentó) con algo en rojo en el semáforo, quién y cuándo.';
alter table public.conta_recobro_semaforo_motivo enable row level security;
drop policy if exists conta_recobro_semaforo_motivo_leer on public.conta_recobro_semaforo_motivo;
create policy conta_recobro_semaforo_motivo_leer on public.conta_recobro_semaforo_motivo for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_semaforo_motivo from anon, authenticated;
grant select on public.conta_recobro_semaforo_motivo to authenticated;
grant all on public.conta_recobro_semaforo_motivo to service_role;

-- 3 · El semáforo de un recibo (solo lee) --------------------------------------------------------------------------------------
create or replace function public._conta_recobro_semaforo(p_recibo uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste;
  v_recibos uuid[]; v_desde date; v_cents bigint[]; v_fecha date; v_imp numeric; v_txt text; v_n int; v_ult int;
  v_c jsonb := '[]'::jsonb;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return null; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  select coalesce(array_agg(x.id), '{}') into v_recibos from public.conta_recibo_control x
   where x.company_id = r.company_id and x.party_id = r.party_id;
  if not (r.id = any(v_recibos)) then v_recibos := v_recibos || r.id; end if;
  -- Desde cuándo se mira: la devolución más antigua del cliente que aún se le debe.
  select min(x.devuelto_el) into v_desde from public.conta_recibo_control x
   where x.id = any(v_recibos) and x.estado not in ('pagado', 'incobrable');
  v_desde := coalesce(v_desde, r.devuelto_el, (now() at time zone 'Europe/Madrid')::date - 30);

  -- 3.1 · Dinero por el banco: suyo (casado, tarjeta, por confirmar) o sin casar por el importe de lo que debe.
  v_cents := array[public._conta_recobro_tope(r.id)::bigint,
                   (coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0))::bigint,
                   (coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0))::bigint];
  select b.fecha, b.importe,
         case when coalesce(b.decidido_party, b.party_id) = r.party_id and b.estado = 'por_confirmar' then 'un pago por confirmar que puede ser suyo'
              when coalesce(b.decidido_party, b.party_id) = r.party_id then 'un pago suyo'
              else 'una transferencia sin casar que puede ser suya' end
    into v_fecha, v_imp, v_txt
    from public.conta_banco_cobro b
   where b.company_id = r.company_id and not coalesce(b.decidido_ninguno, false) and b.fecha >= v_desde
     and ((coalesce(b.decidido_party, b.party_id) = r.party_id and b.estado in ('casado', 'tarjeta', 'por_confirmar'))
       or (b.decidido_party is null and b.estado = 'sin_cliente' and (round(b.importe * 100))::bigint = any(v_cents)))
   order by b.fecha desc limit 1;
  v_c := v_c || jsonb_build_object('clave', 'banco', 'ok', v_fecha is null, 'texto', case when v_fecha is null
    then 'Sin transferencias suyas ni sin casar que puedan serlo'
    else format('Hay %s: %s € del %s', v_txt, replace(to_char(v_imp, 'FM999999990.00'), '.', ','), to_char(v_fecha, 'DD/MM')) end);

  -- 3.2 · El enlace de pago: pagado desde la devolución, o empezado hace menos de 3 días y sin acabar.
  select max((e.pagado_at at time zone 'Europe/Madrid')::date) into v_fecha from public.conta_enlace_pago e
   where e.company_id = r.company_id and e.recibo_id = any(v_recibos) and e.pagado_at is not null and (e.pagado_at at time zone 'Europe/Madrid')::date >= v_desde;
  if v_fecha is not null then v_txt := format('Ha pagado con el enlace el %s', to_char(v_fecha, 'DD/MM'));
  elsif exists (select 1 from public.conta_enlace_pago e where e.company_id = r.company_id and e.recibo_id = any(v_recibos) and e.status = 'abierto'
                  and ((e.sesion is not null and e.abierto_at > now() - interval '3 days')
                    or exists (select 1 from public.conta_enlace_pago_intento i where i.enlace_id = e.id and i.created_at > now() - interval '3 days'))) then
    v_txt := 'Tiene un pago empezado en el enlace y sin acabar (últimos 3 días)';
  else v_txt := null; end if;
  v_c := v_c || jsonb_build_object('clave', 'enlace', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'Sin pago a medias en el enlace'));

  -- 3.3 · Un cargo de su deuda vuelto a pasar y todavía en camino (o cobrado desde la devolución).
  v_txt := null;
  if exists (select 1 from public.conta_recibo_control x, jsonb_array_elements(x.lineas) l, public.conta_gc_cobro g
              where x.id = any(v_recibos) and (x.id = r.id or x.devuelto_el is not null) and l->>'via' = 'gocardless'
                and g.company_id = x.company_id and g.gc_id = l->>'id'
                and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted')) then
    v_txt := 'Hay un cargo de su deuda en camino en GoCardless';
  else
    select max(x.cobrado_el) into v_fecha from public.conta_recibo_control x
     where x.id = any(v_recibos) and coalesce(x.cobrado_cent, 0) > 0 and x.cobrado_el >= v_desde;
    if v_fecha is not null then v_txt := format('GoCardless le ha cobrado algo el %s', to_char(v_fecha, 'DD/MM')); end if;
  end if;
  v_c := v_c || jsonb_build_object('clave', 'cargo', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'Sin cargo vuelto a pasar en camino'));

  -- 3.4 · Promesa de pago vigente (CRM).
  v_fecha := public._conta_recobro_promesa(r.account_id, r.party_id);
  v_c := v_c || jsonb_build_object('clave', 'promesa', 'ok', v_fecha is null, 'texto', case when v_fecha is null
    then 'Sin promesa de pago vigente' else format('Promete pagar el %s', to_char(v_fecha, 'DD/MM')) end);

  -- 3.5 · «Dice que ha pagado» (parada, confirmado o justificante en el CRM) o avisos en pausa.
  v_txt := null;
  if exists (select 1 from public.conta_recobro_parada p where p.recibo_id = any(v_recibos) and p.parada = 'dice_que_ha_pagado')
     or exists (select 1 from public.conta_crm_cobranza_gestion g where g.account_id = r.account_id and g.party_id = r.party_id
                  and g.tipo in ('confirmado', 'justificante') and (g.creado_at at time zone 'Europe/Madrid')::date >= v_desde) then
    v_txt := 'Dice que ha pagado (apuntado en el recobro o en el CRM)';
  elsif exists (select 1 from public.conta_recobro_parada p where p.recibo_id = any(v_recibos)) then
    v_txt := 'Sus avisos están en pausa';
  end if;
  v_c := v_c || jsonb_build_object('clave', 'pagado', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'No ha dicho que haya pagado'));

  -- 3.6 · Duda, queja o plazos pedidos: reclamado al banco (RS1) o apuntado en la llamada guiada (RS2).
  v_txt := null;
  if public._conta_recobro_camino_de(r.id) = 'reclamado' then
    v_txt := 'Lo reclamó a su banco o canceló la domiciliación';
  else
    select case when g.nota like 'Llamada guiada · Duda o queja%' then 'Tiene una duda o queja apuntada el ' else 'Pidió pagar en dos veces el ' end
           || to_char(g.creado_at at time zone 'Europe/Madrid', 'DD/MM')
      into v_txt from public.conta_crm_cobranza_gestion g
     where g.account_id = r.account_id and g.party_id = r.party_id and (g.creado_at at time zone 'Europe/Madrid')::date >= v_desde
       and (g.nota like 'Llamada guiada · Duda o queja%' or g.nota like 'Llamada guiada · Quiere pagar en dos veces%')
     order by g.creado_at desc limit 1;
  end if;
  v_c := v_c || jsonb_build_object('clave', 'queja', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'Sin duda, queja ni plazos pedidos'));

  -- 3.7 · Los avisos de antes de la suspensión salieron (Sumied no sabe si el correo rebotó).
  v_ult := greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0);
  select count(*) into v_n from public.conta_recobro_aviso v where v.recibo_id = r.id and v.estado = 'enviado';
  v_c := v_c || jsonb_build_object('clave', 'avisos', 'ok', v_n >= v_ult, 'texto', case when v_n >= v_ult
    then format('Los %s avisos salieron', v_ult) else format('Solo han salido %s de %s avisos', v_n, v_ult) end);

  return jsonb_build_object('encendido', coalesce(a.semaforo_suspension, false),
    'rojos', (select count(*) from jsonb_array_elements(v_c) k where not (k->>'ok')::boolean), 'revisado', v_c);
end $$;
revoke all on function public._conta_recobro_semaforo(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_semaforo(uuid) to service_role;

create or replace function public.conta_recobro_semaforo(p_recibo uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.conta_recibo_control where id = p_recibo;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  return public._conta_recobro_semaforo(p_recibo);
end $$;
revoke all on function public.conta_recobro_semaforo(uuid) from public, anon;
grant execute on function public.conta_recobro_semaforo(uuid) to authenticated;

-- 4 · Escribir el motivo (quien puede mandar la suspensión: administrador o encargado) ----------------------------------------
create or replace function public.conta_recobro_semaforo_saltar(p_recibo uuid, p_motivo text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_motivo text := btrim(coalesce(p_motivo, '')); s jsonb;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then
    raise exception 'Solo un administrador o un encargado suspende a un cliente.' using errcode = '42501';
  end if;
  if length(v_motivo) < 5 then raise exception 'Escribe por qué se suspende a pesar de lo que hay en rojo.' using errcode = '22023'; end if;
  s := public._conta_recobro_semaforo(p_recibo);
  insert into public.conta_recobro_semaforo_motivo (account_id, company_id, recibo_id, motivo, rojos, quien_id, quien_nombre)
  values (r.account_id, r.company_id, r.id, left(v_motivo, 500),
          coalesce((select jsonb_agg(k) from jsonb_array_elements(s->'revisado') k where not (k->>'ok')::boolean), '[]'::jsonb),
          auth.uid(), coalesce(p_quien_nombre, public.conta_nombre_actor()));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.conta_recobro_semaforo_saltar(uuid, text, text) from public, anon;
grant execute on function public.conta_recobro_semaforo_saltar(uuid, text, text) to authenticated;

-- 5 · El freno: con el semáforo encendido y algo en rojo, no se apunta la suspensión sin un motivo de la última hora ------------
create or replace function public._conta_recobro_suspension_semaforo()
returns trigger language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  if not exists (select 1 from public.conta_recobro_ajuste a where a.company_id = new.company_id and coalesce(a.semaforo_suspension, false)) then
    return new;
  end if;
  s := public._conta_recobro_semaforo(new.recibo_id);
  if coalesce((s->>'rojos')::int, 0) = 0 then return new; end if;
  if exists (select 1 from public.conta_recobro_semaforo_motivo m where m.recibo_id = new.recibo_id and m.creado_at > now() - interval '1 hour') then
    return new;
  end if;
  raise exception 'No ha salido la suspensión. El semáforo tiene esto en rojo: %. Revísalo o escribe el motivo para suspender igualmente.',
    (select string_agg(k->>'texto', '; ') from jsonb_array_elements(s->'revisado') k where not (k->>'ok')::boolean) using errcode = '23514';
end $$;
revoke all on function public._conta_recobro_suspension_semaforo() from public, anon, authenticated;
drop trigger if exists conta_recobro_suspension_semaforo on public.conta_recobro_suspension;
create trigger conta_recobro_suspension_semaforo before insert on public.conta_recobro_suspension
  for each row execute function public._conta_recobro_suspension_semaforo();

-- 6 · «Sin recorrido»: devueltos hace 3 días o más sin aviso, gestión, parada, promesa ni suspensión (vacío con el ajuste apagado) -
create or replace function public.conta_recobro_sin_recorrido(p_company uuid)
returns table (recibo_id uuid, cliente text, devuelto_el date, debe_cent integer)
language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select c.account_id into v_cuenta from public.company c where c.id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.conta_recobro_ajuste a where a.company_id = p_company and coalesce(a.semaforo_suspension, false)) then return; end if;
  return query
  select r.id, coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), 'Cliente sin nombre'), r.devuelto_el,
         public._conta_recobro_tope(r.id)::integer
    from public.conta_recibo_control r
    left join public.party p on p.id = r.party_id left join public.customer_fiscal f on f.party_id = r.party_id
   where r.company_id = p_company and r.estado = 'devuelto' and r.devuelto_el <= v_hoy - 3
     and not exists (select 1 from public.conta_recibo_control o join public.conta_recobro_aviso v on v.recibo_id = o.id and v.estado = 'enviado'
                      where o.company_id = r.company_id and o.party_id = r.party_id and (o.id = r.id or v.creado_at >= r.devuelto_el))
     and not exists (select 1 from public.conta_recobro_parada x join public.conta_recibo_control o on o.id = x.recibo_id
                      where o.company_id = r.company_id and o.party_id = r.party_id)
     and not exists (select 1 from public.conta_crm_cobranza_gestion g where g.account_id = r.account_id and g.party_id = r.party_id
                      and (g.creado_at at time zone 'Europe/Madrid')::date >= r.devuelto_el)
     and not exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = r.id and s.estado = 'enviado')
     and public._conta_recobro_promesa(r.account_id, r.party_id) is null
     and public._conta_recobro_tope(r.id) > 0
   order by r.devuelto_el, 2;
end $$;
revoke all on function public.conta_recobro_sin_recorrido(uuid) from public, anon;
grant execute on function public.conta_recobro_sin_recorrido(uuid) to authenticated;

-- 7 · Encender o apagar (solo un administrador) y leer el estado ----------------------------------------------------------------
create or replace function public.conta_recobro_semaforo_ajuste(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga el semáforo.' using errcode = '42501';
  end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, semaforo_suspension, semaforo_suspension_at, semaforo_suspension_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set semaforo_suspension = excluded.semaforo_suspension, semaforo_suspension_at = now(),
                                         semaforo_suspension_por = v_quien, cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('semaforo_suspension', coalesce(p_encendido, false),
    'frase', case when p_encendido
      then 'Encendido: antes de suspender se revisa lo que puede estar en camino; con algo en rojo hay que escribir el motivo.'
      else 'Apagado: la suspensión funciona como siempre.' end);
end $$;
revoke all on function public.conta_recobro_semaforo_ajuste(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recobro_semaforo_ajuste(uuid, boolean, text) to authenticated;

create or replace function public.conta_recobro_semaforo_estado(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  return jsonb_build_object('encendido', coalesce(a.semaforo_suspension, false), 'cambiado_at', a.semaforo_suspension_at, 'cambiado_por', a.semaforo_suspension_por);
end $$;
revoke all on function public.conta_recobro_semaforo_estado(uuid) from public, anon;
grant execute on function public.conta_recobro_semaforo_estado(uuid) to authenticated;
