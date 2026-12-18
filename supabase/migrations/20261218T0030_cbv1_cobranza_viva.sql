-- supabase/migrations/20261218T0030_cbv1_cobranza_viva.sql
--
-- CBV1 · Cobranza viva, entrega 1 (Julio, 17/12: «la cobranza está siendo un dolor de cabeza»). Hoy, cada fin de mes,
-- alguien abre a mano en Bitrix24 una tarea «COBRANZA FIN DE MES · Cartera de X» y pega en su chat la lista de quién debe,
-- que se queda vieja nada más pegarla. Aquí la tarea nace sola, una por responsable de cartera, y dentro lleva la LISTA
-- VIVA de sus clientes con deuda, leída en el momento de abrirla.
--
-- SOLO AÑADE (tablas y funciones nuevas; se puede pasar dos veces). No cambia ninguna fila que exista: todo nace APAGADO.
-- AÑADE:
--   · conta_crm_cobranza_ajuste (por CUENTA): encendida (false de serie), la plantilla de pasos y en cuántos días vence.
--   · conta_crm_cobranza_mes: la tarea de cobranza de un responsable en un mes. Única por (cuenta, responsable, mes): generar
--     dos veces no crea dos tareas.
--   · _conta_crm_cobranza_plantilla(cuenta): la plantilla «Cobranza fin de mes» de la cuenta (la del ajuste; si no hay, la
--     que se llama así; si no, la crea con los pasos de Bitrix24). Es una plantilla más: el despacho la cambia en Tareas.
--   · _conta_crm_cobranza_responsables(cuenta): quién lleva cartera (responsable vigente de FD10 o de una ficha del CRM),
--     activo.
--   · _conta_crm_cobranza_con_deuda(cuenta, cliente): si el cliente tiene algo que revisar (una cuota de GoCardless
--     devuelta o sin cargar en un recibo vivo desde el 01/11, o deuda anterior apuntada y sin pagar). Solo decide si
--     nace la tarea; la cifra la da la lista.
--   · conta_crm_cobranza_generar(cuenta, mes): crea, con la plantilla, la tarea de cada responsable que tenga algún cliente
--     con deuda en su cartera (conta_crm_cartera_de). Idempotente. Devuelve los recuentos (regla 8).
--   · conta_crm_cobranza_lista(tarea): SOLO LEE. Las cuotas de conta_impagados (la misma RPC y la misma vara que «Te
--     deben» de Recibos y cobros) de las empresas que cobran de la cuenta, solo de los clientes de la cartera; y, de cada
--     cliente, el último aviso de impagado enviado, si está suspendido y la última nota o llamada de su ficha. El motor de
--     impagados (supabase/functions/_shared/cobros) clasifica en la pantalla, como en Recibos y cobros.
--   · conta_crm_cobranza_ajuste_guardar(cuenta, encendida, días): solo administradores del CRM.
--   · conta_crm_cobranza_dia(): la llama pg_cron cada día; el último día hábil del mes (Madrid) genera en las cuentas con
--     la cobranza encendida. Mientras ninguna la encienda, no hace nada.
-- Los cobros y la facturación (cuenta A) solo se LEEN: conta_impagados, conta_recibo_control, conta_deuda_anterior,
-- _conta_cuota_devuelta_pagada, conta_recobro_aviso y conta_cliente_suspension. Ni una escritura ni un cambio en ellos.
-- Todo con account_id (regla 9). Fechas en Europe/Madrid (regla 4). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261218T0030_cbv1_cobranza_viva.down.sql

-- ── 1 · Las tablas ──────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_cobranza_ajuste (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  encendida boolean not null default false,
  plantilla_id uuid references public.conta_crm_tarea_plantilla(id) on delete set null,
  dias_vence integer not null default 10 check (dias_vence between 1 and 31),
  cambiado_at timestamptz,
  cambiado_por uuid
);
comment on table public.conta_crm_cobranza_ajuste is
  'CBV1 · Cobranza viva por cuenta: encendida (apagada de serie), plantilla de pasos y días hasta el vencimiento. Se cambia con conta_crm_cobranza_ajuste_guardar.';
alter table public.conta_crm_cobranza_ajuste enable row level security;
drop policy if exists conta_crm_cobranza_ajuste_leer on public.conta_crm_cobranza_ajuste;
create policy conta_crm_cobranza_ajuste_leer on public.conta_crm_cobranza_ajuste for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke insert, update, delete on public.conta_crm_cobranza_ajuste from anon, authenticated;

create table if not exists public.conta_crm_cobranza_mes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  responsable_id uuid not null,
  mes text not null check (mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  tarea_id uuid not null references public.conta_crm_tarea(id) on delete cascade,
  clientes integer not null default 0,
  creado_at timestamptz not null default now(),
  constraint conta_crm_cobranza_mes_unica unique (account_id, responsable_id, mes)
);
create index if not exists conta_crm_cobranza_mes_tarea_idx on public.conta_crm_cobranza_mes (tarea_id);
comment on table public.conta_crm_cobranza_mes is
  'CBV1 · La tarea de cobranza de fin de mes de un responsable de cartera. Una por (cuenta, responsable, mes). La lista viva la da conta_crm_cobranza_lista.';
alter table public.conta_crm_cobranza_mes enable row level security;
drop policy if exists conta_crm_cobranza_mes_leer on public.conta_crm_cobranza_mes;
create policy conta_crm_cobranza_mes_leer on public.conta_crm_cobranza_mes for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke insert, update, delete on public.conta_crm_cobranza_mes from anon, authenticated;

-- ── 2 · La plantilla de la cuenta ────────────────────────────────────────────────────────────────────────────────────
-- Los pasos son los de la tarea de Bitrix24. Se crea una vez; luego es del despacho.
create or replace function public._conta_crm_cobranza_plantilla(p_cuenta uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_dias integer;
begin
  select a.plantilla_id, a.dias_vence into v_id, v_dias from public.conta_crm_cobranza_ajuste a where a.account_id = p_cuenta;
  if v_id is not null and exists (select 1 from public.conta_crm_tarea_plantilla p
                                   where p.id = v_id and p.account_id = p_cuenta and p.archivado_at is null) then
    return v_id;
  end if;
  select p.id into v_id from public.conta_crm_tarea_plantilla p
   where p.account_id = p_cuenta and p.nombre = 'Cobranza fin de mes' and p.archivado_at is null;
  if v_id is null then
    insert into public.conta_crm_tarea_plantilla (account_id, nombre, titulo, detalle, prioridad, dias_vence, etiquetas, listas)
    values (p_cuenta, 'Cobranza fin de mes', 'Cobranza fin de mes',
            'La lista de clientes con deuda está en la pestaña «Cobranza» de esta tarea y se actualiza sola: cada cliente se tacha cuando entra su cobro.',
            1, coalesce(v_dias, 10), array['cobranza'],
            jsonb_build_array(jsonb_build_object('nombre', 'Pasos de la cobranza', 'puntos', jsonb_build_array(
              'Leer la carta de recordatorio',
              'Enviar la carta de nivel 1',
              'Revisar los casos marcados',
              'Llamar a bajas y morosos',
              'Anotar el resultado en la ficha del cliente',
              'Avisar de los cobros recibidos'))))
    on conflict (account_id, nombre) do nothing
    returning id into v_id;
    if v_id is null then
      select p.id into v_id from public.conta_crm_tarea_plantilla p where p.account_id = p_cuenta and p.nombre = 'Cobranza fin de mes';
    end if;
  end if;
  return v_id;
end $$;

-- ── 3 · Quién lleva cartera y quién debe ─────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_crm_cobranza_responsables(p_cuenta uuid)
returns table (user_id uuid, nombre text)
language sql stable security definer set search_path = public as $$
  select u.user_id, coalesce(nullif(btrim(pr.display_name), ''), 'Sin nombre') nombre
    from (select r.user_id from public.conta_crm_cliente_responsable r
           where r.account_id = p_cuenta and r.estado = 'vigente' and r.user_id is not null
          union
          select g.responsable_id from public.conta_crm_registro g
           where g.account_id = p_cuenta and g.responsable_id is not null and g.party_id is not null and g.archivado_at is null) u
    join public.user_profiles pr on pr.user_id = u.user_id and pr.account_id = p_cuenta
   where public._conta_crm_usuario_activo(p_cuenta, u.user_id)
$$;

create or replace function public._conta_crm_cobranza_con_deuda(p_cuenta uuid, p_party uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
           select 1 from public.conta_recibo_control r
             join public.company c on c.id = r.company_id and c.account_id = p_cuenta
             cross join lateral jsonb_array_elements(r.lineas) x
            where r.party_id = p_party and r.mes >= '2026-11' and r.estado not in ('pagado', 'incobrable', 'anulado')
              and x->>'via' = 'gocardless' and x->>'clase' in ('devuelto', 'sin_cargo'))
      or exists (
           select 1 from public.conta_deuda_anterior d
             join public.company c on c.id = d.company_id and c.account_id = p_cuenta
            where d.party_id = p_party and d.quitada_at is null
              and not exists (select 1 from public._conta_cuota_devuelta_pagada(d.company_id, 'deuda:' || d.id::text)))
$$;

-- ── 4 · Generar las tareas de un mes ─────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_cobranza_generar(p_cuenta uuid, p_mes text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_mes text := coalesce(nullif(btrim(p_mes), ''), to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM'));
  v_plantilla uuid; v_dias integer; r record; v_n integer; v_tarea uuid;
  v_creadas integer := 0; v_ya integer := 0; v_sin integer := 0; v_resp integer := 0; v_quienes jsonb := '[]';
begin
  if auth.uid() is not null and not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo quien cambia los ajustes del CRM genera la cobranza.' using errcode = '42501';
  end if;
  if v_mes !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'El mes va como AAAA-MM.' using errcode = '22023';
  end if;
  v_plantilla := public._conta_crm_cobranza_plantilla(p_cuenta);
  select coalesce(a.dias_vence, 10) into v_dias from public.conta_crm_cobranza_ajuste a where a.account_id = p_cuenta;
  v_dias := coalesce(v_dias, 10);
  for r in select * from public._conta_crm_cobranza_responsables(p_cuenta) order by 2 loop
    v_resp := v_resp + 1;
    if exists (select 1 from public.conta_crm_cobranza_mes m where m.account_id = p_cuenta and m.responsable_id = r.user_id and m.mes = v_mes) then
      v_ya := v_ya + 1;
      continue;
    end if;
    select count(*) into v_n from public.conta_crm_cartera_de(p_cuenta, r.user_id) c(party_id)
     where public._conta_crm_cobranza_con_deuda(p_cuenta, c.party_id);
    if v_n = 0 then
      v_sin := v_sin + 1;
      continue;
    end if;
    v_tarea := public.conta_crm_tarea_desde_plantilla(v_plantilla, jsonb_build_object(
      'titulo', 'Cobranza fin de mes · Cartera de ' || r.nombre,
      'responsable_id', r.user_id,
      'vence_at', ((now() at time zone 'Europe/Madrid')::date + v_dias + time '18:00') at time zone 'Europe/Madrid'));
    insert into public.conta_crm_cobranza_mes (account_id, responsable_id, mes, tarea_id, clientes)
    values (p_cuenta, r.user_id, v_mes, v_tarea, v_n)
    on conflict (account_id, responsable_id, mes) do nothing;
    v_creadas := v_creadas + 1;
    v_quienes := v_quienes || jsonb_build_object('nombre', r.nombre, 'clientes', v_n, 'tarea_id', v_tarea);
  end loop;
  return jsonb_build_object('mes', v_mes, 'responsables', v_resp, 'creadas', v_creadas, 'ya_estaban', v_ya,
                            'sin_deuda', v_sin, 'tareas', v_quienes);
end $$;

-- ── 5 · La lista viva de una tarea (SOLO LEE) ────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_cobranza_lista(p_tarea uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.conta_crm_cobranza_mes; v_cartera uuid[]; v_emp record; v_imp jsonb; v_empresas jsonb := '[]';
  v_partes uuid[] := '{}'; v_clientes jsonb;
begin
  select * into m from public.conta_crm_cobranza_mes where tarea_id = p_tarea;
  if m.id is null then
    raise exception 'Esa tarea no es de cobranza.' using errcode = 'P0002';
  end if;
  if not (m.account_id = any (public.current_user_account_ids()::uuid[])) or not public._conta_crm_tarea_permiso(p_tarea, false) then
    raise exception 'No puedes ver esta tarea.' using errcode = '42501';
  end if;
  v_cartera := array(select c from public.conta_crm_cartera_de(m.account_id, m.responsable_id) c);
  -- Las empresas que cobran en la cuenta: las que tienen recibos o deuda anterior apuntada.
  for v_emp in
    select distinct e.company_id from (
      select r.company_id from public.conta_recibo_control r where r.party_id = any (v_cartera)
      union select d.company_id from public.conta_deuda_anterior d where d.party_id = any (v_cartera)) e
    join public.company c on c.id = e.company_id and c.account_id = m.account_id
  loop
    v_imp := public.conta_impagados(v_emp.company_id, null);
    v_empresas := v_empresas || jsonb_build_object(
      'company_id', v_emp.company_id, 'empresa', v_imp->'empresa', 'hoy', v_imp->'hoy', 'desde', v_imp->'desde',
      'cuotas', coalesce((select jsonb_agg(q) from jsonb_array_elements(v_imp->'cuotas') q
                           where (q->>'party_id')::uuid = any (v_cartera)), '[]'),
      'cobros_sin_cuota', coalesce((select jsonb_agg(s) from jsonb_array_elements(coalesce(v_imp->'cobros_sin_cuota', '[]')) s
                                     where (s->>'party_id')::uuid = any (v_cartera)), '[]'));
  end loop;
  select coalesce(array_agg(distinct (q->>'party_id')::uuid), '{}') into v_partes
    from jsonb_array_elements(v_empresas) e, jsonb_array_elements(e->'cuotas') q;
  select coalesce(jsonb_agg(jsonb_build_object(
           'party_id', p.id,
           'nombre', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'),
           'aviso', (select jsonb_build_object('n', a.n, 'de', a.de, 'at', a.creado_at)
                       from public.conta_recobro_aviso a join public.conta_recibo_control rc on rc.id = a.recibo_id
                      where rc.party_id = p.id and a.account_id = m.account_id and a.estado = 'enviado'
                      order by a.creado_at desc limit 1),
           'suspendido_desde', (select s.desde_at from public.conta_cliente_suspension s
                                 where s.party_id = p.id and s.account_id = m.account_id and s.levantada_at is null
                                 order by s.desde_at desc limit 1),
           'gestion', (select jsonb_build_object('tipo', n.tipo, 'texto', left(n.texto, 160), 'at', n.creado_at)
                         from public.conta_crm_cliente_nota n
                        where n.party_id = p.id and n.account_id = m.account_id and n.borrado_at is null and n.tipo in ('nota', 'llamada')
                        order by n.creado_at desc limit 1)) order by p.name), '[]')
    into v_clientes
    from public.party p where p.id = any (v_partes) and p.account_id = m.account_id;
  return jsonb_build_object(
    'tarea_id', p_tarea, 'mes', m.mes, 'responsable_id', m.responsable_id,
    'responsable', (select coalesce(nullif(btrim(pr.display_name), ''), 'Sin nombre') from public.user_profiles pr
                     where pr.user_id = m.responsable_id and pr.account_id = m.account_id limit 1),
    'abierta_el', (m.creado_at at time zone 'Europe/Madrid')::date,
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'cartera', coalesce(array_length(v_cartera, 1), 0),
    'empresas', v_empresas, 'clientes', v_clientes);
end $$;

-- ── 6 · El ajuste ────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_cobranza_ajuste_guardar(p_cuenta uuid, p_encendida boolean, p_dias integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.conta_crm_cobranza_ajuste;
begin
  if not public._conta_crm_admin_de(p_cuenta) then
    raise exception 'Solo quien cambia los ajustes del CRM enciende la cobranza.' using errcode = '42501';
  end if;
  insert into public.conta_crm_cobranza_ajuste (account_id, encendida, dias_vence, cambiado_at, cambiado_por)
  values (p_cuenta, coalesce(p_encendida, false), coalesce(p_dias, 10), now(), auth.uid())
  on conflict (account_id) do update set encendida = coalesce(p_encendida, conta_crm_cobranza_ajuste.encendida),
    dias_vence = coalesce(p_dias, conta_crm_cobranza_ajuste.dias_vence), cambiado_at = now(), cambiado_por = auth.uid()
  returning * into a;
  update public.conta_crm_cobranza_ajuste set plantilla_id = public._conta_crm_cobranza_plantilla(p_cuenta)
   where account_id = p_cuenta and plantilla_id is null;
  return jsonb_build_object('encendida', a.encendida, 'dias_vence', a.dias_vence);
end $$;

-- ── 7 · El día: el último día hábil del mes, en Madrid ───────────────────────────────────────────────────────────────
create or replace function public._conta_crm_cobranza_ultimo_habil(p_dia date) returns date
language sql immutable set search_path = public as $$
  select max(d)::date from generate_series(date_trunc('month', p_dia), date_trunc('month', p_dia) + interval '1 month - 1 day', interval '1 day') d
   where extract(isodow from d) < 6
$$;

create or replace function public.conta_crm_cobranza_dia() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; a record; v_salida jsonb := '[]';
begin
  if v_hoy <> public._conta_crm_cobranza_ultimo_habil(v_hoy) then
    return jsonb_build_object('hoy', v_hoy, 'toca', false);
  end if;
  for a in select account_id from public.conta_crm_cobranza_ajuste where encendida loop
    begin
      v_salida := v_salida || jsonb_build_object('cuenta', a.account_id,
                                                 'generado', public.conta_crm_cobranza_generar(a.account_id, to_char(v_hoy, 'YYYY-MM')));
    exception when others then
      raise warning 'CBV1 cobranza de la cuenta %: %', a.account_id, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('hoy', v_hoy, 'toca', true, 'cuentas', v_salida);
end $$;

-- ── 8 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_cobranza_plantilla(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_cobranza_responsables(uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_cobranza_con_deuda(uuid, uuid) from public, anon, authenticated;
revoke all on function public._conta_crm_cobranza_ultimo_habil(date) from public, anon;
revoke all on function public.conta_crm_cobranza_dia() from public, anon, authenticated;
grant execute on function public.conta_crm_cobranza_dia() to service_role;
revoke all on function public.conta_crm_cobranza_generar(uuid, text) from public, anon;
grant execute on function public.conta_crm_cobranza_generar(uuid, text) to authenticated, service_role;
revoke all on function public.conta_crm_cobranza_lista(uuid) from public, anon;
grant execute on function public.conta_crm_cobranza_lista(uuid) to authenticated;
revoke all on function public.conta_crm_cobranza_ajuste_guardar(uuid, boolean, integer) from public, anon;
grant execute on function public.conta_crm_cobranza_ajuste_guardar(uuid, boolean, integer) to authenticated;
grant select on public.conta_crm_cobranza_ajuste, public.conta_crm_cobranza_mes to authenticated;

-- ── 9 · pg_cron: cada día a las 07:41 UTC (08:41 o 09:41 en Madrid). Sin cuentas encendidas, no hace nada ─────────────
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-cobranza') then perform cron.unschedule('conta-crm-cobranza'); end if;
    perform cron.schedule('conta-crm-cobranza', '41 7 * * *', $cron$select public.conta_crm_cobranza_dia()$cron$);
  end if;
end $$;
