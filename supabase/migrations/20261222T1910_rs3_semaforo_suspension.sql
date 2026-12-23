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
  creado_at    timestamptz not null default now(),
  usado_at     timestamptz
);
create index if not exists conta_recobro_semaforo_motivo_recibo_idx on public.conta_recobro_semaforo_motivo (recibo_id, creado_at desc);
comment on table public.conta_recobro_semaforo_motivo is 'RS3 · Por qué se suspendió (o se intentó) con algo en rojo en el semáforo, quién y cuándo.';
alter table public.conta_recobro_semaforo_motivo enable row level security;
drop policy if exists conta_recobro_semaforo_motivo_leer on public.conta_recobro_semaforo_motivo;
create policy conta_recobro_semaforo_motivo_leer on public.conta_recobro_semaforo_motivo for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_semaforo_motivo from anon, authenticated;
grant select on public.conta_recobro_semaforo_motivo to authenticated;
grant all on public.conta_recobro_semaforo_motivo to service_role;

-- 3 · Lo que un cliente debe de verdad, línea a línea (solo lee) ---------------------------------------------------------------
-- Las líneas devueltas de sus recibos SIN pago según _conta_cuota_devuelta_pagada (el mismo sitio que usan los recibos): los
-- meses anteriores a diciembre siguen «devuelto» aunque estén pagados, y lo arrastrado se repite en cada mes.
create or replace function public._conta_recobro_deuda_viva(p_company uuid, p_party uuid)
returns table (gc_id text, cent int, fecha date, mandato text)
language sql stable security definer set search_path = public as $$
  select distinct on (l->>'id') l->>'id', (l->>'cent')::int, (l->>'fecha')::date, g.mandato_gc_id
    from public.conta_recibo_control x
   cross join lateral jsonb_array_elements(x.lineas) l
    left join public.conta_gc_cobro g on g.company_id = x.company_id and g.gc_id = l->>'id'
   where x.company_id = p_company and x.party_id = p_party and x.estado not in ('incobrable', 'anulado')
     and l->>'clase' in ('devuelto', 'sin_cargo') and l->>'pagado_el' is null
     and not exists (select 1 from public._conta_cuota_devuelta_pagada(p_company, l->>'id'))
   order by l->>'id'
$$;
revoke all on function public._conta_recobro_deuda_viva(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_deuda_viva(uuid, uuid) to service_role;

-- 3b · El semáforo de un recibo (solo lee) -------------------------------------------------------------------------------------
create or replace function public._conta_recobro_semaforo(p_recibo uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste;
  v_recibos uuid[]; v_desde date; v_cents bigint[]; v_fecha date; v_imp numeric; v_txt text; v_n int; v_ult int;
  v_recargo int; v_suma bigint; v_lineas int; v_mandatos text[]; v_ids text[]; v_leido timestamptz;
  v_c jsonb := '[]'::jsonb;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return null; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  select coalesce(array_agg(x.id), '{}') into v_recibos from public.conta_recibo_control x
   where x.company_id = r.company_id and x.party_id = r.party_id;
  if not (r.id = any(v_recibos)) then v_recibos := v_recibos || r.id; end if;
  v_recargo := public._conta_recargo_cent(r.company_id);
  select min(d.fecha), coalesce(sum(d.cent), 0), count(*), coalesce(array_agg(distinct d.mandato) filter (where d.mandato is not null), '{}'),
         coalesce(array_agg(d.gc_id), '{}'),
         coalesce(array_agg(d.cent::bigint), '{}') || coalesce(array_agg((d.cent + v_recargo)::bigint), '{}')
    into v_desde, v_suma, v_lineas, v_mandatos, v_ids, v_cents
    from public._conta_recobro_deuda_viva(r.company_id, r.party_id) d;
  v_desde := coalesce(v_desde, r.devuelto_el, (now() at time zone 'Europe/Madrid')::date - 30);
  -- Todo lo que se le ha podido pedir: cada cuota y el total, con y sin recargo, lo del aviso y lo de sus enlaces de pago.
  v_cents := coalesce(v_cents, '{}') || array[v_suma, v_suma + v_recargo * v_lineas, v_suma + v_recargo,
               public._conta_recobro_tope(r.id)::bigint,
               (coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0))::bigint,
               (coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0))::bigint]
          || coalesce((select array_agg(e.importe_cent::bigint) from public.conta_enlace_pago e where e.recibo_id = any(v_recibos) and e.importe_cent is not null), '{}');
  v_cents := array_remove(v_cents, 0::bigint);

  -- 3.1 · Dinero por el banco (en cualquier empresa de la cuenta) o por el TPV: suyo, o sin casar por lo que debe. Lo que ya
  -- está aplicado a otra cuota no cuenta.
  select b.fecha, b.importe,
         case when coalesce(b.decidido_party, b.party_id) = r.party_id and b.estado = 'por_confirmar' then 'un pago por confirmar que puede ser suyo'
              when coalesce(b.decidido_party, b.party_id) = r.party_id then 'un pago suyo'
              else 'un pago sin casar que puede ser suyo' end
         || case when b.company_id <> r.company_id then ' en ' || coalesce((select coalesce(nullif(btrim(o.trade_name), ''), o.legal_name) from public.company o where o.id = b.company_id), 'otra empresa') else '' end
    into v_fecha, v_imp, v_txt
    from public.conta_banco_cobro b
   where b.account_id = r.account_id and not coalesce(b.decidido_ninguno, false) and b.fecha >= v_desde
     and ((coalesce(b.decidido_party, b.party_id) = r.party_id and b.estado in ('casado', 'tarjeta', 'por_confirmar'))
       or (b.decidido_party is null and b.estado in ('sin_cliente', 'por_confirmar') and (round(b.importe * 100))::bigint = any(v_cents)))
     and (not exists (select 1 from public.conta_banco_cobro_recibo br where br.movement_id = b.movement_id)
       or exists (select 1 from public.conta_banco_cobro_recibo br where br.movement_id = b.movement_id and br.gc_id = any(v_ids)))
   order by b.fecha desc limit 1;
  if v_fecha is null then
    select (t.pagado_en at time zone 'Europe/Madrid')::date, t.importe, 'un pago suyo con tarjeta'
      into v_fecha, v_imp, v_txt
      from public.conta_banco_cobro_tarjeta t
     where t.account_id = r.account_id and t.party_id = r.party_id and t.estado in ('casado', 'por_confirmar')
       and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_desde
     order by t.pagado_en desc limit 1;
  end if;
  v_c := v_c || jsonb_build_object('clave', 'banco', 'ok', v_fecha is null, 'texto', case when v_fecha is null
    then 'Sin pagos suyos ni sin casar que puedan serlo'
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

  -- 3.3 · Un cargo de su deuda en camino o ya cobrado: el reintento (ya falló antes: conserva su causa o devuelto_el) o un cargo suelto nuevo del mismo
  -- mandato por lo que debe, caiga en el mes que caiga. La cuota normal de la suscripción no cuenta.
  v_txt := null;
  if exists (select 1 from public.conta_recibo_control x cross join lateral jsonb_array_elements(x.lineas) l
              join public.conta_gc_cobro g on g.company_id = x.company_id and g.gc_id = l->>'id'
              where x.id = any(v_recibos) and (g.devuelto_el is not null or g.causa is not null)
                and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted'))
     or exists (select 1 from public.conta_gc_cobro g where g.company_id = r.company_id and g.mandato_gc_id = any(v_mandatos)
                  and g.suscripcion_gc_id is null and (round(g.importe * 100))::bigint = any(v_cents)
                  and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted')) then
    v_txt := 'Hay un cargo de su deuda en camino en GoCardless';
  else
    select max(g.fecha) into v_fecha from public.conta_gc_cobro g
     where g.company_id = r.company_id and g.mandato_gc_id = any(v_mandatos) and g.suscripcion_gc_id is null and g.fecha >= v_desde
       and (round(g.importe * 100))::bigint = any(v_cents) and g.estado in ('confirmed', 'paid_out');
    if v_fecha is not null then v_txt := format('GoCardless le ha cobrado un cargo aparte por lo que debe el %s', to_char(v_fecha, 'DD/MM')); end if;
  end if;
  v_c := v_c || jsonb_build_object('clave', 'cargo', 'ok', v_txt is null, 'texto', coalesce(v_txt, 'Sin cargo de su deuda en camino'));

  -- 3.4 · Promesa de pago vigente (CRM).
  v_fecha := public._conta_recobro_promesa(r.account_id, r.party_id);
  v_c := v_c || jsonb_build_object('clave', 'promesa', 'ok', v_fecha is null, 'texto', case when v_fecha is null
    then 'Sin promesa de pago vigente' else format('Promete pagar el %s', to_char(v_fecha, 'DD/MM')) end);

  -- 3.5 · «Dice que ha pagado» (parada de un recibo aún vivo, confirmado o justificante en el CRM) o avisos en pausa.
  v_txt := null;
  if exists (select 1 from public.conta_recobro_parada p join public.conta_recibo_control o on o.id = p.recibo_id
              where p.recibo_id = any(v_recibos) and o.estado not in ('pagado', 'incobrable', 'anulado') and p.parada = 'dice_que_ha_pagado'
                and (p.at at time zone 'Europe/Madrid')::date >= v_desde)
     or exists (select 1 from public.conta_crm_cobranza_gestion g where g.account_id = r.account_id and g.party_id = r.party_id
                  and g.tipo in ('confirmado', 'justificante') and (g.creado_at at time zone 'Europe/Madrid')::date >= v_desde) then
    v_txt := 'Dice que ha pagado (apuntado en el recobro o en el CRM)';
  elsif exists (select 1 from public.conta_recobro_parada p join public.conta_recibo_control o on o.id = p.recibo_id
                 where p.recibo_id = any(v_recibos) and o.estado not in ('pagado', 'incobrable', 'anulado') and p.parada = 'pausado') then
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

  -- 3.7 · Lo que se ha mirado está al día: si GoCardless o el banco llevan más de 2 días sin leerse, un verde no vale.
  select least(c.ultima_lectura_at, c.banco_cruzado_at) into v_leido from public.conta_cobro_gocardless c where c.company_id = r.company_id;
  v_c := v_c || jsonb_build_object('clave', 'lectura', 'ok', v_leido is null or v_leido > now() - interval '48 hours', 'texto',
    case when v_leido is null or v_leido > now() - interval '48 hours' then 'GoCardless y el banco, al día'
         else format('GoCardless o el banco no se leen desde el %s: puede haber pagos que no se ven', to_char(v_leido at time zone 'Europe/Madrid', 'DD/MM')) end);

  -- 3.8 · Los avisos de antes de la suspensión salieron (Sumied no sabe si el correo rebotó).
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
create or replace function public.conta_recobro_semaforo_saltar(p_recibo uuid, p_motivo text)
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
          auth.uid(), public.conta_nombre_actor());
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.conta_recobro_semaforo_saltar(uuid, text) from public, anon;
grant execute on function public.conta_recobro_semaforo_saltar(uuid, text) to authenticated;

-- 5 · El freno: con el semáforo encendido y algo en rojo, no se apunta la suspensión sin un motivo de la última hora ------------
create or replace function public._conta_recobro_suspension_semaforo()
returns trigger language plpgsql security definer set search_path = public as $$
declare s jsonb; v_claves text[]; v_motivo uuid;
begin
  if not exists (select 1 from public.conta_recobro_ajuste a where a.company_id = new.company_id and coalesce(a.semaforo_suspension, false)) then
    return new;
  end if;
  s := public._conta_recobro_semaforo(new.recibo_id);
  if coalesce((s->>'rojos')::int, 0) = 0 then return new; end if;
  select array_agg(k->>'clave') into v_claves from jsonb_array_elements(s->'revisado') k where not (k->>'ok')::boolean;
  -- El motivo vale para UN envío, de quien lo escribió, en la última hora y para lo que entonces estaba en rojo.
  select m.id into v_motivo from public.conta_recobro_semaforo_motivo m
   where m.recibo_id = new.recibo_id and m.usado_at is null and m.creado_at > now() - interval '1 hour'
     and m.quien_id is not distinct from auth.uid()
     and v_claves <@ array(select j->>'clave' from jsonb_array_elements(m.rojos) j)
   order by m.creado_at desc limit 1;
  if v_motivo is not null then
    update public.conta_recobro_semaforo_motivo set usado_at = now() where id = v_motivo;
    return new;
  end if;
  raise exception 'No ha salido la suspensión. El semáforo tiene esto en rojo: %. Revísalo en Facturación › Recibos y cobros › «Revisar y enviar», donde se puede escribir el motivo.',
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
  with c as (  -- Un recibo por cliente (el más reciente que se puede reclamar), solo de quien aún debe algo de hace 3 días o más.
    select distinct on (x.party_id) x.id, x.party_id, x.account_id, d.desde
      from public.conta_recibo_control x
     cross join lateral (select min(v.fecha) desde from public._conta_recobro_deuda_viva(x.company_id, x.party_id) v) d
     where x.company_id = p_company and x.estado = 'devuelto' and d.desde <= v_hoy - 3
     order by x.party_id, x.mes desc
  )
  select c.id, coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), 'Cliente sin nombre'), c.desde,
         public._conta_recobro_tope(c.id)::integer
    from c
    left join public.party p on p.id = c.party_id left join public.customer_fiscal f on f.party_id = c.party_id
   where not exists (select 1 from public.conta_recibo_control o join public.conta_recobro_aviso v on v.recibo_id = o.id and v.estado = 'enviado'
                      where o.company_id = p_company and o.party_id = c.party_id and (v.creado_at at time zone 'Europe/Madrid')::date >= c.desde)
     and not exists (select 1 from public.conta_recobro_parada x join public.conta_recibo_control o on o.id = x.recibo_id
                      where o.company_id = p_company and o.party_id = c.party_id and o.estado not in ('pagado', 'incobrable', 'anulado'))
     and not exists (select 1 from public.conta_crm_cobranza_gestion g where g.account_id = c.account_id and g.party_id = c.party_id
                      and (g.creado_at at time zone 'Europe/Madrid')::date >= c.desde)
     and not exists (select 1 from public.conta_recobro_suspension s join public.conta_recibo_control o on o.id = s.recibo_id
                      where o.company_id = p_company and o.party_id = c.party_id and s.estado = 'enviado')
     and public._conta_recobro_promesa(c.account_id, c.party_id) is null
     and public._conta_recobro_tope(c.id) > 0
   order by 3, 2;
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
