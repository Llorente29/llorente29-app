-- supabase/migrations/20261213T1835_ban2_remesas_gocardless.sql
--
-- BAN2 (13/12) · «Revisar el banco» de un autónomo en estimación: las remesas de GoCardless. Hasta ahora salían como «Sumied
-- no sabe qué es: elige la acción», y Sumied ya las conoce: cada remesa es un payout de conta_gc_payout (llegada, importe
-- neto, comisión), sus cobros están en conta_gc_cobro y su atadura a las facturas emitidas en conta_gc_cobro_factura. Las
-- facturas emitidas en Sumied entran solas en el libro de ingresos (Julio, 13/12): casar la remesa no añade nada al libro.
--
-- Qué hace:
--   1. Casar sola cada remesa con su payout. QUÉ payout es cada abono lo decide el mismo criterio de Bancos del plan general
--      (abonoDeGocardless, supabase/functions/_shared/bancos/conciliacion.ts: el neto exacto, la llegada ese día o en los 4
--      de alrededor, el banco nombra a GoCardless y no hay otro igual), que corre en la pantalla con los payouts de la
--      empresa; o el casado que ya hizo el agente de Bancos (conta_gc_payout.match_id, que rellena
--      conta_abono_gocardless_casar): ese casado NO se toca, solo se lee para saber qué movimiento es qué remesa.
--      conta_banco_est_remesas_casar apunta la decisión y la vuelve a comprobar aquí (misma empresa y cuenta, mismo
--      importe, ± 4 días, el payout sin usar por otro movimiento): un casado de estimación es una fila «casado» de
--      conta_banco_revision con las facturas emitidas de sus cobros (documento_ids, como un cobro casado con una factura del
--      libro) y el payout (gc_payout_id, columna nueva). Sin ninguna factura en el libro no se casa: lo dice la pantalla.
--   2. La comisión de cada remesa es un gasto: queda «Por aprobar» (conta_banco_comision, tabla nueva), con GoCardless de
--      tercero, el grupo 21 propuesto y su porqué. NUNCA entra sola: entra en el libro al aprobarla, como otro gasto, por la
--      función de siempre (conta_otro_guardar_entero). «Aprobar también los próximos iguales» no se ofrece para comisiones:
--      cambian en cada remesa y un margen sobre un importe fijo no sirve (lo dice la pantalla).
--   3. Procesar (conta_banco_est_comision_procesar) y Deshacer (conta_banco_est_deshacer_remesas) que llevan también las
--      comisiones, en la misma transacción que lo de BAN1 (llaman a conta_banco_est_procesar / _deshacer, sin cambiarlas).
--
-- SOLO AÑADE (el analizador lo dice «sigue»): una columna que admite nulos y su índice parcial (conta_banco_revision,
-- tabla pequeña y fuera del camino del pedido), una tabla nueva y funciones nuevas. No cambia ninguna función ni ningún
-- dato que exista. Se puede pasar dos veces seguidas (if not exists, create or replace).
-- Vuelta atrás: supabase/vuelta-atras/20261213T1835_ban2_remesas_gocardless.down.sql

-- ── 1. El payout de un casado ──────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_banco_revision add column if not exists gc_payout_id text;
comment on column public.conta_banco_revision.gc_payout_id is
  'BAN2 · La remesa de GoCardless (conta_gc_payout.gc_id) con la que se casó este abono. Un payout se casa con un solo movimiento.';
create unique index if not exists conta_banco_revision_payout on public.conta_banco_revision (company_id, gc_payout_id)
  where gc_payout_id is not null and estado = 'casado';

-- ── 2. Las comisiones de las remesas ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_banco_comision (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- El abono de la remesa (una comisión por remesa).
  movement_id uuid not null unique references public.bank_movement(id) on delete cascade,
  gc_payout_id text not null,
  fecha date not null,
  importe numeric(14,2) not null check (importe > 0),
  -- por_aprobar: NO está en el libro. aprobado: está en el libro (otro_id). apartado: no es un gasto.
  estado text not null default 'por_aprobar' check (estado in ('por_aprobar', 'aprobado', 'apartado')),
  grupo text not null check (grupo ~ '^[0-9]{2}$'),
  concepto text not null check (char_length(btrim(concepto)) between 1 and 40),
  porque text not null check (char_length(btrim(porque)) > 0),
  otro_id uuid references public.conta_otro_movimiento(id) on delete set null,
  lote uuid,
  quien uuid,
  quien_nombre text,
  decidida_en timestamptz,
  creada_en timestamptz not null default now(),
  constraint conta_banco_comision_libro check (estado <> 'aprobado' or otro_id is not null)
);
create index if not exists conta_banco_comision_empresa on public.conta_banco_comision (company_id, estado);
create index if not exists conta_banco_comision_lote on public.conta_banco_comision (lote) where lote is not null;
comment on table public.conta_banco_comision is
  'BAN2 · La comisión que GoCardless descuenta de cada remesa casada en «Revisar el banco» (estimación): un gasto que Sumied propone (grupo 21, tercero GoCardless) y que solo entra en el libro cuando una persona lo aprueba (otro_id, por conta_otro_guardar_entero). apartado: no es un gasto.';
alter table public.conta_banco_comision enable row level security;
drop policy if exists conta_banco_comision_leer on public.conta_banco_comision;
create policy conta_banco_comision_leer on public.conta_banco_comision for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_banco_comision from anon, authenticated;
grant select on public.conta_banco_comision to authenticated;
grant all on public.conta_banco_comision to service_role;

-- ── 3. Casar las remesas ───────────────────────────────────────────────────────────────────────────────────────────────
-- p_casar: [{movimiento, payout}] (lo que la pantalla ha decidido con abonoDeGocardless o con el casado de Bancos). Lo que
-- no pase las comprobaciones se salta con su porqué (no rompe la pasada). Lo que ya tiene revisión no se toca.
create or replace function public.conta_banco_est_remesas_casar(p_company uuid, p_casar jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x record;
  m public.bank_movement;
  p public.conta_gc_payout;
  v_ids uuid[];
  v_cobros int;
  v_con int;
  v_dia text;
  n_casadas int := 0;
  n_comisiones int := 0;
  v_saltadas jsonb := '[]'::jsonb;
  v_motivo text;
begin
  if p_casar is null or jsonb_typeof(p_casar) <> 'array' then raise exception 'No hay remesas que casar.' using errcode = '22023'; end if;
  for x in select value from jsonb_array_elements(p_casar) loop
    v_motivo := null;
    select * into m from public.bank_movement
     where id = nullif(x.value ->> 'movimiento', '')::uuid and company_id = p_company and account_id = v_account for update;
    select * into p from public.conta_gc_payout where company_id = p_company and account_id = v_account and gc_id = x.value ->> 'payout' for update;
    if m.id is null then v_motivo := 'ese movimiento no es de esta empresa';
    elsif p.gc_id is null then v_motivo := 'esa remesa de GoCardless no es de esta empresa';
    elsif exists (select 1 from public.conta_banco_revision v where v.movement_id = m.id) then v_motivo := 'ya está revisado';
    elsif m.amount <= 0 or m.status = 'posible_repetido' then v_motivo := 'no es un abono que se revise';
    elsif coalesce(p.estado, '') <> 'paid' or coalesce(p.moneda, '') <> 'EUR' or p.llegada is null then v_motivo := 'la remesa no está pagada en euros';
    elsif round(p.importe, 2) <> round(m.amount, 2) then
      v_motivo := format('GoCardless abonó %s y el movimiento es de %s', public._conta_banco_est_eur(p.importe), public._conta_banco_est_eur(m.amount));
    elsif abs(p.llegada - m.op_date) > 4 then v_motivo := format('la remesa llegaba el %s, a más de 4 días', to_char(p.llegada, 'DD/MM'));
    elsif exists (select 1 from public.conta_banco_revision v where v.company_id = p_company and v.gc_payout_id = p.gc_id and v.estado = 'casado') then
      v_motivo := 'esa remesa ya está casada con otro movimiento';
    elsif exists (select 1 from public.bank_match b where b.id = p.match_id and b.status = 'vivo' and b.movement_id <> m.id) then
      v_motivo := 'Bancos ya casó esa remesa con otro movimiento';
    elsif exists (select 1 from public.bank_match b where b.movement_id = m.id and b.status = 'vivo' and b.id is distinct from p.match_id) then
      v_motivo := 'Bancos ya casó este movimiento con otra cosa';
    end if;
    if v_motivo is null then
      -- Las facturas emitidas (en el libro) de sus cobros, sin las que ya estén casadas con otro movimiento.
      select count(distinct g.gc_id), count(distinct g.gc_id) filter (where ci.id is not null), array_agg(distinct ci.id) filter (where ci.id is not null)
        into v_cobros, v_con, v_ids
        from public.conta_gc_cobro g
        left join public.conta_gc_cobro_factura f on f.company_id = g.company_id and f.gc_id = g.gc_id
        left join public.customer_invoice ci on ci.id = f.invoice_id and ci.company_id = p_company and ci.account_id = v_account and ci.status = 'emitida'
             and not exists (select 1 from public.conta_banco_revision z where z.company_id = p_company and z.documento = 'emitida' and z.documento_ids @> array[ci.id] and z.estado = 'casado')
       where g.company_id = p_company and g.account_id = v_account and g.payout_gc_id = p.gc_id;
      if coalesce(cardinality(v_ids), 0) = 0 then
        v_motivo := case when coalesce(v_cobros, 0) = 0 then 'la remesa no tiene cobros leídos de GoCardless'
                         when v_cobros = 1 then 'su único cobro no tiene una factura en el libro'
                         else format('ninguno de sus %s cobros tiene una factura en el libro', v_cobros) end;
      end if;
    end if;
    if v_motivo is not null then
      v_saltadas := v_saltadas || jsonb_build_object('movimiento', x.value ->> 'movimiento', 'payout', x.value ->> 'payout', 'porque', v_motivo);
      continue;
    end if;
    v_dia := to_char(p.llegada, 'DD/MM');
    insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, documento, documento_ids, gc_payout_id, porque, quien_nombre)
    values (m.id, v_account, p_company, 'casado', 'factura', 'sumied', 'emitida', v_ids, p.gc_id,
      format('Remesa de GoCardless del %s · %s %s de facturas que ya están en el libro', v_dia, v_con, case when v_con = 1 then 'cobro' else 'cobros' end), 'Sumied');
    n_casadas := n_casadas + 1;
    if coalesce(p.comision, 0) > 0 then
      insert into public.conta_banco_comision (account_id, company_id, movement_id, gc_payout_id, fecha, importe, grupo, concepto, porque)
      values (v_account, p_company, m.id, p.gc_id, p.llegada, p.comision, '21', 'Comisión GoCardless · remesa ' || v_dia,
        format('GoCardless se quedó %s de la remesa del %s (abonó %s). Comisión del cobro: gasto financiero, grupo 21. No entra en el libro hasta que alguien la apruebe.',
          public._conta_banco_est_eur(p.comision), v_dia, public._conta_banco_est_eur(p.importe)))
      on conflict (movement_id) do nothing;
      if found then n_comisiones := n_comisiones + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('casadas', n_casadas, 'comisiones', n_comisiones, 'saltadas', v_saltadas,
    'texto', format('%s %s de GoCardless %s con sus cobros (las facturas ya están en el libro) y %s %s por aprobar.',
      n_casadas, case when n_casadas = 1 then 'remesa' else 'remesas' end, case when n_casadas = 1 then 'casada' else 'casadas' end,
      n_comisiones, case when n_comisiones = 1 then 'comisión' else 'comisiones' end));
end $$;
comment on function public.conta_banco_est_remesas_casar(uuid, jsonb) is
  'BAN2 · Casa cada abono con su remesa de GoCardless ([{movimiento, payout}], decidido con el criterio de Bancos): vuelve a comprobar empresa, cuenta, importe exacto, ± 4 días y que el payout no esté usado; apunta el casado (conta_banco_revision, estado casado, con las facturas emitidas de sus cobros y gc_payout_id) y deja su comisión «Por aprobar» (conta_banco_comision). No toca bank_match. Devuelve casadas, comisiones, saltadas (con su porqué) y la frase.';
revoke all on function public.conta_banco_est_remesas_casar(uuid, jsonb) from public, anon;
grant execute on function public.conta_banco_est_remesas_casar(uuid, jsonb) to authenticated, service_role;

-- ── 4. Procesar: lo de BAN1 y las comisiones, todo o nada ──────────────────────────────────────────────────────────────
-- p_comisiones: [{comision, accion: aprobar | no_gasto, grupo?}]. p_lineas / p_pedir: lo de conta_banco_est_procesar (si
-- hay), en la misma transacción y con el mismo lote (un Deshacer lo devuelve todo).
create or replace function public.conta_banco_est_comision_procesar(p_company uuid, p_comisiones jsonb, p_lineas jsonb default null, p_pedir jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(public.conta_nombre_actor(), '')), '');
  r jsonb;
  v_lote uuid;
  v_texto text;
  x record;
  c public.conta_banco_comision;
  v_grupo text;
  v_act uuid;
  v_otro jsonb;
  n_ap int := 0; n_no int := 0; i_ap numeric := 0; i_no numeric := 0;
  v_partes text[] := '{}';
begin
  if (p_comisiones is null or jsonb_typeof(p_comisiones) <> 'array' or jsonb_array_length(p_comisiones) = 0)
     and (p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0) then
    raise exception 'No hay nada marcado.' using errcode = '22023';
  end if;
  if p_lineas is not null and jsonb_typeof(p_lineas) = 'array' and jsonb_array_length(p_lineas) > 0 then
    r := public.conta_banco_est_procesar(p_company, p_lineas, p_pedir, null);
    v_lote := (r ->> 'lote')::uuid;
    v_texto := r ->> 'texto';
  else
    v_lote := gen_random_uuid();
  end if;
  for x in select value, ordinality from jsonb_array_elements(coalesce(p_comisiones, '[]'::jsonb)) with ordinality loop
    select * into c from public.conta_banco_comision where id = nullif(x.value ->> 'comision', '')::uuid and company_id = p_company and account_id = v_account for update;
    if c.id is null then raise exception 'Comisión %: no es de esta empresa. No se ha procesado nada.', x.ordinality using errcode = 'P0002'; end if;
    if c.estado <> 'por_aprobar' then
      raise exception 'La comisión de GoCardless del % ya está %: deshazla antes. No se ha procesado nada.', to_char(c.fecha, 'DD/MM/YYYY'),
        case c.estado when 'aprobado' then 'aprobada' else 'apartada' end using errcode = '22023';
    end if;
    if x.value ->> 'accion' = 'aprobar' then
      v_grupo := coalesce(nullif(x.value ->> 'grupo', ''), c.grupo);
      if not exists (select 1 from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = v_grupo) then
        raise exception 'El grupo «%» no existe. No se ha procesado nada.', v_grupo using errcode = '22023';
      end if;
      v_act := (select id from public.company_activity where company_id = p_company and ended_on is null order by is_main desc, started_on limit 1);
      v_otro := public.conta_otro_guardar_entero(p_company, 'gasto', null, c.fecha, v_act,
        jsonb_build_array(jsonb_build_object('grupo', v_grupo, 'concepto', c.concepto, 'importe', c.importe::text)),
        'GoCardless', null, c.fecha, 'Descontado de la remesa', null,
        left(format('Remesa de GoCardless del %s · %s', to_char(c.fecha, 'DD/MM/YYYY'), (select public._conta_banco_est_cuenta(treasury_account_id) from public.bank_movement where id = c.movement_id)), 200),
        v_quien);
      update public.conta_banco_comision set estado = 'aprobado', grupo = v_grupo, otro_id = (v_otro ->> 'id')::uuid, lote = v_lote, quien = auth.uid(),
             quien_nombre = coalesce(v_quien, 'una persona del despacho'), decidida_en = now()
       where id = c.id;
      n_ap := n_ap + 1; i_ap := i_ap + c.importe;
    elsif x.value ->> 'accion' = 'no_gasto' then
      update public.conta_banco_comision set estado = 'apartado', lote = v_lote, quien = auth.uid(), quien_nombre = coalesce(v_quien, 'una persona del despacho'), decidida_en = now()
       where id = c.id;
      n_no := n_no + 1; i_no := i_no + c.importe;
    else
      raise exception 'Comisión %: la acción «%» no existe.', x.ordinality, coalesce(x.value ->> 'accion', '') using errcode = '22023';
    end if;
  end loop;
  if n_ap > 0 then v_partes := v_partes || format('%s %s de GoCardless %s en el libro · %s', n_ap, case when n_ap = 1 then 'comisión' else 'comisiones' end,
    case when n_ap = 1 then 'aprobada' else 'aprobadas' end, public._conta_banco_est_eur(i_ap)); end if;
  if n_no > 0 then v_partes := v_partes || format('%s %s apartada%s (no es un gasto) · %s', n_no, case when n_no = 1 then 'comisión' else 'comisiones' end,
    case when n_no = 1 then '' else 's' end, public._conta_banco_est_eur(i_no)); end if;
  return jsonb_build_object('lote', v_lote, 'comisiones', n_ap + n_no,
    'texto', concat_ws(' ', v_texto, case when cardinality(v_partes) > 0 then (case when v_texto is null then 'Procesado: ' else 'Y ' end) || array_to_string(v_partes, '; ') || '.' end));
end $$;
comment on function public.conta_banco_est_comision_procesar(uuid, jsonb, jsonb, jsonb) is
  'BAN2 · Aprueba (al libro, como otro gasto por conta_otro_guardar_entero) o aparta las comisiones de GoCardless de «Revisar el banco», y si se le pasan líneas hace también el conta_banco_est_procesar de BAN1, todo en la misma transacción y con el mismo lote. Devuelve el lote y la frase.';
revoke all on function public.conta_banco_est_comision_procesar(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.conta_banco_est_comision_procesar(uuid, jsonb, jsonb, jsonb) to authenticated, service_role;

-- ── 5. Deshacer: lo de BAN1, las remesas y las comisiones ──────────────────────────────────────────────────────────────
-- Por lote o por movimientos (y comisiones sueltas). Una comisión aprobada o apartada vuelve a «Por aprobar» (fuera del
-- libro lo que puso). Deshacer el casado de una remesa quita también su comisión (y su gasto, si estaba aprobada) y deja el
-- abono «sin casar» (como todo lo que hizo Sumied: no se vuelve a casar solo). Lo demás, por conta_banco_est_deshacer.
create or replace function public.conta_banco_est_deshacer_remesas(p_company uuid, p_lote uuid default null, p_movimientos uuid[] default null, p_comisiones uuid[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  c public.conta_banco_comision;
  r jsonb;
  v_remesas uuid[];
  n_com int := 0;
  n_quitadas int := 0;
  n_mov int := 0;
  v_partes text[] := '{}';
begin
  if p_lote is null and coalesce(cardinality(p_movimientos), 0) = 0 and coalesce(cardinality(p_comisiones), 0) = 0 then
    raise exception 'No hay nada que deshacer.' using errcode = '22023';
  end if;
  -- Las remesas casadas que se deshacen: su comisión se va con ellas.
  select coalesce(array_agg(movement_id), '{}') into v_remesas from public.conta_banco_revision
   where company_id = p_company and account_id = v_account and gc_payout_id is not null and estado = 'casado'
     and ((p_lote is not null and lote = p_lote) or movement_id = any(coalesce(p_movimientos, '{}')));
  for c in select * from public.conta_banco_comision where company_id = p_company and account_id = v_account and movement_id = any(v_remesas) for update loop
    -- Primero la comisión y después su gasto (la clave ajena pondría otro_id a nulo en una aprobada).
    delete from public.conta_banco_comision where id = c.id;
    if c.otro_id is not null then delete from public.conta_otro_movimiento where id = c.otro_id and company_id = p_company; end if;
    n_quitadas := n_quitadas + 1;
  end loop;
  -- Las comisiones decididas de ese lote o sueltas: vuelven a «Por aprobar».
  for c in select * from public.conta_banco_comision where company_id = p_company and account_id = v_account and estado <> 'por_aprobar'
            and ((p_lote is not null and lote = p_lote) or id = any(coalesce(p_comisiones, '{}'))) for update loop
    update public.conta_banco_comision set estado = 'por_aprobar', otro_id = null, lote = null, quien = null, quien_nombre = null, decidida_en = null where id = c.id;
    if c.otro_id is not null then delete from public.conta_otro_movimiento where id = c.otro_id and company_id = p_company; end if;
    n_com := n_com + 1;
  end loop;
  -- Lo de BAN1 (y el casado de las remesas), por su función.
  if exists (select 1 from public.conta_banco_revision where company_id = p_company and account_id = v_account and estado <> 'sin_casar'
               and ((p_lote is not null and lote = p_lote) or movement_id = any(coalesce(p_movimientos, '{}')))) then
    r := public.conta_banco_est_deshacer(p_company, p_lote, p_movimientos);
    n_mov := coalesce((r ->> 'deshechos')::int, 0);
  end if;
  update public.conta_banco_revision set gc_payout_id = null where company_id = p_company and movement_id = any(v_remesas) and estado = 'sin_casar';
  if n_mov + n_com + n_quitadas = 0 then raise exception 'No hay nada que deshacer: ya estaba deshecho.' using errcode = 'P0002'; end if;
  if n_mov > 0 then v_partes := v_partes || format('%s %s como estaba%s', n_mov, case when n_mov = 1 then 'movimiento vuelve' else 'movimientos vuelven' end, case when n_mov = 1 then '' else 'n' end); end if;
  if n_quitadas > 0 then v_partes := v_partes || format('%s %s de esas remesas fuera', n_quitadas, case when n_quitadas = 1 then 'comisión' else 'comisiones' end); end if;
  if n_com > 0 then v_partes := v_partes || format('%s %s de GoCardless otra vez por aprobar', n_com, case when n_com = 1 then 'comisión' else 'comisiones' end); end if;
  return jsonb_build_object('deshechos', n_mov, 'comisiones', n_com + n_quitadas,
    'texto', format('Deshecho: %s; lo que había entrado en el libro ya no está.', array_to_string(v_partes, '; ')));
end $$;
comment on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) is
  'BAN2 · Deshacer de «Revisar el banco» (estimación) con las remesas y las comisiones de GoCardless: las comisiones decididas vuelven a «Por aprobar» (fuera del libro su gasto); el casado de una remesa se lleva su comisión; lo demás por conta_banco_est_deshacer. Devuelve la frase.';
revoke all on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) to authenticated, service_role;
