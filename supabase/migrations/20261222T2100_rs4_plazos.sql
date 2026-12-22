-- supabase/migrations/20261222T2100_rs4_plazos.sql
-- cambia: public._conta_recobro_auto_motivo · prueba: supabase/staging/sql/20261222_rs4_plazos_prueba.sql
-- cambia: public._conta_recibo_devuelto_opciones · prueba: supabase/staging/sql/20261222_rs4_plazos_prueba.sql
-- cambia: public.conta_recobro_aviso · prueba: supabase/staging/sql/20261222_rs4_plazos_prueba.sql
-- cambia: public.conta_recobro_suspension · prueba: supabase/staging/sql/20261222_rs4_plazos_prueba.sql
-- cambia: public.conta_enlace_pago · prueba: supabase/staging/sql/20261222_rs4_plazos_prueba.sql
-- cambia: public._conta_portal_devueltos · prueba: supabase/staging/sql/20261222_rs4_plazos_prueba.sql
-- cambia: public.conta_portal_avisos_pendientes · prueba: supabase/staging/sql/20261222_rs4_plazos_prueba.sql
--
-- RS4 · Sistema de recobro (Julio, 19/12, «OK» al plan): PAGO A PLAZOS. Una persona del despacho parte lo que un cliente debe en 2 o 3
-- pagos (mínimo 30 €, 1 plan por cliente al año; límites por empresa). Mientras se cumple, no salen avisos ni suspensión ni se vuelve a
-- pasar el cargo entero. Un plazo incumplido (3 días de margen) reanuda el recobro donde estaba, con sus avisos ya contados.
-- Sumied NO cobra ni manda nada: cada plazo se apunta a mano o se reconoce en el banco, el TPV o el enlace por su importe exacto.
-- APAGADO DE SERIE por empresa (conta_recobro_ajuste.plazos; solo un administrador): sin encender no se puede dar ningún plan y, sin
-- planes, las dos funciones que cambian y los dos disparadores dan exactamente lo mismo que antes.
--   CAMBIAN en caliente, misma firma, con respaldo (un bloque más): _conta_recobro_auto_motivo, _conta_recibo_devuelto_opciones,
--   _conta_portal_devueltos y conta_portal_avisos_pendientes.
-- Ninguna fila cambia. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261222T2100_rs4_plazos.down.sql

-- 1 · El interruptor y los límites, por empresa --------------------------------------------------------------------------------
alter table public.conta_recobro_ajuste add column if not exists plazos boolean;
alter table public.conta_recobro_ajuste add column if not exists plazos_max smallint;
alter table public.conta_recobro_ajuste add column if not exists plazos_min_cent integer;
alter table public.conta_recobro_ajuste add column if not exists plazos_al_anio smallint;
alter table public.conta_recobro_ajuste add column if not exists plazos_at timestamptz;
alter table public.conta_recobro_ajuste add column if not exists plazos_por text;
comment on column public.conta_recobro_ajuste.plazos is 'RS4 · Se puede dar a un cliente pago a plazos. Null o false: apagado (de serie).';

-- 2 · El plan y lo que se apunta a mano ----------------------------------------------------------------------------------------
create table if not exists public.conta_recobro_plan (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  party_id       uuid not null references public.party(id) on delete cascade,
  recibo_id      uuid not null references public.conta_recibo_control(id) on delete cascade,
  total_cent     integer not null check (total_cent > 0),
  plazos         jsonb not null,          -- [{"fecha": "2027-01-07", "cent": 4370}, …] en orden
  gc_ids         text[] not null default '{}',  -- las cuotas de GoCardless que se debían al darlo
  nota           text check (nota is null or length(nota) <= 500),
  creado_por_id  uuid,
  creado_por     text,
  creado_at      timestamptz not null default now(),
  cerrado_at     timestamptz,
  cerrado_por    text,
  cerrado_motivo text,
  cerrado_ajeno  boolean not null default false  -- quien cerró dijo que el dinero visto no era de este plan
);
create index if not exists conta_recobro_plan_cliente_idx on public.conta_recobro_plan (company_id, party_id, creado_at desc);
comment on table public.conta_recobro_plan is 'RS4 · Pago a plazos de lo que debe un cliente. No cobra nada: pausa el recobro mientras se cumple.';

create table if not exists public.conta_recobro_plan_pago (
  id         uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  plan_id    uuid not null references public.conta_recobro_plan(id) on delete cascade,
  cent       integer not null check (cent > 0),
  fecha      date not null,
  quien_id   uuid,
  quien      text,
  creado_at  timestamptz not null default now()
);
create index if not exists conta_recobro_plan_pago_plan_idx on public.conta_recobro_plan_pago (plan_id);
comment on table public.conta_recobro_plan_pago is 'RS4 · Pagos de un plan apuntados a mano. Es seguimiento del plan: no apunta ningún cobro ni asiento.';

alter table public.conta_recobro_plan enable row level security;
alter table public.conta_recobro_plan_pago enable row level security;
drop policy if exists conta_recobro_plan_leer on public.conta_recobro_plan;
create policy conta_recobro_plan_leer on public.conta_recobro_plan for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_recobro_plan_pago_leer on public.conta_recobro_plan_pago;
create policy conta_recobro_plan_pago_leer on public.conta_recobro_plan_pago for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_plan, public.conta_recobro_plan_pago from anon, authenticated;
grant select on public.conta_recobro_plan, public.conta_recobro_plan_pago to authenticated;
grant all on public.conta_recobro_plan, public.conta_recobro_plan_pago to service_role;

-- 3 · Cómo va un plan (solo lee; no hay estado guardado que se quede viejo) -----------------------------------------------------
-- Cubierto es SOLO lo apuntado a mano: nada se atribuye por el importe (dos pagos iguales, un enlace que también es TPV o la cuota
-- de otra empresa se contarían mal). El dinero suyo que entra por enlace, banco o TPV se lista como «entradas»: no cubre, pero frena.
-- «saldado» es cuando las cuotas del plan dejan de deberse (cobro registrado por el camino de siempre): solo eso libera del todo.
create or replace function public._conta_recobro_plan_como_va(p_plan uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p public.conta_recobro_plan; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_desde date;
  v_cubierto bigint; v_acum bigint := 0; v_fallado boolean := false; v_estado text; v_lista jsonb := '[]'::jsonb;
  v_saldada boolean; v_pagos jsonb; v_entradas jsonb; x record;
begin
  select * into p from public.conta_recobro_plan where id = p_plan;
  if p.id is null then return null; end if;
  v_desde := (p.creado_at at time zone 'Europe/Madrid')::date;
  select coalesce(sum(g.cent), 0), coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'cent', g.cent, 'fecha', g.fecha) order by g.fecha, g.creado_at), '[]'::jsonb)
    into v_cubierto, v_pagos from public.conta_recobro_plan_pago g where g.plan_id = p.id;

  select coalesce(jsonb_agg(jsonb_build_object('fecha', z.fecha, 'cent', z.cent, 'via', z.via) order by z.fecha), '[]'::jsonb) into v_entradas from (
    select (e.pagado_at at time zone 'Europe/Madrid')::date as fecha, e.importe_cent::int as cent, 'enlace de pago'::text as via
      from public.conta_enlace_pago e join public.conta_recibo_control r on r.id = e.recibo_id
     where e.company_id = p.company_id and r.party_id = p.party_id and e.pagado_at >= p.creado_at
    union all
    select b.fecha, (round(b.importe * 100))::int, 'banco' from public.conta_banco_cobro b
     where b.account_id = p.account_id and coalesce(b.decidido_party, b.party_id) = p.party_id and not coalesce(b.decidido_ninguno, false)
       and b.estado in ('casado', 'tarjeta', 'por_confirmar') and b.fecha >= v_desde
       and (not exists (select 1 from public.conta_banco_cobro_recibo br where br.movement_id = b.movement_id)
         or exists (select 1 from public.conta_banco_cobro_recibo br where br.movement_id = b.movement_id and br.gc_id = any(p.gc_ids)))
    union all
    select (c.pagado_en at time zone 'Europe/Madrid')::date, (round(c.importe * 100))::int, 'tarjeta' from public.conta_banco_cobro_tarjeta c
     where c.account_id = p.account_id and c.party_id = p.party_id and c.estado in ('casado', 'por_confirmar') and c.pagado_en >= p.creado_at
  ) z;

  v_saldada := cardinality(p.gc_ids) > 0
    and not exists (select 1 from public._conta_recobro_deuda_viva(p.company_id, p.party_id) d where d.gc_id = any(p.gc_ids));

  for x in select (j->>'fecha')::date fecha, (j->>'cent')::int cent from jsonb_array_elements(p.plazos) with ordinality k(j, o) order by o loop
    v_acum := v_acum + x.cent;
    if x.fecha + 3 < v_hoy and v_cubierto < v_acum then v_fallado := true; end if;
    v_lista := v_lista || jsonb_build_object('fecha', x.fecha, 'cent', x.cent, 'cubierto', v_saldada or v_cubierto >= v_acum);
  end loop;
  v_estado := case
    when v_saldada then 'saldado'
    when p.cerrado_at is not null then 'cerrado'
    when v_cubierto >= p.total_cent then 'pagado'
    when v_fallado then 'fallado'
    else 'al_dia' end;
  return jsonb_build_object('id', p.id, 'recibo_id', p.recibo_id, 'party_id', p.party_id, 'estado', v_estado, 'total_cent', p.total_cent,
    'cubierto_cent', least(v_cubierto, p.total_cent)::int, 'plazos', v_lista, 'pagos', v_pagos, 'entradas', v_entradas,
    'nota', p.nota, 'creado_por', p.creado_por, 'creado_el', v_desde, 'cerrado_motivo', p.cerrado_motivo,
    'cerrado_el', (p.cerrado_at at time zone 'Europe/Madrid')::date, 'ajeno', p.cerrado_ajeno);
end $$;
revoke all on function public._conta_recobro_plan_como_va(uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_plan_como_va(uuid) to service_role;

-- 4 · El freno: la frase por la que no se reclama ni se cobra nada a este cliente, o null. Sin planes, siempre null. --------------
-- Sumied no sabe cobrar «lo que falta» de una cuota: mientras haya un pago a cuenta sin registrar, no pide el importe entero.
create or replace function public._conta_recobro_plan_freno(p_company uuid, p_party uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare x record; s jsonb; v_estado text; v_cubierto int;
begin
  for x in select id from public.conta_recobro_plan where company_id = p_company and party_id = p_party order by creado_at desc loop
    s := public._conta_recobro_plan_como_va(x.id);
    v_estado := s->>'estado'; v_cubierto := (s->>'cubierto_cent')::int;
    if v_estado = 'saldado' then continue; end if;
    if v_estado = 'al_dia' then return 'Tiene un plan de pagos al día: el recobro espera mientras lo cumpla.'; end if;
    if v_estado = 'pagado' then
      return 'Ha pagado el plan entero: registra el cobro (Cobrado por otra vía); hasta entonces no se le reclama.';
    end if;
    if v_cubierto > 0 then
      return format('Ha pagado %s € de %s € de un plan: no se reclama el importe entero. Registra el cobro; lo que falte lo lleva una persona.',
        replace(to_char(v_cubierto / 100.0, 'FM999999990.00'), '.', ','), replace(to_char((s->>'total_cent')::int / 100.0, 'FM999999990.00'), '.', ','));
    end if;
    if v_estado = 'fallado' and jsonb_array_length(s->'entradas') > 0 then
      return 'Incumplió el plan, pero ha entrado dinero suyo: apúntalo en el plan o regístralo antes de reclamar.';
    end if;
    -- Cerrado sin ver dinero que luego resulta ser de antes del cierre (el banco se leyó después).
    if v_estado = 'cerrado' and not (s->>'ajeno')::boolean
       and exists (select 1 from jsonb_array_elements(s->'entradas') e where (e->>'fecha')::date <= (s->>'cerrado_el')::date) then
      return 'Se cerró un plan y había entrado dinero suyo: apúntalo, o confirma al cerrar que no es del plan.';
    end if;
  end loop;
  return null;
end $$;
revoke all on function public._conta_recobro_plan_freno(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_recobro_plan_freno(uuid, uuid) to service_role;

-- 5 · Ni aviso ni suspensión salen con el freno puesto, por el camino que sea (también a mano) -----------------------------------
create or replace function public._conta_recobro_envio_plazos()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_freno text;
begin
  select public._conta_recobro_plan_freno(r.company_id, r.party_id) into v_freno from public.conta_recibo_control r where r.id = new.recibo_id;
  if v_freno is not null then raise exception 'No ha salido nada. %', v_freno using errcode = '23514'; end if;
  return new;
end $$;
revoke all on function public._conta_recobro_envio_plazos() from public, anon, authenticated;
drop trigger if exists conta_recobro_aviso_plazos on public.conta_recobro_aviso;
create trigger conta_recobro_aviso_plazos before insert on public.conta_recobro_aviso
  for each row execute function public._conta_recobro_envio_plazos();
drop trigger if exists conta_recobro_suspension_plazos on public.conta_recobro_suspension;
create trigger conta_recobro_suspension_plazos before insert on public.conta_recobro_suspension
  for each row execute function public._conta_recobro_envio_plazos();

-- Tampoco se prepara un enlace de pago por el importe entero.
create or replace function public._conta_recobro_enlace_plazos()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_freno text;
begin
  if new.recibo_id is null then return new; end if;
  select public._conta_recobro_plan_freno(r.company_id, r.party_id) into v_freno from public.conta_recibo_control r where r.id = new.recibo_id;
  if v_freno is not null then raise exception 'No se prepara el enlace. %', v_freno using errcode = '23514'; end if;
  return new;
end $$;
revoke all on function public._conta_recobro_enlace_plazos() from public, anon, authenticated;
drop trigger if exists conta_enlace_pago_plazos on public.conta_enlace_pago;
create trigger conta_enlace_pago_plazos before insert on public.conta_enlace_pago
  for each row execute function public._conta_recobro_enlace_plazos();

-- Un enlace ya abierto pide el importe entero: con un plan o un pago a cuenta, se anula.
create or replace function public._conta_recobro_plan_anular_enlaces(p_company uuid, p_party uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.conta_enlace_pago e set status = 'anulado' from public.conta_recibo_control o
   where o.id = e.recibo_id and o.company_id = p_company and o.party_id = p_party and e.status = 'abierto';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public._conta_recobro_plan_anular_enlaces(uuid, uuid) from public, anon, authenticated;

-- 6 · Dar un plan (administrador o encargado) -----------------------------------------------------------------------------------
create or replace function public.conta_recobro_plan_crear(p_recibo uuid, p_plazos jsonb, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_total int; v_n int; v_max int; v_min int; v_anio int; v_hechos int; v_suma bigint := 0; v_antes date; v_f date; v_c int; x jsonb;
  v_limpios jsonb := '[]'::jsonb; v_id uuid; v_ids text[]; v_txt text; v_enlaces int;
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then
    raise exception 'Solo un administrador o un encargado da un pago a plazos.' using errcode = '42501';
  end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  if not coalesce(a.plazos, false) then raise exception 'El pago a plazos está apagado en esta empresa (Ajustes › Pagos y TPV).' using errcode = '23514'; end if;
  if r.party_id is null or r.estado in ('pagado', 'incobrable', 'anulado') then raise exception 'Ese recibo ya no se reclama.' using errcode = '23514'; end if;
  -- Dos a la vez para el mismo cliente, en fila.
  perform pg_advisory_xact_lock(hashtextextended('rs4:' || r.company_id || ':' || r.party_id, 0));
  v_txt := public._conta_recobro_plan_freno(r.company_id, r.party_id);
  if v_txt is not null then raise exception 'Este cliente ya tiene un plan sin terminar. %', v_txt using errcode = '23505'; end if;
  if exists (select 1 from public.conta_recobro_plan p where p.company_id = r.company_id and p.party_id = r.party_id and p.cerrado_at is null
              and public._conta_recobro_plan_como_va(p.id)->>'estado' = 'fallado') then
    raise exception 'Este cliente ya tiene un plan abierto: ciérralo antes de dar otro.' using errcode = '23505';
  end if;
  -- Nada en camino: un cargo entero ya lanzado, un pago a medias o dinero suyo sin registrar harían pagar dos veces.
  select string_agg(k->>'texto', '; ') into v_txt from jsonb_array_elements(public._conta_recobro_semaforo(r.id)->'revisado') k
   where k->>'clave' in ('banco', 'enlace', 'cargo') and not (k->>'ok')::boolean;
  if v_txt is not null then raise exception 'No se puede dar el plan todavía: %. Regístralo o espera a ver cómo acaba.', v_txt using errcode = '23514'; end if;
  if exists (select 1 from public.conta_recibo n join public.conta_recibo_evento e on e.recibo_id = n.id
              where n.company_id = r.company_id and n.party_id = r.party_id and e.tipo = 'pasado_de_nuevo' and e.cuando > now() - interval '7 days')
     or exists (select 1 from public.conta_portal_operacion o join public.conta_recibo n on n.id = o.recibo_id
                 where n.company_id = r.company_id and n.party_id = r.party_id
                   and (o.estado in ('creada', 'esperando') and o.created_at > now() - interval '3 days'
                     or o.estado = 'hecha' and o.tipo in ('reintentar', 'pagar_banco') and o.updated_at > now() - interval '7 days')) then
    raise exception 'Hay un cargo entero suyo recién lanzado: espera a ver cómo acaba antes de dar el plan.' using errcode = '23514';
  end if;
  if exists (select 1 from public.conta_recobro_aviso v join public.conta_recibo_control o on o.id = v.recibo_id
              where o.company_id = r.company_id and o.party_id = r.party_id and v.estado = 'enviando' and v.creado_at > now() - interval '10 minutes') then
    raise exception 'Se está enviando un aviso a este cliente: espera un momento.' using errcode = '23514';
  end if;
  -- Un plan cerrado en el mismo día y sin pagos fue una corrección: no cuenta para el tope del año.
  v_anio := coalesce(a.plazos_al_anio, 1);
  select count(*) into v_hechos from public.conta_recobro_plan p
   where p.company_id = r.company_id and p.party_id = r.party_id and p.creado_at > now() - interval '365 days'
     and not (p.cerrado_at is not null and p.cerrado_at < p.creado_at + interval '1 day'
              and not exists (select 1 from public.conta_recobro_plan_pago g where g.plan_id = p.id));
  if v_hechos >= v_anio then
    raise exception 'Este cliente ya ha tenido % en el último año, que es el máximo.', case when v_hechos = 1 then 'un plan de pagos' else v_hechos || ' planes de pagos' end using errcode = '23514';
  end if;

  v_total := public._conta_recobro_tope(r.id);
  if coalesce(v_total, 0) <= 0 then raise exception 'Ya no debe nada.' using errcode = '23514'; end if;
  v_max := coalesce(a.plazos_max, 3); v_min := coalesce(a.plazos_min_cent, 3000);
  if jsonb_typeof(p_plazos) is distinct from 'array' then raise exception 'Faltan los plazos.' using errcode = '22023'; end if;
  v_n := jsonb_array_length(p_plazos);
  if v_n < 2 or v_n > v_max then raise exception 'El plan va en % pagos como mucho y 2 como poco.', v_max using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(p_plazos) loop
    v_f := (x->>'fecha')::date; v_c := (x->>'cent')::int;
    if v_f is null or v_c is null or v_c <= 0 then raise exception 'Cada plazo lleva su fecha y su importe.' using errcode = '22023'; end if;
    if v_c < v_min then raise exception 'Cada plazo es de al menos % €.', replace(to_char(v_min / 100.0, 'FM999999990.00'), '.', ',') using errcode = '22023'; end if;
    if v_f < v_hoy or v_f > v_hoy + 100 then raise exception 'Las fechas van de hoy a 100 días.' using errcode = '22023'; end if;
    if v_antes is not null and v_f <= v_antes then raise exception 'Cada plazo va después del anterior.' using errcode = '22023'; end if;
    v_antes := v_f; v_suma := v_suma + v_c;
    v_limpios := v_limpios || jsonb_build_object('fecha', v_f, 'cent', v_c);
  end loop;
  if v_suma <> v_total then
    raise exception 'Los plazos suman % € y debe % €: tienen que cuadrar al céntimo.',
      replace(to_char(v_suma / 100.0, 'FM999999990.00'), '.', ','), replace(to_char(v_total / 100.0, 'FM999999990.00'), '.', ',') using errcode = '22023';
  end if;
  -- Todas las cuotas que debe (el total incluye las de otros meses): cuando se registren todas cobradas, el plan queda saldado.
  select coalesce(array_agg(d.gc_id), '{}') into v_ids from public._conta_recobro_deuda_viva(r.company_id, r.party_id) d;
  if cardinality(v_ids) = 0 then raise exception 'No tiene cuotas de GoCardless devueltas: no se puede dar plan.' using errcode = '23514'; end if;
  insert into public.conta_recobro_plan (account_id, company_id, party_id, recibo_id, total_cent, plazos, gc_ids, nota, creado_por_id, creado_por)
  values (r.account_id, r.company_id, r.party_id, r.id, v_total, v_limpios, v_ids, nullif(left(btrim(coalesce(p_nota, '')), 500), ''), auth.uid(), public.conta_nombre_actor())
  returning id into v_id;
  -- Los enlaces abiertos pedían el importe entero.
  v_enlaces := public._conta_recobro_plan_anular_enlaces(r.company_id, r.party_id);
  return jsonb_build_object('plan', v_id, 'frase', format('Plan de %s pagos guardado: los avisos y la suspensión esperan mientras lo cumpla. No se ha mandado ni cobrado nada.', v_n)
    || case when v_enlaces > 0 then ' Los enlaces de pago por el total quedan anulados.' else '' end);
end $$;
revoke all on function public.conta_recobro_plan_crear(uuid, jsonb, text) from public, anon;
grant execute on function public.conta_recobro_plan_crear(uuid, jsonb, text) to authenticated;

-- 7 · Apuntar un pago del plan y cerrarlo ---------------------------------------------------------------------------------------
create or replace function public.conta_recobro_plan_pago_apuntar(p_plan uuid, p_cent integer, p_fecha date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.conta_recobro_plan; s jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into p from public.conta_recobro_plan where id = p_plan for update;
  if p.id is null or not public.belongs_to_account(p.account_id) then raise exception 'Ese plan no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(p.account_id) then
    raise exception 'Solo un administrador o un encargado apunta pagos de un plan.' using errcode = '42501';
  end if;
  s := public._conta_recobro_plan_como_va(p.id);
  if s->>'estado' not in ('al_dia', 'fallado', 'cerrado') then raise exception 'Ese plan ya está terminado.' using errcode = '23514'; end if;
  if p_cent is null or p_cent <= 0 or p_cent > p.total_cent - (s->>'cubierto_cent')::int then
    raise exception 'El importe no puede pasar de lo que falta del plan (% €).', replace(to_char((p.total_cent - (s->>'cubierto_cent')::int) / 100.0, 'FM999999990.00'), '.', ',') using errcode = '22023';
  end if;
  if p_fecha is null or p_fecha > v_hoy or p_fecha < (p.creado_at at time zone 'Europe/Madrid')::date - 7 then
    raise exception 'La fecha del pago va desde una semana antes del plan hasta hoy.' using errcode = '22023';
  end if;
  insert into public.conta_recobro_plan_pago (account_id, plan_id, cent, fecha, quien_id, quien)
  values (p.account_id, p.id, p_cent, p_fecha, auth.uid(), public.conta_nombre_actor());
  perform public._conta_recobro_plan_anular_enlaces(p.company_id, p.party_id);
  s := public._conta_recobro_plan_como_va(p.id);
  return jsonb_build_object('estado', s->>'estado', 'frase', format('Apuntado en el plan: lleva %s € de %s €. El cobro se registra donde siempre.',
    replace(to_char((s->>'cubierto_cent')::int / 100.0, 'FM999999990.00'), '.', ','), replace(to_char(p.total_cent / 100.0, 'FM999999990.00'), '.', ',')));
end $$;
revoke all on function public.conta_recobro_plan_pago_apuntar(uuid, integer, date) from public, anon;
grant execute on function public.conta_recobro_plan_pago_apuntar(uuid, integer, date) to authenticated;

-- Un pago apuntado por error se quita (si no, el freno se quedaría puesto).
create or replace function public.conta_recobro_plan_pago_quitar(p_pago uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.conta_recobro_plan_pago where id = p_pago for update;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese pago no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado quita un pago de un plan.' using errcode = '42501';
  end if;
  delete from public.conta_recobro_plan_pago where id = p_pago;
  return jsonb_build_object('frase', 'Pago quitado del plan.');
end $$;
revoke all on function public.conta_recobro_plan_pago_quitar(uuid) from public, anon;
grant execute on function public.conta_recobro_plan_pago_quitar(uuid) to authenticated;

create or replace function public.conta_recobro_plan_cerrar(p_plan uuid, p_motivo text, p_no_es_del_plan boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.conta_recobro_plan; v_motivo text := btrim(coalesce(p_motivo, '')); s jsonb; v_ajeno boolean := coalesce(p_no_es_del_plan, false);
begin
  select * into p from public.conta_recobro_plan where id = p_plan for update;
  if p.id is null or not public.belongs_to_account(p.account_id) then raise exception 'Ese plan no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(p.account_id) then
    raise exception 'Solo un administrador o un encargado cierra un plan.' using errcode = '42501';
  end if;
  if p.cerrado_at is not null and not v_ajeno then raise exception 'Ese plan ya está cerrado.' using errcode = '23514'; end if;
  if length(v_motivo) < 5 then raise exception 'Escribe por qué se cierra el plan.' using errcode = '22023'; end if;
  s := public._conta_recobro_plan_como_va(p.id);
  if (s->>'cubierto_cent')::int = 0 and jsonb_array_length(s->'entradas') > 0 and not v_ajeno then
    raise exception 'Ha entrado dinero suyo desde el plan: apúntalo antes de cerrar, o marca que no es de este plan.' using errcode = '23514';
  end if;
  update public.conta_recobro_plan set cerrado_at = coalesce(cerrado_at, now()), cerrado_por = public.conta_nombre_actor(),
    cerrado_motivo = left(v_motivo, 500), cerrado_ajeno = v_ajeno where id = p.id;
  if public._conta_recobro_plan_freno(p.company_id, p.party_id) is not null then
    perform public._conta_recobro_plan_anular_enlaces(p.company_id, p.party_id);
  end if;
  return jsonb_build_object('frase', coalesce('Plan cerrado. ' || public._conta_recobro_plan_freno(p.company_id, p.party_id), 'Plan cerrado: el recobro sigue donde estaba.'));
end $$;
revoke all on function public.conta_recobro_plan_cerrar(uuid, text, boolean) from public, anon;
grant execute on function public.conta_recobro_plan_cerrar(uuid, text, boolean) to authenticated;

-- 8 · Lo que lee la pantalla: el último plan de cada cliente, y el ajuste --------------------------------------------------------
create or replace function public.conta_recobro_planes(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste; v_planes jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  select coalesce(jsonb_agg(public._conta_recobro_plan_como_va(u.id) || jsonb_build_object('freno', public._conta_recobro_plan_freno(p_company, u.party_id))), '[]'::jsonb)
    into v_planes from (select distinct on (p.party_id) p.id, p.party_id from public.conta_recobro_plan p where p.company_id = p_company order by p.party_id, p.creado_at desc) u;
  return jsonb_build_object('encendido', coalesce(a.plazos, false), 'max', coalesce(a.plazos_max, 3), 'min_cent', coalesce(a.plazos_min_cent, 3000),
    'al_anio', coalesce(a.plazos_al_anio, 1), 'planes', v_planes);
end $$;
revoke all on function public.conta_recobro_planes(uuid) from public, anon;
grant execute on function public.conta_recobro_planes(uuid) to authenticated;

-- Lo que se pide a un recibo: el tope del servidor, para que los plazos cuadren al céntimo con lo que se le reclama.
create or replace function public.conta_recobro_plan_total(p_recibo uuid)
returns integer language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.conta_recibo_control where id = p_recibo;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  return public._conta_recobro_tope(p_recibo)::integer;
end $$;
revoke all on function public.conta_recobro_plan_total(uuid) from public, anon;
grant execute on function public.conta_recobro_plan_total(uuid) to authenticated;

create or replace function public.conta_recobro_plazos_ajuste(p_company uuid, p_encendido boolean, p_max integer default null,
                                                              p_min_cent integer default null, p_al_anio integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := public.conta_nombre_actor();
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta cambia el pago a plazos.' using errcode = '42501';
  end if;
  if coalesce(p_max, 3) not between 2 and 3 then raise exception 'Los plazos son 2 o 3.' using errcode = '22023'; end if;
  if coalesce(p_min_cent, 3000) not between 0 and 50000 then raise exception 'El mínimo por plazo va de 0 a 500 €.' using errcode = '22023'; end if;
  if coalesce(p_al_anio, 1) not between 1 and 4 then raise exception 'Los planes por cliente al año van de 1 a 4.' using errcode = '22023'; end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, plazos, plazos_max, plazos_min_cent, plazos_al_anio, plazos_at, plazos_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), p_max, p_min_cent, p_al_anio, now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set plazos = excluded.plazos,
    plazos_max = coalesce(p_max, conta_recobro_ajuste.plazos_max), plazos_min_cent = coalesce(p_min_cent, conta_recobro_ajuste.plazos_min_cent),
    plazos_al_anio = coalesce(p_al_anio, conta_recobro_ajuste.plazos_al_anio), plazos_at = now(), plazos_por = v_quien, cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('frase', case when p_encendido
    then 'Encendido: desde Recibos y cobros se puede dar pago a plazos.'
    else 'Apagado: no se dan planes nuevos. Los que ya están dados se respetan.' end);
end $$;
revoke all on function public.conta_recobro_plazos_ajuste(uuid, boolean, integer, integer, integer) from public, anon;
grant execute on function public.conta_recobro_plazos_ajuste(uuid, boolean, integer, integer, integer) to authenticated;

-- 9 · Cambian en caliente (con respaldo) ----------------------------------------------------------------------------------------
select public._respaldar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261222T2100_rs4_plazos');
select public._respaldar_funcion('public._conta_recibo_devuelto_opciones(uuid)', '20261222T2100_rs4_plazos');
select public._respaldar_funcion('public._conta_portal_devueltos(uuid,uuid)', '20261222T2100_rs4_plazos');
select public._respaldar_funcion('public.conta_portal_avisos_pendientes(integer)', '20261222T2100_rs4_plazos');

create or replace function public._conta_recobro_auto_motivo(p_recibo uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_hechos int; v_primero timestamptz; v_ultimo timestamptz; v_quien_primero uuid; v_toca date; v_desde date;
  v_parada text; v_fecha date; v_recibos uuid[]; v_nombre_primero text; v_plan text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return 'El recibo no está.'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  if not coalesce(a.avisos_solos, false) then return 'Los avisos automáticos están apagados en esta empresa.'; end if;
  if not coalesce(a.reclamar_solo, false) then return '«Enviar los avisos a clientes» está apagado.'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then return format('El recibo ya no se reclama (%s).', r.estado); end if;

  -- Los recibos del cliente en esta empresa (sin cliente, solo éste).
  select coalesce(array_agg(x.id), array[r.id]) into v_recibos from public.conta_recibo_control x
   where x.company_id = r.company_id and x.party_id = r.party_id;
  if not (r.id = any(v_recibos)) then v_recibos := v_recibos || r.id; end if;

  select p.parada into v_parada from public.conta_recobro_parada p where p.recibo_id = any(v_recibos)
   order by (p.parada = 'dice_que_ha_pagado') desc limit 1;
  if v_parada = 'dice_que_ha_pagado' then return 'El cliente dice que ha pagado: se espera a ver el dinero.'; end if;
  if v_parada is not null then return 'Los avisos de este cliente están en pausa.'; end if;
  v_fecha := public._conta_recobro_promesa(r.account_id, r.party_id);
  if v_fecha is not null then return format('Promete pagar el %s (CRM): se espera hasta esa fecha.', to_char(v_fecha, 'DD/MM')); end if;
  -- RS4 · Con un plan de pagos al día (o incumplido con parte ya pagada) no sale ningún aviso solo.
  v_plan := public._conta_recobro_plan_freno(r.company_id, r.party_id);
  if v_plan is not null then return v_plan; end if;
  if exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = p_recibo and s.estado = 'enviado') then
    return 'Ya tiene el servicio suspendido.';
  end if;

  -- CAL3 · Con día de suspensión, el último aviso ES la suspensión: los avisos solos llegan hasta el anterior.
  v_de := greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0);
  select count(*), min(v.creado_at), max(v.creado_at) into v_hechos, v_primero, v_ultimo
    from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviado';
  -- C7b2 · El primer aviso sale solo, si la empresa lo encendió (primer_aviso_desde) y el recibo se devolvió desde entonces.
  if v_hechos = 0 then
    -- RS1 · Lo reclamó el cliente a su banco: ningún primer aviso sale solo; llama una persona (solo con el camino por motivo encendido).
    if coalesce(a.camino_motivo, false) and public._conta_recobro_camino_de(p_recibo) = 'reclamado' then
      return 'Lo reclamó el cliente a su banco: el primer aviso no sale solo. Llámale una persona.';
    end if;
    if a.primer_aviso_desde is null then return 'El primer aviso lo manda una persona.'; end if;
    if r.estado <> 'devuelto' then return format('El recibo no está devuelto (%s).', r.estado); end if;
    if r.devuelto_el is null or r.devuelto_el < a.primer_aviso_desde then
      return format('Se devolvió el %s, antes de encender el primer aviso automático (%s): lo manda una persona.', coalesce(to_char(r.devuelto_el, 'DD/MM'), 'sin fecha'), to_char(a.primer_aviso_desde, 'DD/MM'));
    end if;
    -- Otro recobro vivo del mismo cliente (aviso reciente en otro recibo): no se le escribe dos veces; lo mira una persona.
    if exists (select 1 from public.conta_recobro_aviso o where o.recibo_id = any(v_recibos) and o.recibo_id <> r.id
                  and o.estado in ('enviado', 'enviando') and o.creado_at > now() - make_interval(days => coalesce(a.cada_dias, 3))) then
      return 'Este cliente ya tiene otro recobro con un aviso reciente: lo manda una persona.';
    end if;
  end if;
  if v_hechos >= v_de then return 'Ya salieron todos los avisos: la suspensión la confirma una persona.'; end if;
  select v.quien_id, v.quien_nombre into v_quien_primero, v_nombre_primero from public.conta_recobro_aviso v
   where v.recibo_id = p_recibo and v.estado = 'enviado' order by v.creado_at limit 1;
  -- C7b2 · El primero lo manda una persona o, con el primer aviso automático encendido, el propio Sumied.
  if v_hechos > 0 and v_quien_primero is null and not (a.primer_aviso_desde is not null and v_nombre_primero = 'Sumied · aviso automático') then
    return 'El primer aviso no lo mandó una persona.';
  end if;
  if (v_ultimo at time zone 'Europe/Madrid')::date >= v_hoy then return 'Hoy ya salió un aviso de este recibo.'; end if;
  if exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviando' and v.creado_at > now() - interval '10 minutes') then
    return 'Ya se está enviando un aviso de este recibo.';
  end if;

  -- El calendario (recobro.ts): cadaDias después del último y nunca antes de su día desde el devuelto.
  v_toca := greatest((v_ultimo at time zone 'Europe/Madrid')::date + coalesce(a.cada_dias, 3),
                     coalesce(r.devuelto_el + v_hechos * coalesce(a.cada_dias, 3), date '2000-01-01'));
  if v_toca > v_hoy then return format('Aún no toca: el aviso %s sale el %s.', v_hechos + 1, to_char(v_toca, 'DD/MM')); end if;

  -- Un pago del cliente desde la víspera del primer aviso: no sale y lo mira una persona.
  v_desde := coalesce((v_primero at time zone 'Europe/Madrid')::date - 1, r.devuelto_el);
  if r.party_id is not null then
    select max(b.fecha) into v_fecha from public.conta_banco_cobro b
     where b.company_id = r.company_id and coalesce(b.decidido_party, b.party_id) = r.party_id and not coalesce(b.decidido_ninguno, false)
       and b.estado in ('casado', 'tarjeta', 'por_confirmar') and b.fecha >= v_desde;
    if v_fecha is not null then return format('Ha entrado un pago de este cliente por el banco el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;
  end if;
  select max((e.pagado_at at time zone 'Europe/Madrid')::date) into v_fecha from public.conta_enlace_pago e
   where e.company_id = r.company_id and e.recibo_id = any(v_recibos) and e.pagado_at is not null and (e.pagado_at at time zone 'Europe/Madrid')::date >= v_desde;
  if v_fecha is not null then return format('Ha pagado con el enlace el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;
  select max(x.cobrado_el) into v_fecha from public.conta_recibo_control x
   where x.id = any(v_recibos) and coalesce(x.cobrado_cent, 0) > 0 and x.cobrado_el >= v_desde;
  if v_fecha is not null then return format('GoCardless le ha cobrado algo el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;

  if public._conta_recobro_tope(r.id) <= 0 then return 'Ya no debe nada.'; end if;
  if public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo' is null then
    return 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24.';
  end if;
  return null;
end $$;
revoke all on function public._conta_recobro_auto_motivo(uuid) from public, anon, authenticated;

create or replace function public._conta_recibo_devuelto_opciones(p_recibo uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_r public.conta_recibo; v_cliente text; v_pagado boolean; v_veces int; v_personas jsonb;
  v_enlace text; v_pasar text;
  -- C6 · Pagada por otra vía (la vara del recobro), el cargo devuelto y los días con otro cargo vivo del mandato.
  v_camino text; v_causa text; v_otra_el date; v_otra_por text; v_otra_via text; v_cargo_el date; v_mandato text; v_ocupados jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into v_r from public.conta_recibo where id = p_recibo;
  if v_r.id is null then return null; end if;
  select name into v_cliente from public.party where id = v_r.party_id;
  v_pagado := public._conta_portal_devuelto_pagado(v_r.id);
  -- Las veces que se ha vuelto a pasar: desde la gestoría y desde el portal del cliente.
  select (select count(*) from public.conta_recibo_evento where recibo_id = v_r.id and tipo = 'pasado_de_nuevo')
       + (select count(*) from public.conta_portal_operacion where recibo_id = v_r.id and tipo = 'reintentar' and estado = 'hecha') into v_veces;
  select coalesce(jsonb_agg(jsonb_build_object('acceso_id', a.id, 'para', lower(a.correo), 'nombre', a.nombre) order by a.nombre, a.correo), '[]'::jsonb) into v_personas
    from public.conta_portal_acceso a
   where a.account_id = v_r.account_id and a.party_id = v_r.party_id and a.revocado_at is null and a.permiso = 'todo';
  if v_r.gc_cobro_id is not null then
    select x.el, x.por, x.via into v_otra_el, v_otra_por, v_otra_via from public._conta_cuota_devuelta_pagada(v_r.company_id, v_r.gc_cobro_id) x;
    select g.fecha, g.mandato_gc_id into v_cargo_el, v_mandato from public.conta_gc_cobro g where g.company_id = v_r.company_id and g.gc_id = v_r.gc_cobro_id;
  end if;
  -- RS1 · El camino por el motivo del cargo devuelto, solo si la empresa lo tiene encendido.
  if v_r.gc_cobro_id is not null and exists (select 1 from public.conta_recobro_ajuste a where a.company_id = v_r.company_id and coalesce(a.camino_motivo, false)) then
    select g.causa into v_causa from public.conta_gc_cobro g where g.company_id = v_r.company_id and g.gc_id = v_r.gc_cobro_id;
    v_camino := public._conta_recobro_camino_de_causa(v_causa);
  end if;
  select coalesce(jsonb_agg(distinct g.fecha order by g.fecha), '[]'::jsonb) into v_ocupados
    from public.conta_gc_cobro g
   where v_mandato is not null and g.company_id = v_r.company_id and g.mandato_gc_id = v_mandato
     and g.gc_id is distinct from v_r.gc_cobro_id and g.fecha >= v_hoy
     and g.estado in ('pending_submission', 'pending_customer_approval', 'submitted');

  v_enlace := case
    when v_r.estado not in ('devuelto', 'retrocedido') then 'Este recibo no está devuelto.'
    when v_pagado then 'Ya lo ha pagado desde su espacio.'
    when v_otra_el is not null then 'Ya está pagado: ' || to_char(v_otra_el, 'DD/MM/YYYY') || ' (' || v_otra_via || ').'
    -- RS4 · Con un plan de pagos no se le manda el enlace por el importe entero.
    when public._conta_recobro_plan_freno(v_r.company_id, v_r.party_id) is not null then 'Tiene un plan de pagos: no se le manda el enlace por el importe entero.'
    when jsonb_array_length(v_personas) = 0 then 'Nadie de este cliente puede pagar en su espacio: invítalo primero.'
  end;
  v_pasar := case
    when v_r.estado = 'retrocedido' then 'Lo reclamó el cliente a su banco: no se vuelve a pasar. Mándale el enlace para pagar.'
    when v_r.estado <> 'devuelto' then 'Este recibo no está devuelto.'
    when v_pagado then 'Ya lo ha pagado desde su espacio.'
    when v_otra_el is not null then 'Ya está pagado: ' || to_char(v_otra_el, 'DD/MM/YYYY') || ' (' || v_otra_via || '). No se vuelve a pasar.'
    -- RS4 · Con un plan de pagos, volver a pasar el cargo entero cobraría de más.
    when public._conta_recobro_plan_freno(v_r.company_id, v_r.party_id) is not null then 'Tiene un plan de pagos: no se vuelve a pasar el cargo entero. ' || public._conta_recobro_plan_freno(v_r.company_id, v_r.party_id)
    -- RS1 · Lo reclamó el cliente o canceló la domiciliación: GoCardless lo rechazaría; se le llama o se le manda el enlace.
    when v_camino = 'reclamado' then 'El cliente lo reclamó a su banco o canceló la domiciliación (' || coalesce(v_r.motivo_devolucion, 'sin más datos') || '): no se vuelve a pasar. Llámale y, si quiere pagar, mándale el enlace.'
    -- RS1 · La cuenta ya no vale: volver a pasar el cargo fallaría seguro y sumaría otro recargo.
    when v_camino = 'cuenta' then 'La cuenta de este cliente ya no vale (' || coalesce(v_r.motivo_devolucion, 'el banco la ha rechazado') || '): el cargo volvería a fallar. Pídele la cuenta nueva o mándale el enlace para pagar.'
    when v_r.gc_estado is distinct from 'failed' or v_r.gc_cobro_id is null then 'Solo se vuelve a pasar un recibo que devolvió el banco.'
    when v_r.asiento_cobro is not null then 'Ya estaba contabilizado como cobrado: mándale el enlace para pagar.'
    -- C6 · Con la cuenta real, solo el cargo de una nota de cargo (lo demás, como estaba).
    when v_r.entorno is distinct from 'pruebas' and v_r.numero is null then 'Con la cuenta real de GoCardless solo se vuelve a pasar el cargo de una nota de cargo.'
    when v_veces >= 3 then 'Ya se ha pasado de nuevo tres veces: GoCardless no deja más. Mándale el enlace para pagar.'
  end;
  return jsonb_build_object(
    'recibo_id', v_r.id, 'empresa_id', v_r.company_id, 'cliente_id', v_r.party_id, 'cliente', v_cliente, 'mes', v_r.mes,
    'importe_cent', coalesce(v_r.cobrar_cent, v_r.total_cent), 'estado', v_r.estado, 'gc_estado', v_r.gc_estado,
    'gc_cobro_id', v_r.gc_cobro_id, 'entorno', v_r.entorno, 'pagado_en_el_portal', v_pagado, 'veces_pasado', v_veces,
    'personas', v_personas,
    'camino', v_camino, 'nota', v_r.numero, 'motivo', v_r.motivo_devolucion, 'cargado_el', v_cargo_el, 'ocupados', v_ocupados,
    'pagado_otra_via', case when v_otra_el is not null then jsonb_build_object('el', v_otra_el, 'por', v_otra_por, 'via', v_otra_via) end,
    'enlace', jsonb_build_object('puede', v_enlace is null, 'porque', v_enlace),
    'pasar', jsonb_build_object('puede', v_pasar is null, 'porque', v_pasar));
end $$;
revoke all on function public._conta_recibo_devuelto_opciones(uuid) from public, anon, authenticated;
grant execute on function public._conta_recibo_devuelto_opciones(uuid) to service_role;

create or replace function public._conta_portal_devueltos(p_account uuid, p_party uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'recibo_id', r.id, 'mes', r.mes, 'importe_cent', coalesce(r.cobrar_cent, r.total_cent),
           'devuelto_el', (select max(ev.cuando) from public.conta_recibo_evento ev where ev.recibo_id = r.id and ev.tipo in ('devuelto', 'retrocedido')),
           'gc_estado', r.gc_estado,
           -- nº 24 · 6 · Por qué lo devolvió el banco, en palabras de oficina (lo guarda Code 1); null si aún no se sabe.
           'motivo', nullif(btrim(r.motivo_devolucion), ''),
           'en_marcha', (select jsonb_build_object('tipo', o.tipo, 'estado', o.estado, 'url', o.externo_url, 'creada', o.created_at)
                           from public.conta_portal_operacion o
                          where o.recibo_id = r.id and o.estado in ('creada', 'esperando') order by o.created_at desc limit 1))
           order by r.mes), '[]'::jsonb)
    from public.conta_recibo r
   where r.account_id = p_account and r.party_id = p_party and r.estado in ('devuelto', 'retrocedido')
     and not public._conta_portal_devuelto_pagado(r.id)
     -- RS4 · Con un plan de pagos, el cliente no paga ni vuelve a pasar el importe entero desde su espacio.
     and public._conta_recobro_plan_freno(r.company_id, r.party_id) is null
$$;

create or replace function public.conta_portal_avisos_pendientes(p_limite int default 200)
returns jsonb language sql stable security definer set search_path = public as $$
  with personas as (
    select a.id as acceso_id, a.account_id, a.party_id, lower(a.correo) as para, a.nombre, a.permiso
      from public.conta_portal_acceso a where a.revocado_at is null
  ), hoy as (select (now() at time zone 'Europe/Madrid')::date as d),
  todo as (
    -- Factura nueva (las de los tres últimos días), a todos los que la ven.
    select 'factura' as tipo, 'factura:' || f.id || ':' || p.para as clave, p.*,
           jsonb_build_object('id', f.id, 'numero', f.number_text, 'total', f.total, 'fecha', f.issue_date) as datos, f.issued_at as orden
      from public.customer_invoice f join personas p on p.account_id = f.account_id and p.party_id = f.party_id
     where f.status = 'emitida' and f.issued_at > now() - interval '3 days'
    union all
    -- Recibo próximo, desde el día de aviso de su empresa (sin ponerlo, el 2), solo a quien tiene «todo».
    select 'recibo_proximo', 'recibo_proximo:' || r.id || ':' || p.para, p.*,
           jsonb_build_object('id', r.id, 'mes', r.mes, 'total_cent', coalesce(r.cobrar_cent, r.total_cent), 'anterior_cent', r.anterior_cent,
                              'lineas', r.lineas, 'cambios', r.cambios, 'cargo_el', r.cargo_el), r.preparado_at
      from public.conta_recibo r join personas p on p.account_id = r.account_id and p.party_id = r.party_id and p.permiso = 'todo'
      left join public.conta_gestoria_ajustes j on j.company_id = r.company_id
     where r.estado in ('preparado', 'enviado', 'en_el_banco') and r.decision <> 'este_mes_no'
       and r.mes = to_char((select d from hoy), 'YYYY-MM')
       and extract(day from (select d from hoy)) >= coalesce(j.dia_aviso, 2)
    union all
    -- Devuelto sin pagar, solo a quien tiene «todo».
    select 'devuelto', 'devuelto:' || r.id || ':' || p.para, p.*,
           jsonb_build_object('id', r.id, 'mes', r.mes, 'importe_cent', coalesce(r.cobrar_cent, r.total_cent)), r.updated_at
      from public.conta_recibo r join personas p on p.account_id = r.account_id and p.party_id = r.party_id and p.permiso = 'todo'
     where r.estado in ('devuelto', 'retrocedido') and not public._conta_portal_devuelto_pagado(r.id)
       and public._conta_recobro_plan_freno(r.company_id, r.party_id) is null -- RS4
    union all
    -- Mensajes nuevos de la gestoría (los de hace más de 2 minutos, juntos): uno por cliente y persona.
    select 'mensaje', 'mensaje:' || m.ultimo || ':' || p.para, p.*,
           jsonb_build_object('ids', m.ids, 'cuantos', m.n, 'autor', m.autor, 'texto', left(m.texto, 300)), m.cuando
      from (select party_id, account_id, count(*) n, max(created_at) cuando, (array_agg(id order by created_at desc))[1] ultimo,
                   (array_agg(autor_nombre order by created_at desc))[1] autor, (array_agg(texto order by created_at desc))[1] texto,
                   jsonb_agg(id) ids
              from public.conta_portal_mensaje
             where de = 'gestoria' and avisado_at is null and leido_at is null and created_at < now() - interval '2 minutes'
             group by party_id, account_id) m
      join personas p on p.account_id = m.account_id and p.party_id = m.party_id and p.permiso = 'todo'
    union all
    -- Lo que pide la gestoría, solo a quien tiene «todo».
    select 'peticion', 'peticion:' || q.id || ':' || p.para, p.*,
           jsonb_build_object('id', q.id, 'tipo', q.tipo, 'titulo', q.titulo, 'detalle', q.detalle, 'fecha_limite', q.fecha_limite), q.created_at
      from public.conta_portal_peticion q join personas p on p.account_id = q.account_id and p.party_id = q.party_id and p.permiso = 'todo'
     where q.estado = 'pendiente' and q.avisado_at is null
  )
  select coalesce(jsonb_agg(to_jsonb(x) - 'orden' order by x.orden), '[]'::jsonb)
    from (select * from todo t where not exists (select 1 from public.conta_portal_aviso v where v.clave = t.clave)
           order by t.orden limit greatest(1, least(coalesce(p_limite, 200), 500))) x
$$;
