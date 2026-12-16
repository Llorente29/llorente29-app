-- supabase/migrations/20261216T2100_ni6z21_c4_pausa_suscripciones.sql
--
-- C4 · PAUSAR LAS SUSCRIPCIONES DE GOCARDLESS POR TANDAS, CON SU REGISTRO Y SU VUELTA ATRÁS (plan «Enero de Anny desde
-- Sumied»). Desde enero el cargo de cada cliente lo crea Sumied (C3); las suscripciones de GoCardless se pausan antes de
-- que GoCardless cree los cargos del 4/01. Pausar o reanudar lo hace conta-cobro (acciones «pausar» y «reanudar»),
-- leyendo cada suscripción en vivo; aquí solo el registro y lo que lo lee:
--
--   1. AÑADE conta_cobro_pausa: cada suscripción que Sumied pausa, reanuda o se salta, en qué tanda, con quién, cuándo,
--      el estado en GoCardless antes y después, su próximo cargo, los cargos que ya tenía creados (pausar no los anula)
--      y el porqué si se saltó o falló. No se borra; una fila cerrada no cambia. Una suscripción no puede estar en dos
--      tandas a la vez (índice único «en_curso»).
--   2. AÑADE conta_cobro_pausa_empezar / _acabar (solo el servidor): abren la tanda y cierran cada fila; al cerrar una
--      hecha, ponen al día la copia de la suscripción (conta_gc_suscripcion) para que la pantalla la vea ya pausada.
--   3. AÑADE el aviso del cambio (Julio, 16/12: «Avisar antes y pausar el 22/12»): conta_cobro_aviso_cambio apunta, una
--      vez por cliente, el correo que le explica el cambio antes de que GoCardless le diga que su suscripción se ha
--      pausado; conta_cobro_cambio_clientes (solo el servidor) da a quién va: los clientes con suscripción activa.
--   4. AÑADE conta_cobro_pausa_lista (la pantalla): las suscripciones activas y pausadas de la empresa con su cliente y
--      lo último que hizo Sumied con cada una, y el registro.
--
-- No cambia ninguna fila que exista al aplicarse: dos tablas nuevas y seis funciones nuevas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T2100_ni6z21_c4_pausa_suscripciones.down.sql

-- 1 · El registro ----------------------------------------------------------------------------------------------------------
create table if not exists public.conta_cobro_pausa (
  id                 uuid primary key default gen_random_uuid(),
  lote               uuid not null,
  company_id         uuid not null references public.company(id) on delete cascade,
  account_id         uuid not null references public.accounts(id) on delete cascade,
  entorno            text not null check (entorno in ('real', 'pruebas')),
  accion             text not null check (accion in ('pausar', 'reanudar')),
  estado             text not null check (estado in ('en_curso', 'hecha', 'saltada', 'fallo', 'sin_respuesta')),
  gc_suscripcion_id  text not null,
  gc_cliente_id      text,
  cliente            text,
  importe_cent       integer not null default 0,
  estado_gc_antes    text,
  estado_gc_despues  text,
  proximo_antes      date,
  proximo_despues    date,
  cargos_ya_creados  jsonb not null default '[]'::jsonb,
  porque             text,
  quien_name         text,
  quien_id           uuid,
  creado_at          timestamptz not null default now(),
  acabado_at         timestamptz
);
create index if not exists conta_cobro_pausa_empresa on public.conta_cobro_pausa (company_id, creado_at desc);
create index if not exists conta_cobro_pausa_sub on public.conta_cobro_pausa (company_id, gc_suscripcion_id, creado_at desc);
create unique index if not exists conta_cobro_pausa_una_a_la_vez on public.conta_cobro_pausa (company_id, gc_suscripcion_id) where estado = 'en_curso';
comment on table public.conta_cobro_pausa is
  'C4 · Cada suscripción de GoCardless que Sumied pausa, reanuda o se salta, por tandas, con quién, cuándo, el estado antes y después y los cargos que ya tenía creados. No se borra; una fila cerrada no cambia.';
alter table public.conta_cobro_pausa enable row level security;
drop policy if exists conta_cobro_pausa_leer on public.conta_cobro_pausa;
create policy conta_cobro_pausa_leer on public.conta_cobro_pausa for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cobro_pausa from anon;
grant select on public.conta_cobro_pausa to authenticated;

-- No se borra y una fila cerrada no cambia: solo «en_curso» pasa a cerrada, una vez.
create or replace function public._conta_cobro_pausa_fija()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'El registro de pausas de GoCardless no se borra.';
  end if;
  if old.estado <> 'en_curso' then
    raise exception 'Esta fila del registro de pausas ya está cerrada (%): no cambia.', old.estado;
  end if;
  if new.id <> old.id or new.lote <> old.lote or new.company_id <> old.company_id or new.account_id <> old.account_id
     or new.accion <> old.accion or new.gc_suscripcion_id <> old.gc_suscripcion_id or new.creado_at <> old.creado_at then
    raise exception 'En el registro de pausas solo se cierra el resultado de una fila.';
  end if;
  return new;
end $$;
drop trigger if exists conta_cobro_pausa_fija on public.conta_cobro_pausa;
create trigger conta_cobro_pausa_fija before update or delete on public.conta_cobro_pausa
  for each row execute function public._conta_cobro_pausa_fija();

-- 2 · Abrir la tanda y cerrar cada fila (solo el servidor: conta-cobro) -----------------------------------------------------
-- p_filas: [{ gc_suscripcion_id, gc_cliente_id, cliente, importe_cent, estado_gc_antes, proximo_antes, hacer (bool), porque }]
-- Las que se hacen quedan «en_curso»; las que se saltan, cerradas ya con su porqué. Si alguna ya está en otra tanda, nada.
create or replace function public.conta_cobro_pausa_empezar(p_company uuid, p_entorno text, p_accion text, p_filas jsonb,
  p_quien text, p_quien_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid;
  v_lote uuid := gen_random_uuid();
  v_f jsonb;
  v_ids jsonb := '{}'::jsonb;
  v_id uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'La empresa no existe.'; end if;
  -- Una tanda que se quedó a medias (el servidor se cortó) no bloquea para siempre: a los 15 minutos, «sin respuesta».
  update public.conta_cobro_pausa set estado = 'sin_respuesta', acabado_at = now(),
         porque = 'La tanda se cortó sin respuesta: lo que diga GoCardless ahora es lo que vale.'
   where company_id = p_company and estado = 'en_curso' and creado_at < now() - interval '15 minutes';
  for v_f in select * from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) loop
    begin
      insert into public.conta_cobro_pausa (lote, company_id, account_id, entorno, accion, estado, gc_suscripcion_id, gc_cliente_id,
        cliente, importe_cent, estado_gc_antes, proximo_antes, porque, quien_name, quien_id, acabado_at)
      values (v_lote, p_company, v_cuenta, p_entorno, p_accion,
        case when (v_f->>'hacer')::boolean then 'en_curso' else 'saltada' end,
        v_f->>'gc_suscripcion_id', nullif(v_f->>'gc_cliente_id', ''), nullif(v_f->>'cliente', ''),
        coalesce((v_f->>'importe_cent')::integer, 0), nullif(v_f->>'estado_gc_antes', ''), nullif(v_f->>'proximo_antes', '')::date,
        nullif(v_f->>'porque', ''), p_quien, p_quien_id,
        case when (v_f->>'hacer')::boolean then null else now() end)
      returning id into v_id;
    exception when unique_violation then
      raise exception 'La suscripción % ya está en otra tanda en marcha: espera a que acabe.', v_f->>'gc_suscripcion_id';
    end;
    v_ids := v_ids || jsonb_build_object(v_f->>'gc_suscripcion_id', v_id);
  end loop;
  return jsonb_build_object('lote', v_lote, 'filas', v_ids);
end $$;

create or replace function public.conta_cobro_pausa_acabar(p_fila uuid, p_estado text, p_estado_gc text, p_proximo date,
  p_cargos jsonb, p_porque text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.conta_cobro_pausa%rowtype;
begin
  if p_estado not in ('hecha', 'fallo') then raise exception 'Una fila se cierra como hecha o fallo.'; end if;
  update public.conta_cobro_pausa set estado = p_estado, estado_gc_despues = p_estado_gc, proximo_despues = p_proximo,
         cargos_ya_creados = coalesce(p_cargos, '[]'::jsonb), porque = p_porque, acabado_at = now()
   where id = p_fila and estado = 'en_curso'
  returning * into v;
  if not found then raise exception 'Esa fila del registro de pausas no está en curso.'; end if;
  -- La copia de la suscripción, al día ya (la lectura de GoCardless la volverá a escribir igual).
  if p_estado = 'hecha' and p_estado_gc is not null then
    update public.conta_gc_suscripcion set estado = p_estado_gc, proximo_cobro_fecha = p_proximo,
           proximo_cobro_importe = case when p_proximo is null then null else proximo_cobro_importe end
     where company_id = v.company_id and gc_id = v.gc_suscripcion_id;
  end if;
end $$;

-- 3 · El aviso del cambio -------------------------------------------------------------------------------------------------
create table if not exists public.conta_cobro_aviso_cambio (
  company_id     uuid not null references public.company(id) on delete cascade,
  gc_cliente_id  text not null,
  account_id     uuid not null references public.accounts(id) on delete cascade,
  party_id       uuid,
  para           text not null,
  asunto         text,
  gmail_id       text,
  quien_name     text,
  enviado_at     timestamptz not null default now(),
  primary key (company_id, gc_cliente_id)
);
comment on table public.conta_cobro_aviso_cambio is
  'C4 · El correo que explica al cliente que desde enero el cargo lo hace la empresa (antes de pausar su suscripción de GoCardless), una vez por cliente: a quién, cuándo y quién lo mandó.';
alter table public.conta_cobro_aviso_cambio enable row level security;
drop policy if exists conta_cobro_aviso_cambio_leer on public.conta_cobro_aviso_cambio;
create policy conta_cobro_aviso_cambio_leer on public.conta_cobro_aviso_cambio for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cobro_aviso_cambio from anon;
grant select on public.conta_cobro_aviso_cambio to authenticated;

-- Los clientes con alguna suscripción activa: su ficha, si es persona, su día de cargo y si ya tienen su aviso.
create or replace function public.conta_cobro_cambio_clientes(p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with s as (
    select s.gc_cliente_id, count(*) as subs, sum(round(s.importe * 100))::integer as al_mes_cent
      from public.conta_gc_suscripcion s where s.company_id = p_company and s.estado = 'active' and s.gc_cliente_id is not null
     group by s.gc_cliente_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'gc_cliente_id', s.gc_cliente_id, 'party_id', coalesce(cc.party_id, gc.party_id), 'nombre', coalesce(cf.legal_name, pa.name, gc.nombre),
      'correo_gc', gc.correo, 'entity_kind', cf.entity_kind, 'dia', dc.dia, 'subs', s.subs, 'al_mes_cent', s.al_mes_cent,
      'avisado_at', av.enviado_at, 'avisado_a', av.para) order by coalesce(cf.legal_name, pa.name, gc.nombre)), '[]'::jsonb)
    from s
    left join public.conta_cobro_cliente cc on cc.company_id = p_company and cc.gc_cliente_id = s.gc_cliente_id
    left join public.conta_gc_cliente gc on gc.company_id = p_company and gc.gc_id = s.gc_cliente_id
    left join public.party pa on pa.id = coalesce(cc.party_id, gc.party_id)
    left join public.customer_fiscal cf on cf.party_id = coalesce(cc.party_id, gc.party_id)
    left join public.conta_cobro_dia_cargo dc on dc.company_id = p_company and dc.party_id = coalesce(cc.party_id, gc.party_id)
    left join public.conta_cobro_aviso_cambio av on av.company_id = p_company and av.gc_cliente_id = s.gc_cliente_id
$$;

-- 4 · La pantalla -----------------------------------------------------------------------------------------------------------
create or replace function public.conta_cobro_pausa_lista(p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with g as (select account_id, entorno from public.conta_cobro_gocardless where company_id = p_company),
  ultimo as (
    select distinct on (p.gc_suscripcion_id) p.gc_suscripcion_id, p.accion, p.estado, p.creado_at, p.quien_name, p.porque
      from public.conta_cobro_pausa p where p.company_id = p_company and p.estado <> 'saltada'
     order by p.gc_suscripcion_id, p.creado_at desc
  ),
  subs as (
    select s.gc_id, s.gc_cliente_id, coalesce(c.nombre, s.gc_cliente_id) as cliente, s.nombre, round(s.importe * 100)::integer as importe_cent,
           s.estado, s.proximo_cobro_fecha, u.accion as u_accion, u.estado as u_estado, u.creado_at as u_cuando, u.quien_name as u_quien
      from public.conta_gc_suscripcion s
      left join public.conta_gc_cliente c on c.company_id = s.company_id and c.gc_id = s.gc_cliente_id
      left join ultimo u on u.gc_suscripcion_id = s.gc_id
     where s.company_id = p_company and s.estado in ('active', 'paused')
  )
  select case when not exists (select 1 from g where public.belongs_to_account(g.account_id) or public._conta_es_admin_plataforma()) then null else
    jsonb_build_object(
      'entorno', (select entorno from g),
      'puede_real', public._conta_es_admin_plataforma(),
      'avisados', (select count(*) from public.conta_cobro_aviso_cambio a where a.company_id = p_company),
      'avisados_ultimo', (select max(a.enviado_at) from public.conta_cobro_aviso_cambio a where a.company_id = p_company),
      'suscripciones', coalesce((select jsonb_agg(jsonb_build_object('gc_id', gc_id, 'gc_cliente_id', gc_cliente_id, 'cliente', cliente,
          'nombre', nombre, 'importe_cent', importe_cent, 'estado', estado, 'proximo', proximo_cobro_fecha,
          'ultimo', case when u_accion is null then null else jsonb_build_object('accion', u_accion, 'estado', u_estado, 'cuando', u_cuando, 'quien', u_quien) end)
        order by cliente, gc_id) from subs), '[]'::jsonb),
      'registro', coalesce((select jsonb_agg(r order by r->>'creado_at' desc) from (
          select jsonb_build_object('lote', p.lote, 'accion', p.accion, 'estado', p.estado, 'gc_suscripcion_id', p.gc_suscripcion_id,
            'cliente', p.cliente, 'importe_cent', p.importe_cent, 'estado_gc_antes', p.estado_gc_antes, 'estado_gc_despues', p.estado_gc_despues,
            'proximo_antes', p.proximo_antes, 'proximo_despues', p.proximo_despues, 'cargos_ya_creados', p.cargos_ya_creados,
            'porque', p.porque, 'quien', p.quien_name, 'creado_at', p.creado_at, 'entorno', p.entorno) as r
            from public.conta_cobro_pausa p where p.company_id = p_company order by p.creado_at desc limit 300) x), '[]'::jsonb)
    ) end
$$;

-- Lo último que hizo Sumied con cada suscripción (el servidor, antes de reanudar).
create or replace function public.conta_cobro_pausa_ultimo(p_company uuid, p_subs text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(gc_suscripcion_id, jsonb_build_object('accion', accion, 'estado', estado)), '{}'::jsonb) from (
    select distinct on (gc_suscripcion_id) gc_suscripcion_id, accion, estado
      from public.conta_cobro_pausa where company_id = p_company and gc_suscripcion_id = any(p_subs) and estado <> 'saltada'
     order by gc_suscripcion_id, creado_at desc) u
$$;

revoke all on function public.conta_cobro_cambio_clientes(uuid) from public, anon, authenticated;
grant execute on function public.conta_cobro_cambio_clientes(uuid) to service_role;
revoke all on function public._conta_cobro_pausa_fija() from public, anon, authenticated;
revoke all on function public.conta_cobro_pausa_empezar(uuid, text, text, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.conta_cobro_pausa_empezar(uuid, text, text, jsonb, text, uuid) to service_role;
revoke all on function public.conta_cobro_pausa_acabar(uuid, text, text, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.conta_cobro_pausa_acabar(uuid, text, text, date, jsonb, text) to service_role;
revoke all on function public.conta_cobro_pausa_ultimo(uuid, text[]) from public, anon, authenticated;
grant execute on function public.conta_cobro_pausa_ultimo(uuid, text[]) to service_role;
revoke all on function public.conta_cobro_pausa_lista(uuid) from public, anon;
grant execute on function public.conta_cobro_pausa_lista(uuid) to authenticated, service_role;
