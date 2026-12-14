-- supabase/migrations/20261214T2141_sus2_pedir_motivo.sql
--
-- SUS2 · Cliente suspendido, PR 2 de 3 (propuesta aprobada por Julio el 14/12/2026; el PR 1 es el #1189). Con un cliente
-- suspendido por impago, NADA se bloquea: presentar sus impuestos (y la Renta, cuando Sumied la presente), crearle una
-- tarea nueva o mover su ficha de etapa sigue permitido a cualquiera, pero la pantalla avisa y pide el MOTIVO, y el motivo
-- queda en la línea de tiempo del cliente. Sus tareas abiertas pasan a «En pausa por impago» (sin borrar nada) y vuelven
-- solas, como estaban, al reactivarse. Contestarle sigue permitido sin preguntar.
--
-- Por despacho (por empresa, en Ajustes › Pagos y TPV › Cliente suspendido). DE SERIE, NADA: sin fila o con las columnas
-- nuevas a nulo no se pide motivo ni se pausa ninguna tarea. Cada despacho enciende lo que quiera.
--
--   1. AÑADE a conta_recobro_suspension_ajuste cuatro columnas que admiten nulos (nulo = apagado): motivo_tareas,
--      motivo_etapas, motivo_presentar y pausar_tareas.
--   2. AÑADE a conta_crm_tarea dos columnas que admiten nulos: pausa_suspension_id (la suspensión que la pausó) y
--      pausa_antes (cómo estaba: estado, motivo y hasta de su espera), para devolverla tal cual.
--   3. AÑADE las funciones: pausar y reanudar las tareas de un cliente; el disparador que lo hace al suspender y al
--      levantar (se pone en la 2142); qué hay que preguntar antes de una tarea o una etapa (por ficha) y antes de
--      presentar (por la empresa cliente, casada por su NIF con el cliente suspendido del despacho); apuntar el motivo; y
--      leer y guardar el ajuste nuevo (al encenderlo o apagarlo se pausan o se reanudan las de los suspendidos de hoy).
--
-- Los apuntes nuevos de la línea de tiempo (motivo, tareas en pausa, tareas de vuelta) necesitan el CHECK ampliado de
-- conta_cliente_suspension_evento, que va en la 2142 (cambia en caliente).
--
-- Solo AÑADE: columnas que admiten nulos y funciones nuevas. No cambia ninguna fila ni ninguna función que exista. No
-- manda nada a ningún cliente ni escribe en Bitrix24 (eso es el PR 3). Nada en el camino del pedido. El real lo lanza
-- Julio. Vuelta atrás: supabase/vuelta-atras/20261214T2141_sus2_pedir_motivo.down.sql

-- ── 1 · Las columnas ─────────────────────────────────────────────────────────────────────────────────────────────

alter table public.conta_recobro_suspension_ajuste add column if not exists motivo_tareas boolean;
alter table public.conta_recobro_suspension_ajuste add column if not exists motivo_etapas boolean;
alter table public.conta_recobro_suspension_ajuste add column if not exists motivo_presentar boolean;
alter table public.conta_recobro_suspension_ajuste add column if not exists pausar_tareas boolean;
comment on column public.conta_recobro_suspension_ajuste.motivo_tareas is 'SUS2 · Pedir motivo al crear una tarea de un cliente suspendido (no la bloquea). Nulo = no.';
comment on column public.conta_recobro_suspension_ajuste.motivo_etapas is 'SUS2 · Pedir motivo al mover de etapa la ficha de un cliente suspendido (no lo bloquea). Nulo = no.';
comment on column public.conta_recobro_suspension_ajuste.motivo_presentar is 'SUS2 · Pedir motivo al presentar impuestos o la Renta de un cliente suspendido (no lo bloquea). Nulo = no.';
comment on column public.conta_recobro_suspension_ajuste.pausar_tareas is 'SUS2 · Al suspender, sus tareas abiertas pasan a «En pausa por impago» y vuelven solas al reactivarse. Nulo = no.';

alter table public.conta_crm_tarea add column if not exists pausa_suspension_id uuid;
alter table public.conta_crm_tarea add column if not exists pausa_antes jsonb;
comment on column public.conta_crm_tarea.pausa_suspension_id is 'SUS2 · La suspensión por impago que la dejó «En pausa por impago». Nulo si no está pausada por eso.';
comment on column public.conta_crm_tarea.pausa_antes is 'SUS2 · Cómo estaba antes de la pausa por impago ({estado, motivo, hasta}), para devolverla igual al reactivarse.';

-- ── 2 · Pausar y reanudar ────────────────────────────────────────────────────────────────────────────────────────

create or replace function public._conta_suspension_ajuste_si(p_company uuid, p_que text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select case p_que when 'tarea' then a.motivo_tareas when 'etapa' then a.motivo_etapas
                                       when 'presentar' then a.motivo_presentar when 'renta' then a.motivo_presentar
                                       when 'pausar' then a.pausar_tareas end
                     from public.conta_recobro_suspension_ajuste a where a.company_id = p_company), false)
$$;
revoke all on function public._conta_suspension_ajuste_si(uuid, text) from public, anon, authenticated;

-- Las tareas abiertas de las fichas del cliente pasan a «Esperando · En pausa por impago». Las que ya están pausadas por
-- otra suspensión, hechas o canceladas no se tocan. El disparador de las tareas deja la línea en el chat de cada una.
create or replace function public._conta_cliente_tareas_pausar(p_suspension uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare s public.conta_cliente_suspension; n int;
begin
  select * into s from public.conta_cliente_suspension where id = p_suspension and levantada_at is null;
  if s.id is null then return 0; end if;
  update public.conta_crm_tarea t
     set pausa_antes = jsonb_build_object('estado', public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at),
                                          'motivo', t.esperando_motivo, 'hasta', t.esperando_hasta),
         pausa_suspension_id = s.id, estado = 'esperando', esperando_motivo = 'En pausa por impago', esperando_hasta = null
   where t.account_id = s.account_id and t.hecha_at is null and t.archivado_at is null and t.pausa_suspension_id is null
     and public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) not in ('hecha', 'cancelada')
     and t.registro_id in (select public._conta_cliente_registros(s.account_id, s.party_id));
  get diagnostics n = row_count;
  if n > 0 then
    insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
    values (s.id, s.account_id, s.company_id, s.party_id, 'tareas_pausa',
            n || case when n = 1 then ' tarea abierta queda' else ' tareas abiertas quedan' end
              || ' «En pausa por impago». Vuelven solas, como estaban, al reactivarse.', 'Sumied');
  end if;
  return n;
end $$;
revoke all on function public._conta_cliente_tareas_pausar(uuid) from public, anon, authenticated;

-- Las tareas que pausó esta suspensión vuelven como estaban. Si alguien ya la movió a mano, se queda como la dejó (solo se
-- le quita la marca de la pausa).
create or replace function public._conta_cliente_tareas_reanudar(p_suspension uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare s public.conta_cliente_suspension; n int;
begin
  select * into s from public.conta_cliente_suspension where id = p_suspension;
  if s.id is null then return 0; end if;
  update public.conta_crm_tarea t
     set estado = coalesce(nullif(t.pausa_antes ->> 'estado', ''), 'pendiente'),
         esperando_motivo = t.pausa_antes ->> 'motivo',
         esperando_hasta = nullif(t.pausa_antes ->> 'hasta', '')::timestamptz,
         pausa_suspension_id = null, pausa_antes = null
   where t.pausa_suspension_id = s.id and t.hecha_at is null and t.archivado_at is null
     and t.estado = 'esperando' and t.esperando_motivo = 'En pausa por impago';
  get diagnostics n = row_count;
  update public.conta_crm_tarea set pausa_suspension_id = null, pausa_antes = null where pausa_suspension_id = s.id;
  if n > 0 then
    insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
    values (s.id, s.account_id, s.company_id, s.party_id, 'tareas_vuelta',
            n || case when n = 1 then ' tarea vuelve' else ' tareas vuelven' end || ' a como estaban antes de la pausa por impago.', 'Sumied');
  end if;
  return n;
end $$;
revoke all on function public._conta_cliente_tareas_reanudar(uuid) from public, anon, authenticated;

-- Disparador (la 2142 lo pone en conta_cliente_suspension): al nacer una suspensión, si la empresa lo tiene encendido, se
-- pausan sus tareas; al levantarse (al pagar o a mano), vuelven las que pausó. Nunca hace fallar la suspensión ni el
-- levantamiento: si algo falla, queda en el registro de la base.
create or replace function public._conta_cliente_suspension_tareas() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op = 'INSERT' then
      if new.levantada_at is null and public._conta_suspension_ajuste_si(new.company_id, 'pausar') then
        perform public._conta_cliente_tareas_pausar(new.id);
      end if;
    elsif new.levantada_at is not null and old.levantada_at is null then
      perform public._conta_cliente_tareas_reanudar(new.id);
    end if;
  exception when others then
    raise log 'SUS2 · las tareas de la suspensión % no se han podido pausar o reanudar: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_cliente_suspension_tareas() from public, anon, authenticated;

-- ── 3 · Qué hay que preguntar ────────────────────────────────────────────────────────────────────────────────────
-- Antes de crear una tarea o mover una etapa de una ficha: las suspensiones vivas de su cliente en empresas que piden
-- motivo para eso. Vacío = seguir sin preguntar.
create or replace function public.conta_cliente_suspension_pedir(p_cuenta uuid, p_que text, p_registro uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no está.' using errcode = 'P0002'; end if;
  if p_que not in ('tarea', 'etapa') then raise exception 'No sé qué es «%».', p_que using errcode = '22023'; end if;
  if p_registro is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('suspension_id', s.id, 'cliente', public._conta_cliente_nombre(s.party_id),
      'empresa', coalesce(nullif(btrim(c.trade_name), ''), c.legal_name),
      'deuda_cent', greatest(public._conta_cliente_debe(s.company_id, s.party_id), 0), 'desde_at', s.desde_at) order by s.desde_at)
    from public.conta_cliente_suspension s join public.company c on c.id = s.company_id
   where s.account_id = p_cuenta and s.levantada_at is null and public._conta_suspension_ajuste_si(s.company_id, p_que)
     and p_registro in (select public._conta_cliente_registros(p_cuenta, s.party_id))), '[]'::jsonb);
end $$;
revoke all on function public.conta_cliente_suspension_pedir(uuid, text, uuid) from public, anon;
grant execute on function public.conta_cliente_suspension_pedir(uuid, text, uuid) to authenticated;
comment on function public.conta_cliente_suspension_pedir(uuid, text, uuid) is
  'SUS2 · Antes de crear una tarea («tarea») o mover de etapa («etapa») una ficha del CRM: las suspensiones vivas de su cliente en empresas del despacho que piden motivo para eso. Vacío = no hay que preguntar.';

-- El NIF, para casar: sin espacios, puntos ni guiones, en mayúsculas y sin el «ES» de delante.
create or replace function public._conta_nif_casar(p text)
returns text language sql immutable set search_path = public as $$
  select nullif(regexp_replace(regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g'), '^ES(?=[0-9A-Z]{9}$)', ''), '')
$$;
revoke all on function public._conta_nif_casar(text) from public, anon;

-- Antes de presentar los impuestos de unas empresas cliente (Impuestos de tus clientes): las que son un cliente
-- suspendido de un despacho en el que está quien presenta, casadas por NIF (el del cliente en el despacho y el de su
-- empresa), y cuya empresa del despacho pide motivo para presentar.
create or replace function public.conta_cliente_suspension_pedir_presentar(p_empresas uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Hace falta entrar.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('empresa_cliente', e.id, 'suspension_id', s.id,
      'cliente', public._conta_cliente_nombre(s.party_id), 'empresa', coalesce(nullif(btrim(c.trade_name), ''), c.legal_name),
      'deuda_cent', greatest(public._conta_cliente_debe(s.company_id, s.party_id), 0), 'desde_at', s.desde_at) order by s.desde_at)
    from public.conta_cliente_suspension s
    join public.company c on c.id = s.company_id
    join public.party p on p.id = s.party_id
    join public.company e on e.id = any (coalesce(p_empresas, '{}'))
                         and public._conta_nif_casar(e.tax_id) = public._conta_nif_casar(p.tax_id)
   where s.levantada_at is null and public._conta_nif_casar(p.tax_id) is not null
     and public.belongs_to_account(s.account_id) and public._conta_suspension_ajuste_si(s.company_id, 'presentar')), '[]'::jsonb);
end $$;
revoke all on function public.conta_cliente_suspension_pedir_presentar(uuid[]) from public, anon;
grant execute on function public.conta_cliente_suspension_pedir_presentar(uuid[]) to authenticated;
comment on function public.conta_cliente_suspension_pedir_presentar(uuid[]) is
  'SUS2 · Antes de presentar impuestos de empresas cliente: cuáles son un cliente suspendido (casado por NIF) de un despacho de quien presenta, cuya empresa pide motivo para presentar. No bloquea: la pantalla pide el motivo y lo apunta.';

-- ── 4 · Apuntar el motivo ────────────────────────────────────────────────────────────────────────────────────────
-- Lo llama la pantalla DESPUÉS de hacerlo (la tarea creada, la etapa movida, el modelo presentado). Queda en la línea de
-- tiempo de cada suspensión, con quién y el motivo.
create or replace function public.conta_cliente_suspension_motivo(p_suspensiones uuid[], p_que text, p_motivo text, p_detalle text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare s public.conta_cliente_suspension; v_quien text := coalesce(public.conta_nombre_actor(), 'alguien del despacho'); n int := 0; v_que text;
begin
  if auth.uid() is null then raise exception 'Hace falta entrar.' using errcode = '42501'; end if;
  v_que := case p_que when 'tarea' then 'Tarea nueva' when 'etapa' then 'Cambio de etapa' when 'presentar' then 'Presentación a Hacienda'
                      when 'renta' then 'Renta presentada' end;
  if v_que is null then raise exception 'No sé qué es «%».', p_que using errcode = '22023'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribe el motivo (al menos 3 letras): queda en la línea de tiempo del cliente.' using errcode = '22023'; end if;
  if length(p_motivo) > 500 then raise exception 'El motivo es demasiado largo (500 letras como mucho).' using errcode = '22023'; end if;
  if coalesce(array_length(p_suspensiones, 1), 0) = 0 then raise exception 'No hay ninguna suspensión a la que apuntarlo.' using errcode = '22023'; end if;
  for s in select * from public.conta_cliente_suspension where id = any (p_suspensiones) loop
    if not public.belongs_to_account(s.account_id) then raise exception 'Esa suspensión no está.' using errcode = 'P0002'; end if;
    insert into public.conta_cliente_suspension_evento (suspension_id, account_id, company_id, party_id, tipo, texto, quien)
    values (s.id, s.account_id, s.company_id, s.party_id, 'motivo',
            left(v_que || ' con el cliente suspendido'
                 || case when nullif(btrim(coalesce(p_detalle, '')), '') is not null then ' (' || left(btrim(p_detalle), 300) || ')' else '' end
                 || ', por ' || v_quien || '. Motivo: ' || btrim(p_motivo), 1000), v_quien);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Esa suspensión no está.' using errcode = 'P0002'; end if;
  return n;
end $$;
revoke all on function public.conta_cliente_suspension_motivo(uuid[], text, text, text) from public, anon;
grant execute on function public.conta_cliente_suspension_motivo(uuid[], text, text, text) to authenticated;
comment on function public.conta_cliente_suspension_motivo(uuid[], text, text, text) is
  'SUS2 · Apunta en la línea de tiempo de cada suspensión el motivo con el que alguien siguió adelante (tarea nueva, cambio de etapa, presentación o Renta) con el cliente suspendido. Motivo de 3 a 500 letras.';

-- ── 5 · El ajuste nuevo ──────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_cliente_suspension_bloqueos_leer(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_suspension_ajuste;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_suspension_ajuste where company_id = p_company;
  return jsonb_build_object(
    'motivo_tareas', coalesce(a.motivo_tareas, false), 'motivo_etapas', coalesce(a.motivo_etapas, false),
    'motivo_presentar', coalesce(a.motivo_presentar, false), 'pausar_tareas', coalesce(a.pausar_tareas, false),
    'suspendidos', (select count(*) from public.conta_cliente_suspension s where s.company_id = p_company and s.levantada_at is null),
    'en_pausa', (select count(*) from public.conta_crm_tarea t join public.conta_cliente_suspension s on s.id = t.pausa_suspension_id
                  where s.company_id = p_company and s.levantada_at is null and t.estado = 'esperando'),
    'puedo_cambiar', public.current_user_is_admin_of(v_cuenta));
end $$;
revoke all on function public.conta_cliente_suspension_bloqueos_leer(uuid) from public, anon;
grant execute on function public.conta_cliente_suspension_bloqueos_leer(uuid) to authenticated;

create or replace function public.conta_cliente_suspension_bloqueos_guardar(p_company uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_antes boolean; v_ahora boolean; s record; n int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then raise exception 'Solo un administrador cambia qué se pide con un cliente suspendido.' using errcode = '42501'; end if;
  v_antes := public._conta_suspension_ajuste_si(p_company, 'pausar');
  v_ahora := coalesce((p_datos ->> 'pausar_tareas')::boolean, false);
  insert into public.conta_recobro_suspension_ajuste as t (company_id, account_id, motivo_tareas, motivo_etapas, motivo_presentar, pausar_tareas,
                                                          cambiado_at, cambiado_por, cambiado_nombre)
  values (p_company, v_cuenta, coalesce((p_datos ->> 'motivo_tareas')::boolean, false), coalesce((p_datos ->> 'motivo_etapas')::boolean, false),
          coalesce((p_datos ->> 'motivo_presentar')::boolean, false), v_ahora, now(), auth.uid(), public.conta_nombre_actor())
  on conflict (company_id) do update set motivo_tareas = excluded.motivo_tareas, motivo_etapas = excluded.motivo_etapas,
     motivo_presentar = excluded.motivo_presentar, pausar_tareas = excluded.pausar_tareas,
     cambiado_at = excluded.cambiado_at, cambiado_por = excluded.cambiado_por, cambiado_nombre = excluded.cambiado_nombre;
  -- Encender o apagar la pausa vale también para los que ya están suspendidos hoy.
  if v_ahora is distinct from v_antes then
    for s in select id from public.conta_cliente_suspension where company_id = p_company and levantada_at is null loop
      n := n + case when v_ahora then public._conta_cliente_tareas_pausar(s.id) else public._conta_cliente_tareas_reanudar(s.id) end;
    end loop;
  end if;
  return public.conta_cliente_suspension_bloqueos_leer(p_company) || jsonb_build_object('tareas_movidas', n);
end $$;
revoke all on function public.conta_cliente_suspension_bloqueos_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_cliente_suspension_bloqueos_guardar(uuid, jsonb) to authenticated;
comment on function public.conta_cliente_suspension_bloqueos_guardar(uuid, jsonb) is
  'SUS2 · Guarda por empresa qué se pide con un cliente suspendido (motivo en tareas, etapas y presentaciones) y si sus tareas se pausan. Solo administradores. Al encender o apagar la pausa, se aplica a los suspendidos de hoy.';
