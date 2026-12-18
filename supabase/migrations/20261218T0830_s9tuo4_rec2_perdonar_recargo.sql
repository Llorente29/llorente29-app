-- supabase/migrations/20261218T0830_s9tuo4_rec2_perdonar_recargo.sql
--
-- REC2 · Perdonar el recargo por devolución (Julio, 18/12: «que una persona del despacho pueda quitar el recargo de un recibo o de un
-- cliente, dejando anotado quién y por qué»). Sigue a REC1 (#1293): el recargo es el de la empresa (conta_recobro_ajuste.recargo_cent)
-- y ahora una persona puede quitarlo de UNA cuota devuelta (gc_id) o de TODAS las del cliente (gc_id nulo, también las futuras).
--
--   1 · AÑADE la tabla conta_recargo_perdonado (quién, cuándo, motivo; se «quita» sin borrar) y _conta_recargo_perdonado(empresa, cliente, cuota).
--   2 · AÑADE conta_recargo_perdonar y conta_recargo_restaurar (cualquier persona de la cuenta). Al perdonar se rehacen los recibos del
--       mes actual y el siguiente (conta_recibos_control_igualar), así que el recargo guardado, el tope del aviso y el enlace bajan a la vez.
--   3 · CAMBIAN en caliente, con respaldo, cinco funciones: conta_recibos_control_igualar (recargo 0 en la cuota perdonada),
--       conta_cruce_otra_empresa y conta_recibos_cobros (propuestas) sin el recargo perdonado, conta_impagados (cada cuota lleva
--       recargo_perdonado + quién y motivo: de ahí lo leen avisos, enlace, cartas y pantalla) y conta_banco_cobros_datos (cada recibo
--       sin cobrar lleva sin_recargo: el cuadre del banco no espera ese recargo).
--
-- Nadie lo tiene perdonado al aplicarse: ninguna cifra cambia. No toca el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261218T0830_s9tuo4_rec2_perdonar_recargo.down.sql
-- cambia: public.conta_recibos_control_igualar · prueba: supabase/staging/sql/20261218_s9tuo4_rec2_perdonar_prueba.sql
-- cambia: public.conta_cruce_otra_empresa · prueba: supabase/staging/sql/20261218_s9tuo4_rec2_perdonar_prueba.sql
-- cambia: public.conta_recibos_cobros · prueba: supabase/staging/sql/20261218_s9tuo4_rec2_perdonar_prueba.sql
-- cambia: public.conta_impagados · prueba: supabase/staging/sql/20261218_s9tuo4_rec2_perdonar_prueba.sql
-- cambia: public.conta_banco_cobros_datos · prueba: supabase/staging/sql/20261218_s9tuo4_rec2_perdonar_prueba.sql

-- 1 · La tabla y su lectura ---------------------------------------------------------------------------------------------------
create table if not exists public.conta_recargo_perdonado (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  -- La cuota de GoCardless (gc_id) cuyo recargo se quita; nulo = todas las cuotas devueltas del cliente, también las que lleguen.
  gc_id text check (gc_id is null or length(gc_id) between 1 and 80),
  motivo text not null check (length(btrim(motivo)) between 3 and 300),
  perdonado_por uuid,
  perdonado_por_nombre text not null,
  perdonado_at timestamptz not null default now(),
  quitado_at timestamptz,
  quitado_por_nombre text
);
create unique index if not exists conta_recargo_perdonado_vivo on public.conta_recargo_perdonado (company_id, party_id, coalesce(gc_id, '')) where quitado_at is null;
create index if not exists conta_recargo_perdonado_busca on public.conta_recargo_perdonado (company_id, party_id) where quitado_at is null;
alter table public.conta_recargo_perdonado enable row level security;
drop policy if exists conta_recargo_perdonado_leer on public.conta_recargo_perdonado;
create policy conta_recargo_perdonado_leer on public.conta_recargo_perdonado for select using (public.belongs_to_account(account_id));
revoke insert, update, delete on public.conta_recargo_perdonado from anon, authenticated;
grant select on public.conta_recargo_perdonado to authenticated;
comment on table public.conta_recargo_perdonado is 'REC2 (18/12): recargo por devolución perdonado por una persona (de una cuota o de todo el cliente), con quién y por qué. Se quita sin borrar (quitado_at).';

create or replace function public._conta_recargo_perdonado(p_company uuid, p_party uuid, p_gc text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_recargo_perdonado x
                  where x.company_id = p_company and x.party_id = p_party and x.quitado_at is null and (x.gc_id is null or x.gc_id = p_gc));
$$;
revoke all on function public._conta_recargo_perdonado(uuid, uuid, text) from public, anon;
grant execute on function public._conta_recargo_perdonado(uuid, uuid, text) to service_role;  -- solo las funciones de la base y el servicio la leen

-- 2 · Perdonar y volver a cobrar -----------------------------------------------------------------------------------------------
create or replace function public.conta_recargo_perdonar(p_company uuid, p_party uuid, p_gc_id text default null, p_motivo text default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()); v_nombre text; v_motivo text := btrim(coalesce(p_motivo, ''));
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_alcance text; v_ya boolean;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select coalesce(nullif(btrim(name), ''), 'el cliente') into v_nombre from public.party where id = p_party and account_id = v_cuenta;
  if v_nombre is null then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  if length(v_motivo) < 3 then raise exception 'Escribe el motivo de perdonar el recargo.' using errcode = '22023'; end if;
  -- La cuota tiene que ser de ESE cliente (por su mandato y su cliente de GoCardless): si no, el perdón se guardaría sin efecto.
  if p_gc_id is not null and not exists (
      select 1 from public.conta_gc_cobro g
        join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente k on k.company_id = m.company_id and k.gc_id = m.gc_cliente_id
       where g.company_id = p_company and g.gc_id = p_gc_id
         and (k.party_id = p_party or exists (select 1 from public.conta_cobro_cliente cc where cc.company_id = p_company and cc.gc_cliente_id = k.gc_id and cc.party_id = p_party)
              or exists (select 1 from public.conta_gc_enlace en where en.company_id = p_company and en.gc_cliente_id = k.gc_id and en.estado = 'atado' and en.party_id = p_party))) then
    raise exception 'Esa cuota no es de este cliente.' using errcode = 'P0002';
  end if;
  v_alcance := case when p_gc_id is null then 'todas las cuotas devueltas de ' || v_nombre else 'la cuota devuelta de ' || v_nombre end;
  select exists (select 1 from public.conta_recargo_perdonado x where x.company_id = p_company and x.party_id = p_party and x.quitado_at is null and x.gc_id is not distinct from p_gc_id) into v_ya;
  if v_ya then
    return jsonb_build_object('ya', true, 'frase', 'Ya estaba perdonado el recargo de ' || v_alcance || '.');
  end if;
  insert into public.conta_recargo_perdonado (account_id, company_id, party_id, gc_id, motivo, perdonado_por, perdonado_por_nombre)
    values (v_cuenta, p_company, p_party, p_gc_id, left(v_motivo, 300), auth.uid(), v_quien);
  -- Los recibos guardan su recargo: se rehacen el mes actual y el siguiente (como hace el servidor) para que el tope del aviso y el enlace bajen ya.
  perform public.conta_recibos_control_igualar(p_company, to_char(v_hoy, 'YYYY-MM'));
  perform public.conta_recibos_control_igualar(p_company, to_char(v_hoy + interval '1 month', 'YYYY-MM'));
  return jsonb_build_object('ya', false, 'frase', format('Recargo perdonado: %s. Lo anota %s: «%s». Ya no se pide en avisos, enlaces, cartas ni en el cuadre.', v_alcance, v_quien, left(v_motivo, 300)));
end $$;
revoke all on function public.conta_recargo_perdonar(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.conta_recargo_perdonar(uuid, uuid, text, text, text) to authenticated, service_role;

create or replace function public.conta_recargo_restaurar(p_company uuid, p_party uuid, p_gc_id text default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()); v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_n int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  update public.conta_recargo_perdonado set quitado_at = now(), quitado_por_nombre = v_quien
   where company_id = p_company and party_id = p_party and quitado_at is null and gc_id is not distinct from p_gc_id;
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('quitados', 0, 'frase', 'Ese recargo no estaba perdonado.'); end if;
  perform public.conta_recibos_control_igualar(p_company, to_char(v_hoy, 'YYYY-MM'));
  perform public.conta_recibos_control_igualar(p_company, to_char(v_hoy + interval '1 month', 'YYYY-MM'));
  return jsonb_build_object('quitados', v_n, 'frase', 'Recargo vuelto a cobrar: el perdón queda quitado (lo anota ' || v_quien || ').');
end $$;
revoke all on function public.conta_recargo_restaurar(uuid, uuid, text, text) from public, anon;
grant execute on function public.conta_recargo_restaurar(uuid, uuid, text, text) to authenticated, service_role;

-- 3 · Cinco funciones que cambian en caliente (con respaldo) -------------------------------------------------------------------

select public._respaldar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');

select public._respaldar_funcion('public.conta_cruce_otra_empresa(uuid)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');

select public._respaldar_funcion('public.conta_recibos_cobros(uuid,text)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');

select public._respaldar_funcion('public.conta_impagados(uuid,date)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');

select public._respaldar_funcion('public.conta_banco_cobros_datos(uuid)', '20261218T0830_s9tuo4_rec2_perdonar_recargo');

create or replace function public.conta_recibos_control_igualar(p_company uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $igualar$
declare
  v_cuenta uuid;
  v_ini date;
  v_fin date;
  -- A19 · La lista empieza en diciembre de 2026; lo devuelto se arrastra desde el 01/11 (el banco de QBO, en Sumied).
  v_lista boolean;
  v_desde_arrastre constant date := date '2026-11-01';
  v_recargo int := public._conta_recargo_cent(p_company);  -- REC1 · el de la empresa (de serie 200)
  v_nuevos int := 0;
  v_cambiados int := 0;
  v_total int := 0;
  v_anulados int := 0;
  v_vistos uuid[] := '{}';
  r record;
  v_viejo public.conta_recibo_control;
  v_id uuid;
  v_estado text;
  -- A19c · Por qué está anulado un recibo cuyas cuotas del mes están todas anuladas en GoCardless.
  v_motivo_anuladas constant text := 'Sus cuotas de este mes están anuladas en GoCardless (canceladas antes de cobrarse): no es deuda.';
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'No existe la empresa.' using errcode = '22023'; end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month')::date;
  v_lista := p_mes >= '2026-12';

  for r in
    with gc as (
      select coalesce(cc.party_id, en.party_id) party_id, g.gc_id, g.estado, g.importe, g.fecha, g.motivo_es, g.causa, g.suscripcion_gc_id,
        case when v_lista then coalesce(s.nombre, g.descripcion) else s.nombre end concepto,
        case
          when g.estado in ('pending_submission', 'pending_customer_approval') then 'previsto'
          when g.estado = 'submitted' then 'mandado'
          when g.estado in ('confirmed', 'paid_out') then 'cobrado'
          -- A19c · Desde diciembre, «cancelled» (cancelada antes de cobrarse) es ANULADA: la anula la gestoría a
          -- propósito y no es deuda. La línea se queda (se ve como «Anulada»), pero no cuenta en lo devuelto ni en el estado.
          when v_lista and g.estado = 'cancelled' then 'anulada'
          when g.estado in ('cancelled', 'customer_approval_denied') then 'sin_cargo'
          when g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') then 'devuelto'
          else 'previsto'
        end clase,
        -- E9b · paso 5 · La cuota devuelta (o sin cargo) del mes, pagada después con SU dinero: el banco casado a ella (K14),
        -- «pagado por otra vía» o un cargo nuevo de GoCardless por ella. El único sitio que lo decide es
        -- _conta_cuota_devuelta_pagada (A19b), el mismo de lo arrastrado y de conta_impagados. Noviembre, como estaba.
        pg.el pagado_el, pg.via pagado_via
      from public.conta_gc_cobro g
      left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
      left join lateral (select x.party_id from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null limit 1) cc on true
      left join lateral (select x.party_id from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null limit 1) en on true
      left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
      left join lateral (select x.el, x.via from public._conta_cuota_devuelta_pagada(g.company_id, g.gc_id) x
                          where v_lista and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'customer_approval_denied')) pg on true
      where g.company_id = p_company and g.fecha >= v_ini and g.fecha < v_fin
    ),
    -- A19 · Lo devuelto de meses anteriores y su pago, si lo hay. A19b: solo con el dinero que paga ESA cuota
    -- (_conta_cuota_devuelta_pagada: «pagado por otra vía», el banco casado a ella o un cargo nuevo de GoCardless por
    -- ella). La cuota siguiente de la misma suscripción es la del mes siguiente: ya no cuenta como pago. Lo pagado antes de
    -- empezar el mes no se arrastra. Devuelta es cualquier estado de devolución de GoCardless (también los «settled»).
    devueltas as (
      select coalesce(cc.party_id, en.party_id) party_id, b.gc_id, b.importe, b.fecha, b.motivo_es, b.causa, b.suscripcion_gc_id,
        coalesce(s.nombre, b.descripcion) concepto, pg.el pagado_el, pg.via pagado_via
      from public.conta_gc_cobro b
      left join public.conta_gc_mandato m on m.company_id = b.company_id and m.gc_id = b.mandato_gc_id
      left join lateral (select x.party_id from public.conta_cobro_cliente x where x.company_id = b.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null limit 1) cc on true
      left join lateral (select x.party_id from public.conta_gc_enlace x where x.company_id = b.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null limit 1) en on true
      left join public.conta_gc_suscripcion s on s.company_id = b.company_id and s.gc_id = b.suscripcion_gc_id
      left join lateral (select x.el, x.via from public._conta_cuota_devuelta_pagada(b.company_id, b.gc_id) x) pg on true
      where v_lista and b.company_id = p_company and b.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled')
        and b.fecha >= v_desde_arrastre and b.fecha < v_ini
        and (pg.el is null or pg.el >= v_ini)
    ),
    -- DA1 (16/12) · La DEUDA ANTERIOR a noviembre, apuntada a mano por cliente (conta_deuda_anterior): lo que Sumied no
    -- tiene porque es de antes del 01/11 o de fuera de GoCardless (Julio, 16/12 11:11). Se arrastra a cada recibo desde el
    -- mes en que se apunta hasta que se paga con SU dinero (_conta_cuota_devuelta_pagada con su id «deuda:…»: «cobrado
    -- por otra vía» o el banco casado a ella), como lo devuelto. Sin recargo: si se quiere cobrar, va en su importe.
    deudas as (
      select d.party_id, 'deuda:' || d.id::text id, d.cent, d.origen, d.concepto, pg.el pagado_el, pg.via pagado_via
        from public.conta_deuda_anterior d
        left join lateral (select x.el, x.via from public._conta_cuota_devuelta_pagada(d.company_id, 'deuda:' || d.id::text) x) pg on true
       where v_lista and d.company_id = p_company and d.quitada_at is null
         and (d.creado_at at time zone 'Europe/Madrid')::date < v_fin
         and (pg.el is null or pg.el >= v_ini)
    ),
    lineas as (
      select party_id, 'gocardless' via, gc_id id, clase, round(importe * 100)::int cent, fecha, motivo_es, concepto, estado estado_gc,
          causa, suscripcion_gc_id suscripcion, false arrastrado, null::text origen, 0 recargo, pagado_el, pagado_via
        from gc where party_id is not null
      union all
      select b.party_id, b.via, 'mov:' || b.movement_id::text, 'cobrado', round(b.importe * 100)::int, b.fecha, null, null, null,
          null, null, false, null, 0, null, null
        from public.conta_banco_cobro b
        where b.company_id = p_company and b.mes = v_ini and b.estado = 'casado' and b.party_id is not null and b.via not in ('tarjeta', 'otra')
      union all
      select t.party_id, 'tarjeta', 'tpv:' || to_char(t.pagado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || to_char(t.importe, 'FM999999990.00'), 'cobrado', round(t.importe * 100)::int,
          (t.pagado_en at time zone 'Europe/Madrid')::date, null, null, null, null, null, false, null, 0, null, null
        from public.conta_banco_cobro_tarjeta t
        where t.company_id = p_company and t.estado = 'casado' and t.party_id is not null
          and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_ini and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
      union all
      select d.party_id, 'gocardless', d.gc_id, case when d.pagado_el is not null and d.pagado_el < v_fin then 'pagado' else 'devuelto' end,
          round(d.importe * 100)::int, d.fecha, d.motivo_es, d.concepto, null, d.causa, d.suscripcion_gc_id, true, to_char(d.fecha, 'YYYY-MM'), case when public._conta_recargo_perdonado(p_company, d.party_id, d.gc_id) then 0 else v_recargo end,  -- REC2 · perdonado: 0
          case when d.pagado_el < v_fin then d.pagado_el end, case when d.pagado_el < v_fin then d.pagado_via end
        from devueltas d where d.party_id is not null
      union all
      select d.party_id, 'deuda', d.id, case when d.pagado_el is not null and d.pagado_el < v_fin then 'pagado' else 'devuelto' end,
          d.cent, d.origen, null, d.concepto, null, null, null, true, to_char(d.origen, 'YYYY-MM'), 0,
          case when d.pagado_el < v_fin then d.pagado_el end, case when d.pagado_el < v_fin then d.pagado_via end
        from deudas d
    )
    select party_id,
      coalesce(sum(cent) filter (where clase = 'previsto' and not arrastrado), 0)::int previsto_cent,
      coalesce(sum(cent) filter (where clase = 'mandado' and not arrastrado), 0)::int mandado_cent,
      coalesce(sum(cent) filter (where clase = 'cobrado' and not arrastrado), 0)::int cobrado_cent,
      coalesce(sum(cent) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado), 0)::int devuelto_cent,
      coalesce(sum(cent) filter (where clase = 'devuelto' and arrastrado), 0)::int arrastrado_cent,
      coalesce(sum(recargo) filter (where clase = 'devuelto' and arrastrado), 0)::int recargo_cent,
      coalesce(bool_or(clase = 'sin_cargo' and not arrastrado) and not bool_or(clase = 'devuelto' and not arrastrado), false) sin_cargo,
      min(fecha) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado) devuelto_el,
      coalesce((array_agg(motivo_es order by fecha) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado and motivo_es is not null))[1],
        (array_agg(motivo_es order by fecha) filter (where clase = 'devuelto' and arrastrado and motivo_es is not null))[1]) motivo,
      max(fecha) filter (where clase = 'cobrado' and not arrastrado) cobrado_el,
      case
        when bool_or(via = 'gocardless' and not arrastrado and clase <> 'anulada') then 'gocardless'
        when bool_or(via in ('transferencia', 'traspaso', 'cajero') and not arrastrado) then 'transferencia'
        when bool_or(via = 'bizum' and not arrastrado) then 'bizum'
        when bool_or(via = 'tarjeta' and not arrastrado) then 'tarjeta'
        when bool_or(arrastrado and via = 'gocardless') then 'gocardless'
        -- DA1 · Solo deuda anterior: se paga por transferencia (no hay cargo de GoCardless).
        when bool_or(arrastrado) then 'transferencia'
      end forma_pago,
      -- E9b · paso 5 · Devuelto, solo lo que aún se debe: una devuelta del mes sin su pago, o una arrastrada sin pagar. Si
      -- TODAS las devueltas del mes están pagadas con su dinero (y no queda nada previsto ni en curso), el recibo está
      -- PAGADO; con una sola sin pagar (pago parcial), sigue devuelto. Antes de diciembre no hay pagado_el: como estaba.
      case
        when bool_or(clase in ('devuelto', 'sin_cargo') and (arrastrado or pagado_el is null)) then 'devuelto'
        when bool_or(clase = 'previsto' and not arrastrado) then 'previsto'
        when bool_or(clase = 'mandado' and not arrastrado) then 'mandado'
        when bool_or(clase in ('devuelto', 'sin_cargo') and not arrastrado) then 'pagado'
        when bool_or(not arrastrado and clase <> 'anulada') then 'cobrado'
        -- A19c · Lo arrastrado ya pagado con su dinero, y nada más que anuladas: pagado. Solo anuladas: anulado (sin cifras).
        when bool_or(arrastrado) then 'pagado'
        else 'anulado'
      end estado,
      -- E9b · paso 5 · El día y la vía del último pago de lo devuelto del mes (para su historial).
      max(pagado_el) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado) pagado_el,
      (array_agg(pagado_via order by pagado_el desc) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado and pagado_via is not null))[1] pagado_via,
    -- A19c · Las anuladas no suman en ninguna cifra (los filtros de arriba solo cogen previsto, mandado, cobrado,
    -- devuelto y sin cargo). Antes de diciembre, las líneas como hasta hoy (noviembre no se toca); desde diciembre, con lo que añade el A19.
      jsonb_agg(case when v_lista then
          jsonb_strip_nulls(jsonb_build_object('causa', causa, 'suscripcion', suscripcion, 'arrastrado', case when arrastrado then true end, 'origen', origen,
            'recargo', case when arrastrado then recargo end, 'pagado_el', pagado_el, 'pagado_via', pagado_via))
          || jsonb_build_object('via', via, 'id', id, 'clase', clase, 'cent', cent, 'fecha', fecha, 'motivo', motivo_es, 'concepto', concepto, 'estado_gc', estado_gc)
        else jsonb_build_object('via', via, 'id', id, 'clase', clase, 'cent', cent, 'fecha', fecha, 'motivo', motivo_es, 'concepto', concepto, 'estado_gc', estado_gc) end
        order by arrastrado, fecha, via, id) lineas
    from lineas group by party_id
  loop
    v_total := v_total + 1;
    v_vistos := v_vistos || r.party_id;
    select * into v_viejo from public.conta_recibo_control where company_id = p_company and party_id = r.party_id and mes = p_mes;
    if not found then
      insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent, sin_cargo, devuelto_el, motivo_devuelto, lineas,
          forma_pago, arrastrado_cent, recargo_cent, cobrado_el, anulado_motivo)
        values (v_cuenta, p_company, r.party_id, p_mes, r.estado, r.previsto_cent, r.mandado_cent, r.cobrado_cent, r.devuelto_cent, r.sin_cargo, r.devuelto_el, r.motivo, r.lineas,
          case when v_lista then r.forma_pago end, case when v_lista then r.arrastrado_cent end, case when v_lista then r.recargo_cent end, case when v_lista then r.cobrado_el end,
          case when r.estado = 'anulado' then v_motivo_anuladas end)
        returning id into v_id;
      insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
        values (v_cuenta, p_company, v_id, null, r.estado,
          case when v_lista then 'Recibo de ' || p_mes || ': ' || public.conta_recibo_estado_en_palabras(r.estado) || ', según GoCardless y el banco.'
               else 'Recibo de ' || p_mes || ': ' || r.estado || ', según GoCardless y el banco.' end, 'GoCardless');
      v_nuevos := v_nuevos + 1;
    else
      -- Reclamado e incobrable los pone el recobro o la persona: GoCardless ya no los cambia (sí las cifras).
      -- E9b · paso 5 · Pagado se queda pagado salvo que, desde diciembre, vuelva a deber (el pago que lo pagaba ya no está:
      -- K14 lo descasó o se quitó «pagado por otra vía»): el estado guardado dice siempre lo que hay. Antes de diciembre, como estaba.
      v_estado := case
        when v_viejo.estado in ('reclamado', 'incobrable') then v_viejo.estado
        when v_viejo.estado = 'pagado' and (not v_lista or r.estado <> 'devuelto') then v_viejo.estado
        else r.estado end;
      update public.conta_recibo_control set estado = v_estado, previsto_cent = r.previsto_cent, mandado_cent = r.mandado_cent, cobrado_cent = r.cobrado_cent,
          devuelto_cent = r.devuelto_cent, sin_cargo = r.sin_cargo, devuelto_el = r.devuelto_el, motivo_devuelto = r.motivo, lineas = r.lineas, igualado_at = now(),
          forma_pago = case when v_lista then coalesce(r.forma_pago, v_viejo.forma_pago) else v_viejo.forma_pago end,
          arrastrado_cent = case when v_lista then r.arrastrado_cent else v_viejo.arrastrado_cent end,
          recargo_cent = case when v_lista then r.recargo_cent else v_viejo.recargo_cent end,
          cobrado_el = case when v_lista then r.cobrado_el else v_viejo.cobrado_el end,
          anulado_motivo = case when v_estado = 'anulado' then v_motivo_anuladas end,
          cambiado_at = case when v_estado <> v_viejo.estado then now() else cambiado_at end
        where id = v_viejo.id;
      if v_estado <> v_viejo.estado then
        insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
          values (v_cuenta, p_company, v_viejo.id, v_viejo.estado, v_estado,
            case when v_lista and v_estado = 'pagado' and r.pagado_el is not null
                   then 'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a Pagado: lo devuelto lo pagó '
                     || public._conta_recibo_via_en_palabras(r.pagado_via) || ' el ' || to_char(r.pagado_el, 'DD/MM/YYYY') || '.'
                 when v_lista then 'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a ' || public.conta_recibo_estado_en_palabras(v_estado) || ', según GoCardless y el banco.'
                 else 'Pasa de ' || v_viejo.estado || ' a ' || v_estado || ', según GoCardless y el banco.' end, 'GoCardless');
        v_cambiados := v_cambiados + 1;
      end if;
    end if;
  end loop;

  -- A19 · Lo que ya no tiene nada en el mes (la ficha se unió a otra o la cuota se quitó en GoCardless) no se espera: anulado,
  -- con su motivo. Lo que puso el recobro o una persona no se toca.
  -- A19b · ANULADO = CERO: el recibo anulado se queda sin cifras ni líneas, y lo que tenía queda escrito en su historial.
  -- Así ninguna suma ni lista lo cuenta, la filtre o no. Un anulado de antes que aún las tenga, igual (sin contarlo como nuevo).
  if v_lista then
    for v_viejo in
      select * from public.conta_recibo_control x
      where x.company_id = p_company and x.mes = p_mes and not (x.party_id = any (v_vistos))
        and (x.estado not in ('reclamado', 'pagado', 'incobrable', 'anulado')
             or (x.estado = 'anulado' and (x.previsto_cent + x.mandado_cent + x.cobrado_cent + x.devuelto_cent + coalesce(x.arrastrado_cent, 0) + coalesce(x.recargo_cent, 0) > 0
                                           or x.sin_cargo or jsonb_array_length(x.lineas) > 0)))
    loop
      update public.conta_recibo_control set estado = 'anulado', igualado_at = now(),
          cambiado_at = case when v_viejo.estado <> 'anulado' then now() else cambiado_at end,
          previsto_cent = 0, mandado_cent = 0, cobrado_cent = 0, devuelto_cent = 0, arrastrado_cent = 0, recargo_cent = 0, sin_cargo = false,
          devuelto_el = null, motivo_devuelto = null, cobrado_el = null, lineas = '[]'::jsonb,
          anulado_motivo = coalesce(case when v_viejo.estado = 'anulado' then v_viejo.anulado_motivo end,
            'Ya no tiene ninguna cuota este mes en GoCardless ni cobros del banco: la ficha se unió a otra o la cuota se quitó.')
        where id = v_viejo.id;
      insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
        values (v_cuenta, p_company, v_viejo.id, v_viejo.estado, 'anulado',
          case when v_viejo.estado <> 'anulado'
            then 'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a Anulado: ya no tiene ninguna cuota este mes.'
            else 'Anulado: sus cifras dejan de contar.' end || public._conta_recibo_lo_que_tenia(v_viejo), 'GoCardless');
      if v_viejo.estado <> 'anulado' then v_anulados := v_anulados + 1; end if;
    end loop;
  end if;

  return jsonb_build_object('mes', p_mes, 'recibos', v_total, 'nuevos', v_nuevos, 'cambiados', v_cambiados, 'anulados', v_anulados,
    'frase', case when v_lista
      then format('Recibos de %s: %s (%s nuevos, %s cambian de estado, %s anulados).', p_mes, v_total, v_nuevos, v_cambiados, v_anulados)
      else format('Recibos de %s: %s (%s nuevos, %s cambian de estado).', p_mes, v_total, v_nuevos, v_cambiados) end);
end $igualar$;

create or replace function public.conta_cruce_otra_empresa(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_desde constant date := date '2026-11-01';
  v_rec int;  -- REC1 · lo que suma el recargo de la empresa dueña de cada cuota (de serie 200 cada una)
  b record;
  d record;
  v_suma int;
  v_n int;
  v_ids text[];
  v_cias uuid[];
  v_hecho boolean;
  v_quitados int := 0;
  v_puestos int := 0;
  v_quiero jsonb := '[]'::jsonb;
  v_empresa text;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not (auth.role() = 'service_role' or public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_empresa := coalesce(nullif(btrim(v_c.trade_name), ''), nullif(btrim(v_c.legal_name), ''), 'otra empresa');
  -- Lo que encaja hoy: por cada cobro entero de cobro del mes, el tramo de cuotas devueltas de otra empresa que suma justo.
  for b in
    select x.movement_id, x.fecha, x.party_id, round(x.importe * 100)::int cent
      from public.conta_banco_cobro x
     where x.company_id = p_company and x.estado = 'casado' and x.party_id is not null and x.fecha >= v_desde
       and x.via in ('transferencia', 'traspaso', 'bizum', 'cajero') and coalesce(x.recargo, 0) = 0
       and coalesce(cardinality(x.paga_facturas), 0) = 0
       and not exists (select 1 from public.conta_banco_cobro_recibo r where r.company_id = x.company_id and r.movement_id = x.movement_id)
       -- 5hctz5 (17/12) · Un cobro que una persona ya ha casado con cuotas de otra empresa es suyo: el cruce no lo reparte.
       and not exists (select 1 from public.conta_gc_cobro_otra_via p where p.movement_id = x.movement_id and p.quien is not null)
     order by x.fecha, x.movement_id
  loop
    v_suma := 0; v_rec := 0; v_n := 0; v_ids := '{}'; v_cias := '{}'; v_hecho := false;
    for d in
      select g.company_id, g.gc_id, round(g.importe * 100)::int cent
        from public.conta_gc_cobro g
        join public.company o on o.id = g.company_id and o.account_id = v_c.account_id and o.id <> p_company
        join public.conta_gc_mandato md on md.company_id = g.company_id and md.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente k on k.company_id = g.company_id and k.gc_id = md.gc_cliente_id and k.party_id = b.party_id
       where g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') and g.importe > 0
         and g.fecha >= v_desde and coalesce(g.devuelto_el, g.fecha) <= b.fecha
         -- Sin pagar por otra cosa (lo que puso este mismo cruce con este cobro sí vale: se vuelve a encontrar igual).
         and not exists (select 1 from public.conta_gc_cobro_otra_via ov where ov.company_id = g.company_id and ov.gc_id = g.gc_id
                          and ov.movement_id is distinct from b.movement_id)
         and not exists (select 1 from public.conta_banco_cobro_recibo br where br.company_id = g.company_id and br.gc_id = g.gc_id)
         -- Ni puesta ya por otro cobro de esta pasada.
         and not exists (select 1 from jsonb_array_elements(v_quiero) q where q->>'gc_id' = g.gc_id and (q->>'company_id')::uuid = g.company_id)
       order by coalesce(g.devuelto_el, g.fecha), g.fecha, g.gc_id
    loop
      v_suma := v_suma + d.cent; v_n := v_n + 1; v_rec := v_rec + case when public._conta_recargo_perdonado(d.company_id, b.party_id, d.gc_id) then 0 else public._conta_recargo_cent(d.company_id) end;  -- REC2 · lo perdonado no suma
      v_ids := v_ids || d.gc_id; v_cias := v_cias || d.company_id;
      if v_suma = b.cent or v_suma + v_rec = b.cent then v_hecho := true; exit; end if;
      if v_suma > b.cent then exit; end if;
    end loop;
    if v_hecho then
      for i in 1 .. v_n loop
        v_quiero := v_quiero || jsonb_build_object('company_id', v_cias[i], 'gc_id', v_ids[i], 'movement_id', b.movement_id, 'fecha', b.fecha, 'cent', b.cent);
      end loop;
    end if;
  end loop;

  -- Lo de este cruce que ya no encaja, fuera (solo lo suyo: con un movimiento de esta empresa y sin persona; 5hctz5: lo que
  -- casó una persona desde «Cobrado por otra vía» lleva movimiento y persona, y se queda).
  with fuera as (
    delete from public.conta_gc_cobro_otra_via ov
     where ov.movement_id is not null and ov.quien is null and ov.account_id = v_c.account_id and ov.company_id <> p_company
       and exists (select 1 from public.bank_movement m where m.id = ov.movement_id and m.company_id = p_company)
       and not exists (select 1 from jsonb_array_elements(v_quiero) q
                        where q->>'gc_id' = ov.gc_id and (q->>'company_id')::uuid = ov.company_id and (q->>'movement_id')::uuid = ov.movement_id)
    returning 1)
  select count(*) into v_quitados from fuera;

  -- Lo que encaja, dentro (si una persona ya lo apuntó, se queda lo suyo).
  with dentro as (
    insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien, quien_name, movement_id)
    select (q->>'company_id')::uuid, q->>'gc_id', v_c.account_id, 'transferencia', (q->>'fecha')::date,
           format('Pagado en el banco de %s el %s (%s, con lo de sus otras cuotas y el recargo): lo factura %s.', v_empresa,
                  to_char((q->>'fecha')::date, 'DD/MM/YYYY'), public._conta_gestoria_euros((q->>'cent')::numeric / 100), v_empresa),
           null, 'Cruce del banco', (q->>'movement_id')::uuid
      from jsonb_array_elements(v_quiero) q
    on conflict (company_id, gc_id) do nothing
    returning 1)
  select count(*) into v_puestos from dentro;

  return jsonb_build_object('cuotas', jsonb_array_length(v_quiero), 'nuevas', v_puestos, 'quitadas', v_quitados,
    'frase', format('Cruce con las otras empresas: %s cuotas pagadas en el banco de %s (%s nuevas, %s quitadas).', jsonb_array_length(v_quiero), v_empresa, v_puestos, v_quitados));
end $$;

create or replace function public.conta_recibos_cobros(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $recibos$
declare
  v_cuenta uuid;
  v_ini date;
  v_fin date;
  v_recibos jsonb;
  v_n int;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month')::date;

  -- 1 · Los recibos del mes, numerados por orden de llegada.
  with r as (
    select x.*, (select min(e.cuando) from public.conta_recibo_control_evento e where e.recibo_id = x.id) nacio
      from public.conta_recibo_control x
     where x.company_id = p_company and x.mes = p_mes
  ), rn as (
    select r.*, p.name nombre, p.tax_id nif,
           row_number() over (order by r.nacio nulls last, lower(coalesce(p.name, '')), r.id) numero
      from r left join public.party p on p.id = r.party_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', rn.id, 'numero', rn.numero, 'party_id', rn.party_id, 'nombre', coalesce(nullif(btrim(rn.nombre), ''), 'Cliente sin nombre'),
      'nif', nullif(btrim(rn.nif), ''),
      'codigo', (select cc.codigo_cliente from public.conta_cobro_cliente cc where cc.company_id = p_company and cc.party_id = rn.party_id),
      'correo', public._conta_recobro_correo(f.email), 'movil', nullif(btrim(f.phone), ''),
      'pagador', gcli.nombre, 'estado', rn.estado, 'forma_pago', rn.forma_pago,
      'previsto_cent', rn.previsto_cent, 'mandado_cent', rn.mandado_cent, 'cobrado_cent', rn.cobrado_cent, 'devuelto_cent', rn.devuelto_cent,
      'arrastrado_cent', coalesce(rn.arrastrado_cent, 0), 'recargo_cent', coalesce(rn.recargo_cent, 0), 'sin_cargo', rn.sin_cargo,
      'devuelto_el', rn.devuelto_el, 'cobrado_el', rn.cobrado_el, 'motivo', rn.motivo_devuelto, 'anulado_motivo', rn.anulado_motivo,
      'lineas', rn.lineas,
      'facturas', coalesce((
        select jsonb_agg(distinct jsonb_build_object('id', ci.id, 'numero', coalesce(ci.number_text, ci.number::text), 'fecha', ci.issue_date, 'estado', ci.status))
          from jsonb_array_elements(rn.lineas) l
          join public.conta_gc_cobro_factura cf on cf.company_id = p_company and cf.gc_id = l->>'id'
          join public.customer_invoice ci on ci.id = cf.invoice_id
         where l->>'via' = 'gocardless'), '[]'::jsonb),
      -- E9e · Lo que podría pagarlo: las entradas del banco que K14 deja «por confirmar» o «sin cliente» (y nadie ha
      -- decidido), desde el día de la primera cuota que debe, que son de este cliente según K14 o traen justo lo que debe
      -- (una cuota, una cuota con su recargo, todas, o todas con sus recargos). Primero las de su cliente; luego por fecha.
      -- Solo propone: qué casa y qué no lo sigue decidiendo K14 (o una persona, con «Sí, es este»).
      'propuestas', coalesce((
        -- El recargo, el de K14 (RECARGO_CENT de porBanco.ts): 2 € por cuota devuelta que paga el banco.
        with deuda as (
          select (l->>'cent')::int cent, case when public._conta_recargo_perdonado(p_company, rn.party_id, l->>'id') then 0 else public._conta_recargo_cent(p_company) end recargo, (l->>'fecha')::date fecha
            from jsonb_array_elements(rn.lineas) l
           where l->>'via' = 'gocardless' and l->>'clase' in ('devuelto', 'sin_cargo')
        ), importes as (
          select cent from deuda union select cent + recargo from deuda
          union select sum(cent)::int from deuda union select sum(cent + recargo)::int from deuda
        )
        select jsonb_agg(jsonb_build_object('movement_id', b.movement_id, 'fecha', b.fecha, 'cent', round(b.importe * 100)::int,
                 'ordenante', b.ordenante, 'via', b.via, 'estado', b.estado, 'por', case when b.party_id = rn.party_id then 'cliente' else 'importe' end,
                 'porque', case when b.party_id = rn.party_id then 'Sumied cree que es de este cliente: ' || b.porque
                                else 'Trae justo lo que debe: ' || translate(to_char(b.importe, 'FM999G999G990D00'), ',.', '.,') || ' €' end)
                 order by (b.party_id is not distinct from rn.party_id) desc, b.fecha, b.movement_id)
          from public.conta_banco_cobro b
         where b.company_id = p_company and b.estado in ('por_confirmar', 'sin_cliente') and b.decidido_en is null
           and exists (select 1 from deuda) and b.fecha >= (select min(fecha) from deuda)
           and (b.party_id = rn.party_id or round(b.importe * 100)::int in (select cent from importes))), '[]'::jsonb),
      'historial', coalesce((
        select jsonb_agg(jsonb_build_object('de', e.de, 'a', e.a, 'texto', e.texto, 'quien', e.quien, 'cuando', e.cuando) order by e.cuando, e.id)
          from public.conta_recibo_control_evento e where e.recibo_id = rn.id), '[]'::jsonb)
    ) order by rn.numero), '[]'::jsonb), count(*)
    into v_recibos, v_n
    from rn
    left join lateral (select x.email, x.phone from public.customer_fiscal x where x.party_id = rn.party_id and x.account_id = v_cuenta limit 1) f on true
    -- El pagador de GoCardless: el de la primera cuota de GoCardless del recibo.
    left join lateral (
      select c.nombre from jsonb_array_elements(rn.lineas) l
        join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l->>'id'
        join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente c on c.company_id = m.company_id and c.gc_id = m.gc_cliente_id
       where l->>'via' = 'gocardless' limit 1) gcli on true;

  return jsonb_build_object(
    'mes', p_mes,
    'recibos', v_recibos,
    -- 2 · Las cuotas del mes de pagadores de GoCardless sin ficha atada, por pagador, numeradas detrás de los recibos.
    'sin_ficha', coalesce((
      with g as (
        select g.gc_id, g.estado, g.fecha, g.importe, g.motivo_es, g.causa, g.devuelto_el, coalesce(s.nombre, g.descripcion) concepto, m.gc_cliente_id
          from public.conta_gc_cobro g
          left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
          left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
         where g.company_id = p_company and g.fecha >= v_ini and g.fecha < v_fin
           and not exists (select 1 from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null)
           and not exists (select 1 from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null)
      ), p as (
        select g.gc_cliente_id, c.nombre, c.nif,
               jsonb_agg(jsonb_build_object('id', g.gc_id, 'estado_gc', g.estado, 'fecha', g.fecha, 'cent', round(g.importe * 100)::int,
                 'motivo', g.motivo_es, 'causa', g.causa, 'devuelto_el', g.devuelto_el, 'concepto', g.concepto) order by g.fecha, g.gc_id) cuotas
          from g left join public.conta_gc_cliente c on c.company_id = p_company and c.gc_id = g.gc_cliente_id
         group by g.gc_cliente_id, c.nombre, c.nif
      )
      select jsonb_agg(jsonb_build_object('gc_cliente_id', p.gc_cliente_id, 'nombre', coalesce(nullif(btrim(p.nombre), ''), 'Pagador sin nombre'),
               'nif', nullif(btrim(p.nif), ''), 'cuotas', p.cuotas, 'numero', v_n + p.n) order by p.n)
        from (select p.*, row_number() over (order by lower(coalesce(p.nombre, '')), p.gc_cliente_id) n from p) p), '[]'::jsonb),
    -- 3 · Lo leído: la última lectura de GoCardless que acabó bien y hasta qué día llega cada banco de la empresa.
    'gocardless_leido_at', (select max(l.acabada_at) from public.conta_gestoria_lectura l
                             where l.company_id = p_company and l.estado = 'bien' and l.acabada_at is not null),
    -- E9e · La última pasada de K14 (lo cobrado por el banco, casado con su cliente), la haga la app o el servidor.
    'banco_cruzado_at', (select g.banco_cruzado_at from public.conta_cobro_gocardless g where g.company_id = p_company),
    'bancos', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', coalesce(nullif(btrim(t.short_name), ''), t.name), 'hasta',
               (select max(m.op_date) from public.bank_movement m where m.company_id = p_company and m.treasury_account_id = t.id)) order by t.is_default desc, t.name)
        from public.treasury_account t where t.company_id = p_company and t.kind = 'bank' and t.is_active), '[]'::jsonb)
  );
end $recibos$;

create or replace function public.conta_impagados(p_company uuid, p_hoy date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $impagados$
declare
  v_cuenta uuid;
  v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
  v_desde constant date := date '2026-11-01';
  a public.conta_recobro_ajuste;
  v_iban text;
  v_bancos int;
  v_cuotas jsonb;
  v_vistas text[];
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  -- La cuenta para la transferencia: la de banco activa de la empresa (la predeterminada si hay varias). Si no hay una
  -- sola clara, ninguna: no se adivina.
  select count(*) into v_bancos from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;

  with lin as (
    -- Las cuotas de GoCardless devueltas de los recibos de noviembre de 2026 hasta el mes de hoy (las del mes y las
    -- arrastradas, y las que una línea da por pagadas): una vez cada una, la del recibo más nuevo. A19c: también las
    -- anuladas («cancelled»), aunque su recibo esté anulado por no tener otra cosa, para que el motor las cuente como
    -- «Anulada», sin deuda, y todo cuadre con GoCardless.
    select distinct on (x->>'id') r.party_id, x->>'id' gc_id
      from public.conta_recibo_control r, jsonb_array_elements(r.lineas) x
     where r.company_id = p_company and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM') and (r.estado <> 'anulado' or x->>'clase' = 'anulada')
       and x->>'via' = 'gocardless' and x->>'clase' in ('devuelto', 'sin_cargo', 'pagado', 'anulada')
     order by x->>'id', r.mes desc, r.igualado_at desc
  ), c as (
    select l.party_id, g.gc_id, g.estado, g.fecha, g.devuelto_el, round(g.importe * 100)::int cent, g.motivo_es,
           (select r.id from public.conta_recibo_control r where r.company_id = p_company and r.party_id = l.party_id and r.mes = to_char(g.fecha, 'YYYY-MM')) recibo_id,
           pg.el pagado_el, pg.por pagado_por, to_char(g.fecha, 'YYYY-MM') mes, null::text concepto
      from lin l
      join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l.gc_id
      -- A19b · El pago atado a ESTA cuota, del único sitio que lo decide (otra vía, banco casado o un cargo nuevo de
      -- GoCardless por ella). La cuota siguiente de la suscripción no la paga.
      left join lateral (select x.el, x.por from public._conta_cuota_devuelta_pagada(p_company, g.gc_id) x) pg on true
    union all
    -- DA1 (16/12) · La deuda anterior a noviembre, apuntada a mano (conta_deuda_anterior), como una cuota más: id «deuda:…»,
    -- estado «deuda_anterior» (el motor la cuenta como devuelta, sin recargo), su día de origen y pagada por lo mismo que una
    -- devuelta (_conta_cuota_devuelta_pagada). Va en el recibo más antiguo que el cliente tenga vivo desde noviembre (donde
    -- vive su recobro; si no hay ninguno vivo, el más antiguo), y cuenta en el mes de ese recibo: así entra en «Te deben»,
    -- en el aviso y en el tope del servidor (lo arrastrado de los recibos siguientes) sin que nada más tenga que saberlo.
    select d.party_id, 'deuda:' || d.id::text, 'deuda_anterior', d.origen, null::date, d.cent, null::text,
           rr.id, pg.el, pg.por, coalesce(rr.mes, to_char(v_hoy, 'YYYY-MM')), d.concepto
      from public.conta_deuda_anterior d
      left join lateral (
        select r.id, r.mes from public.conta_recibo_control r
         where r.company_id = p_company and r.party_id = d.party_id and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM')
         order by (r.estado in ('pagado', 'incobrable', 'anulado')), r.mes
         limit 1) rr on true
      left join lateral (select x.el, x.por from public._conta_cuota_devuelta_pagada(p_company, 'deuda:' || d.id::text) x) pg on true
     where d.company_id = p_company and d.quitada_at is null and (d.creado_at at time zone 'Europe/Madrid')::date <= v_hoy
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'gc_id', c.gc_id, 'recibo_id', c.recibo_id, 'party_id', c.party_id, 'cliente', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'),
      'codigo', cc.codigo_cliente, 'mes', c.mes, 'estado_gc', c.estado, 'fecha', c.fecha, 'devuelto_el', c.devuelto_el,
      'cent', c.cent, 'motivo', c.motivo_es, 'concepto', c.concepto,
      'pagado_por', c.pagado_por, 'pagado_el', c.pagado_el,
      'recargo_perdonado', pd.id is not null, 'recargo_perdonado_alcance', case when pd.id is null then null when pd.gc_id is null then 'cliente' else 'cuota' end,
      'recargo_perdonado_motivo', pd.motivo, 'recargo_perdonado_por', pd.perdonado_por_nombre, 'recargo_perdonado_el', pd.perdonado_at,
      'correo', public._conta_recobro_correo(f.email)) order by p.name, c.fecha, c.gc_id), '[]'::jsonb),
    coalesce(array_agg(c.gc_id), '{}')
    into v_cuotas, v_vistas
    from c
    left join public.party p on p.id = c.party_id
    left join public.conta_cobro_cliente cc on cc.company_id = p_company and cc.party_id = c.party_id
    left join lateral (select x.email from public.customer_fiscal x where x.party_id = c.party_id and x.account_id = v_cuenta limit 1) f on true
    -- REC2 · El perdón del recargo de esta cuota (el de la cuota manda sobre el del cliente entero).
    left join lateral (select x.id, x.gc_id, x.motivo, x.perdonado_por_nombre, x.perdonado_at from public.conta_recargo_perdonado x
                        where x.company_id = p_company and x.party_id = c.party_id and x.quitado_at is null and (x.gc_id is null or x.gc_id = c.gc_id)
                        order by (x.gc_id is null) limit 1) pd on true;

  return jsonb_build_object(
    'hoy', v_hoy, 'desde', v_desde,
    'empresa', coalesce((select coalesce(nullif(btrim(trade_name), ''), nullif(btrim(legal_name), '')) from public.company where id = p_company), 'la empresa'),
    'cuotas', v_cuotas,
    -- La tarjeta asignada a la ficha y el banco casado a la ficha sin cuota, desde el 01/11: no dicen qué cuota pagan.
    'cobros_sin_cuota', coalesce((
      select jsonb_agg(jsonb_build_object('party_id', s.party_id, 'via', s.via, 'fecha', s.fecha, 'cent', s.cent) order by s.party_id, s.fecha)
      from (
        select b.party_id, b.via, b.fecha, round(b.importe * 100)::int cent
          from public.conta_banco_cobro b
         where b.company_id = p_company and b.estado = 'casado' and b.party_id is not null and b.fecha >= v_desde and b.fecha <= v_hoy
           and b.via in ('transferencia', 'traspaso', 'bizum', 'cajero')
           and not exists (select 1 from public.conta_banco_cobro_recibo x where x.company_id = b.company_id and x.movement_id = b.movement_id)
        union all
        select t.party_id, 'tarjeta', (t.pagado_en at time zone 'Europe/Madrid')::date, round(t.importe * 100)::int
          from public.conta_banco_cobro_tarjeta t
         where t.company_id = p_company and t.estado = 'casado' and t.party_id is not null
           and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_desde and (t.pagado_en at time zone 'Europe/Madrid')::date <= v_hoy
      ) s where s.party_id in (select (x->>'party_id')::uuid from jsonb_array_elements(v_cuotas) x)), '[]'::jsonb),
    -- Las cuotas devueltas de GoCardless desde el 01/11 que no están en ningún recibo (sin ficha: «Pendiente de revisar»).
    -- Con las de arriba y las anuladas de abajo, cuadra con GoCardless al céntimo. A19c: sin las anuladas («cancelled»),
    -- que no son deuda.
    'sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy
         and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'customer_approval_denied')
         and not (g.gc_id = any (v_vistas))
         -- 8qqymt (16/12): una cuota ya pagada (otra vía, banco o un cargo nuevo) de un pagador CON ficha (lo que Recibos y cobros
         -- no cuenta como «sin ficha») no es deuda. Las de pagadores sin ficha siguen contando igual que en la pantalla.
         and not (exists (select 1 from public._conta_cuota_devuelta_pagada(p_company, g.gc_id))
                  and exists (select 1 from public.conta_gc_mandato m
                               where m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
                                 and (exists (select 1 from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null)
                                      or exists (select 1 from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null))))),
    -- A19c · Las anuladas en GoCardless («cancelled») desde el 01/11 que no están en ningún recibo (sin ficha): no son
    -- deuda ni «Pendiente de revisar»; solo para que el cuadre con GoCardless se vea entero.
    'anuladas_sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy and g.estado = 'cancelled'
         and not (g.gc_id = any (v_vistas))),
    -- Lo cobrado sin asignar a un cliente desde el 01/11 (tarjeta y transferencias, Bizum o cajero sin cliente): se
    -- descuenta de la deuda total y es una tarea aparte («Asignar los cobros a su cliente»).
    'sin_asignar', (
      select jsonb_build_object('cobros', count(*), 'cent', coalesce(sum(s.cent), 0)::bigint)
        from (
          select round(t.importe * 100)::int cent from public.conta_banco_cobro_tarjeta t
           where t.company_id = p_company and t.estado <> 'casado' and (t.pagado_en at time zone 'Europe/Madrid')::date between v_desde and v_hoy
          union all
          select round(b.importe * 100)::int from public.conta_banco_cobro b
           where b.company_id = p_company and b.estado in ('por_confirmar', 'sin_cliente') and b.via in ('transferencia', 'bizum', 'cajero') and b.fecha between v_desde and v_hoy
        ) s),
    'ajustes', jsonb_build_object('cada_dias', coalesce(a.cada_dias, 3), 'avisos', coalesce(a.avisos, 3), 'reclamar_solo', coalesce(a.reclamar_solo, false),
                                  'reclamar_solo_at', a.reclamar_solo_at, 'reclamar_solo_por', a.reclamar_solo_por, 'actualizar_bitrix24', false,
                                  'recargo_cent', public._conta_recargo_cent(p_company)),
    'tpv', coalesce(public._s01_proveedor_enlace(p_company) = 'redsys', false),
    'iban', v_iban,
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', v.recibo_id, 'n', v.n, 'el', (v.creado_at at time zone 'Europe/Madrid')::date) order by v.recibo_id, v.n)
                          from public.conta_recobro_aviso v where v.company_id = p_company and v.estado = 'enviado'), '[]'::jsonb),
    'paradas', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', x.recibo_id, 'parada', x.parada)) from public.conta_recobro_parada x where x.company_id = p_company), '[]'::jsonb),
    'recibos_cerrados', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', r.id, 'estado', r.estado)) from public.conta_recibo_control r
                                   where r.company_id = p_company and r.estado in ('pagado', 'incobrable') and r.mes >= to_char(v_desde, 'YYYY-MM')), '[]'::jsonb));
end $impagados$;


create or replace function public.conta_banco_cobros_datos(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_c public.company;
begin
  v_c := public._conta_banco_cobro_empresa(p_company);
  -- Solo las empresas que cobran a clientes por GoCardless (QBO): en las demás no hay nada que casar aquí.
  if not exists (select 1 from public.conta_gc_cliente k where k.company_id = v_c.id) then
    return jsonb_build_object('aplica', false);
  end if;
  -- E9e · Las cuotas sin cobrar son las mismas que la A19b da por devueltas: failed, charged_back y sus «settled».
  return jsonb_build_object(
    'aplica', true,
    'entradas', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'fecha', m.op_date, 'importe', m.amount, 'concepto', m.bank_concept) order by m.op_date, m.id)
        from public.bank_movement m
       where m.account_id = v_c.account_id and m.company_id = v_c.id and m.amount > 0), '[]'::jsonb),
    'clientes', coalesce((
      with c as (
        select g.party_id from public.conta_gestoria_cliente g where g.account_id = v_c.account_id and g.emisor_segun_crm = v_c.id
        union select k.party_id from public.conta_cobro_cliente k where k.company_id = v_c.id
        union select k.party_id from public.conta_gc_cliente k where k.company_id = v_c.id and k.party_id is not null)
      select jsonb_agg(jsonb_build_object('party_id', p.id, 'nombre', p.name, 'nif', p.tax_id,
               'nombres_gc', coalesce((select jsonb_agg(distinct k.nombre) from public.conta_gc_cliente k
                                        where k.company_id = v_c.id and k.party_id = p.id and k.nombre is not null), '[]'::jsonb)) order by p.id)
        from public.party p join c on c.party_id = p.id
       where p.account_id = v_c.account_id), '[]'::jsonb),
    'recibos', coalesce((
      select jsonb_agg(jsonb_build_object('gc_id', g.gc_id, 'party_id', k.party_id, 'fecha', g.fecha, 'importe', g.importe, 'sin_recargo', public._conta_recargo_perdonado(g.company_id, k.party_id, g.gc_id)) order by g.fecha, g.gc_id)
        from public.conta_gc_cobro g
        join public.conta_gc_mandato md on md.company_id = g.company_id and md.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente k on k.company_id = g.company_id and k.gc_id = md.gc_cliente_id
       where g.company_id = v_c.id and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') and g.importe > 0 and k.party_id is not null
         and not exists (select 1 from public.conta_gc_cobro_otra_via o where o.company_id = g.company_id and o.gc_id = g.gc_id)), '[]'::jsonb),
    'decisiones', coalesce((
      select jsonb_agg(jsonb_build_object('movement_id', b.movement_id, 'party_id', b.decidido_party, 'ninguno', b.decidido_ninguno))
        from public.conta_banco_cobro b where b.company_id = v_c.id and b.decidido_en is not null), '[]'::jsonb),
    -- K14f · Las facturas ya hechas de los clientes que un cobro puede pagar, desde 20 días antes de noviembre (el motor solo
    -- las busca para cobros desde el 01/11: DESDE_FACTURA_PREVIA y DIAS_ANTES_FACTURA de porBanco.ts). Fuera las que nacieron
    -- de un cobro (de GoCardless o del banco: conta_gc_cobro_factura), que ya están pagadas por él.
    'facturas', coalesce((
      with cli as (
        select p.id party_id, upper(regexp_replace(coalesce(p.tax_id, ''), '[\s.-]', '', 'g')) nif,
               (select cc.codigo_cliente from public.conta_cobro_cliente cc where cc.company_id = v_c.id and cc.party_id = p.id and cc.codigo_cliente is not null limit 1) codigo
          from public.party p
         where p.account_id = v_c.account_id and p.id in (
           select g.party_id from public.conta_gestoria_cliente g where g.account_id = v_c.account_id and g.emisor_segun_crm = v_c.id
           union select k.party_id from public.conta_cobro_cliente k where k.company_id = v_c.id
           union select k.party_id from public.conta_gc_cliente k where k.company_id = v_c.id and k.party_id is not null)
      ), de_cobro as (
        select ci.fiscal_year, ci.series_code, ci.number, ci.id
          from public.customer_invoice ci
         where ci.company_id = v_c.id and exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = v_c.id and cf.invoice_id = ci.id)
      ), erp10 as (
        select f.ejercicio || '/' || f.serie || '/' || f.codigo numero, jsonb_build_array(f.serie || '/' || f.codigo) alias, 'erp10' origen,
               coalesce((select c.party_id from cli c where c.codigo = f.cliente limit 1),
                        (select c.party_id from cli c where c.nif <> '' and c.nif = upper(regexp_replace(coalesce(f.nif, ''), '[\s.-]', '', 'g')) limit 1)) party_id,
               to_date(f.fecha_cegid::text, 'YYYYMMDD') fecha, f.total,
               coalesce((select jsonb_agg(jsonb_build_object(
                   'texto', btrim(coalesce(l->>'tituloConcepto', '') || ' ' || coalesce(l->>'texto', '')),
                   -- El total de la línea con su IVA: el de la línea, o el de la factura si la línea no lo trae.
                   'total', round(coalesce((l->>'total')::numeric, (l->>'importe')::numeric, 0)
                                  * (1 + case when coalesce((l->>'esSuplido')::boolean, false) then 0
                                              else coalesce(nullif((l->>'porcentajeIva')::numeric, 0), round(f.iva / nullif(f.base, 0) * 100), 0) end / 100), 2),
                   'recargo', coalesce(l->>'codigoConcepto', '') in ('0018', '00018')) order by (l->>'linea')::int)
                 from jsonb_array_elements(f.lineas) l), '[]'::jsonb) lineas
          from public.conta_cegid_factura f
         where f.company_id = v_c.id and f.account_id = v_c.account_id and f.fecha_cegid >= 20261012 and f.total > 0
           and not exists (select 1 from de_cobro d where d.fiscal_year = f.ejercicio and d.series_code = f.serie and d.number = f.codigo)
      ), sumied as (
        select coalesce(ci.number_text, ci.fiscal_year || '/' || ci.series_code || '/' || ci.number) numero,
               jsonb_build_array(ci.series_code || '/' || ci.number) alias, 'sumied' origen, ci.party_id, ci.issue_date fecha, ci.total,
               coalesce((select jsonb_agg(jsonb_build_object('texto', coalesce(x.concept, ''), 'total', round(coalesce(x.amount, 0) + coalesce(x.tax_amount, 0), 2),
                   'recargo', x.concept ilike '%recargo%devoluci%' or x.concept ilike '%recargo aplicado%') order by x.position)
                 from public.customer_invoice_line x where x.invoice_id = ci.id), '[]'::jsonb) lineas
          from public.customer_invoice ci
         where ci.company_id = v_c.id and ci.account_id = v_c.account_id and ci.status = 'emitida' and ci.issue_date >= date '2026-10-12' and ci.total > 0
           and ci.party_id in (select c.party_id from cli c)
           and not exists (select 1 from de_cobro d where d.id = ci.id)
           -- Una traída de ERP10 que también está en la lectura de ERP10 va una vez: la de la lectura, con sus líneas.
           and not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_c.id
                            and ((f.ejercicio = ci.fiscal_year and f.serie = ci.series_code and f.codigo = ci.number)
                                 or f.ejercicio || '/' || f.serie || '/' || f.codigo = ci.number_text))
      )
      select jsonb_agg(jsonb_build_object('numero', x.numero, 'alias', x.alias, 'origen', x.origen, 'party_id', x.party_id, 'fecha', x.fecha, 'total', x.total, 'lineas', x.lineas)
               order by x.fecha, x.numero)
        from (select * from erp10 union all select * from sumied) x where x.party_id is not null), '[]'::jsonb),
    -- K14f · Lo que decidió una persona en «Facturar el mes»: este cobro del banco paga estas facturas (las de sus partes, o la suya).
    'pagan', coalesce((
      select jsonb_agg(jsonb_build_object('movement_id', substr(d.clave, 5), 'facturas',
               coalesce((select jsonb_agg(p.factura order by p.factura) from public.conta_banco_decision_parte p
                          where p.company_id = d.company_id and p.clave = d.clave and p.cent > 0), jsonb_build_array(d.factura))))
        from public.conta_banco_decision d
       where d.company_id = v_c.id and d.decision = 'paga_factura' and d.clave like 'mov:%'
         and (d.factura is not null or exists (select 1 from public.conta_banco_decision_parte p where p.company_id = d.company_id and p.clave = d.clave and p.cent > 0))), '[]'::jsonb));
end $$;
